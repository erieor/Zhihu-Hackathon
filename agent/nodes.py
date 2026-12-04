from __future__ import annotations

from typing import Any, Literal, Optional

from openai import OpenAI
from pydantic import ValidationError

from agent.config import TEST_DATA_LABEL, get_deepseek_api_key, get_model_config
from agent.metrics import detect_risks, extract_daily_metrics
from agent.prompts import (
    DRAFT_SYSTEM_PROMPT,
    REPORT_SYSTEM_PROMPT,
    _extract_json_object,
    build_draft_user_prompt,
    build_report_user_prompt,
)
from agent.rag import search_rag
from agent.schemas import (
    OP_NAMES,
    SHADE_NAMES,
    SKU_IDS,
    TEST_PARAMS,
    DailyMetrics,
    Draft,
    DraftResponse,
    ReportResponse,
    RiskItem,
    SimState,
    SourceRef,
)
from agent.validators import (
    _DRAFT_ADAPTER,
    _check_draft_numeric_grounding,
    _find_ungrounded_currency_numbers,
    mirror_validate_draft,
)


def render_fallback_markdown(
    state: SimState,
    metrics: DailyMetrics,
    risks: list[RiskItem],
    rag_chunks: list[dict[str, Any]],
    degrade_reason: Optional[str] = None,
) -> str:

    fulfill_pct = f"{metrics.fulfillRate * 100:.1f}%"
    stock_lines = [
        f"- {SHADE_NAMES[sku]}：在库 {metrics.onHand[sku]} 支 / 预留 {metrics.reserved[sku]} 支 / 可售 {metrics.sellable[sku]} 支 / 在途 {metrics.inbound[sku]} 支 [引擎数据]"
        for sku in SKU_IDS
    ]
    risk_lines = [f"- **[{r.level.upper()}] {r.title}**：{r.detail} [{r.source}]" for r in risks]

    suggestions: list[str] = []
    if not state.settled:
        if state.tasks.get("D01") == "待处理" or (not state.purchases and metrics.inventoryUnits == 0):
            suggestions.append(
                f"- 优先完成首次采购（整单至少 {TEST_PARAMS['firstMoq']} 支，到货周期 {TEST_PARAMS['leadDays']} 天），避免延后可售窗口。[引擎数据]"
            )
        elif state.tasks.get("D02") == "待处理" or state.channel is None:
            suggestions.append(
                "- 完成首次营销渠道选择（自然流量 / 达人联盟 / 付费广告）；注意达人与广告选定后不可中途互换。[引擎数据]"
            )
        else:
            if metrics.pendingShipOrders > metrics.shipPerDay:
                suggestions.append(
                    f"- 当前待发货 {metrics.pendingShipOrders} 单高于日发货能力 {metrics.shipPerDay} 单，建议评估下调接单上限（当前 {metrics.orderCap}）。[引擎数据]"
                )
            if any(metrics.sellable[sku] <= 12 and metrics.inbound[sku] == 0 for sku in SKU_IDS):
                suggestions.append(
                    f"- 关注低库存色号，结合可用资金 {metrics.availableCashCny:.2f} 元与 {TEST_PARAMS['leadDays']} 天到货周期提前规划追加采购（至少 {TEST_PARAMS['reorderMoq']} 支）。[引擎数据]"
                )
            if metrics.channel in ("M02", "M03") and metrics.budgetLeft <= 0:
                suggestions.append(
                    "- 付费预算已耗尽，可根据可用资金与库存决定是否追加预算或保持自然流量。[引擎数据]"
                )
    else:
        suggestions.append("- 本轮经营已结算，建议进入复盘阶段对照决策记录总结经验。[引擎数据]")

    if not suggestions:
        suggestions.append("- 当前经营节奏平稳，可继续推进下一天并跟踪交付与回款进度。[引擎数据]")

    banner_lines = [
        f"> **数据口径声明**：本报告基于 `{TEST_DATA_LABEL}` 生成，仅用于模拟推演，不代表正式商业报价或真实经营可行性。",
    ]
    if degrade_reason:
        banner_lines.append(f"> **降级提示**：{degrade_reason}（所有指标均直读确定性引擎状态）。")

    ref_section = ""
    if rag_chunks:
        ref_lines = [
            f"- `{c['source']}`（{c.get('heading') or '节选'}）[知识库]"
            for c in rag_chunks[:5]
        ]
        ref_section = "\n## 参考规则来源\n" + "\n".join(ref_lines) + "\n"

    status_text = "已结算（提前结束）" if (metrics.settled and metrics.early) else ("已结算" if metrics.settled else "经营中")
    paused_text = "已暂停" if metrics.paused else "进行中"
    recent_decisions = state.decisions[-3:]
    decision_lines = (
        [f"- Day {d.day}：{d.title}（{d.before} → {d.after}）[引擎数据]" for d in recent_decisions]
        if recent_decisions
        else ["- 暂无决策记录 [引擎数据]"]
    )

    return (
        f"# Crossveil 经营日报 · 第 {metrics.day} 天 / 共 {metrics.horizonDays} 天\n\n"
        + "\n".join(banner_lines)
        + "\n\n"
        + "## 今日概览\n"
        + f"- 当前状态：{status_text}｜阶段：{metrics.phase}｜营销方案：{metrics.scheme}（{paused_text}）[引擎数据]\n"
        + f"- 市场事件：{metrics.event} [引擎数据]\n"
        + f"- 累计销售额：{metrics.salesThb:.2f} THB｜确认净收入：{metrics.recognizedCny:.2f} 元｜经营利润：{metrics.profitCny:.2f} 元 [引擎数据]\n\n"
        + "## 接单与履约\n"
        + f"- 订单总计：{metrics.totalOrders} 单（当日新增 {metrics.todayOrders} 单）｜接单上限：{metrics.orderCap} 单/日｜发货上限：{metrics.shipPerDay} 单/日 [引擎数据]\n"
        + f"- 订单状态分布：待发货 {metrics.pendingShipOrders} 单 / 已发货 {metrics.shippedOrders} 单 / 已交付 {metrics.deliveredOrders} 单 / 已回款 {metrics.collectedOrders} 单｜履约完成率：{fulfill_pct} [引擎数据]\n\n"
        + "## 资金与库存\n"
        + f"- 现金余额：{metrics.cashCny:.2f} 元｜履约预留：{metrics.fulfillReserveCny:.2f} 元｜可用资金：{metrics.availableCashCny:.2f} 元 [引擎数据]\n"
        + f"- 已回款：{metrics.collectedCny:.2f} 元｜待结算应收：{metrics.pendingSettlementCny:.2f} 元｜累计营销支出：{metrics.marketingSpendCny:.2f} 元（剩余预算 {metrics.budgetLeft:.2f} / 总预算 {metrics.budgetTotal:.2f} 元）[引擎数据]\n"
        + f"- 收入与成本明细：毛收入 {metrics.revenueCny:.2f} 元｜平台费 {metrics.platformFeeCny:.2f} 元｜达人佣金 {metrics.commissionCny:.2f} 元｜已结转货值 {metrics.cogsCny:.2f} 元｜履约费 {metrics.fulfillmentCny:.2f} 元 [引擎数据]\n"
        + f"- 在库总库存：{metrics.inventoryUnits} 支（在途采购单：{metrics.inTransitPurchases} 笔）[引擎数据]\n"
        + "\n".join(stock_lines)
        + "\n\n## 近期决策\n"
        + "\n".join(decision_lines)
        + "\n\n## 风险提示\n"
        + "\n".join(risk_lines)
        + "\n\n## 明日建议\n"
        + "\n".join(suggestions)
        + "\n"
        + ref_section
    )


def route_node(state: dict[str, Any]) -> dict[str, Any]:
    sim_state = state["sim_state"]
    intent: Literal["report", "draft"] = "draft" if state.get("intent") == "draft" else "report"
    metrics = extract_daily_metrics(sim_state)
    risks = detect_risks(sim_state, metrics)


    rag_chunks: list[dict[str, Any]] = []
    try:
        if intent == "draft":
            instruction = (state.get("instruction") or "").strip()
            query = f"Crossveil OP01 OP08 采购 营销 接单上限 {instruction[:80]}"
            top_k = 2
        else:
            query = f"Crossveil {metrics.phase} {metrics.scheme} CP01 CP02 CP03 TEST-V1 经营规则"
            top_k = 3
        hits = search_rag(query, top_k=top_k)
        rag_chunks = [h.to_dict() for h in hits]
    except Exception:
        rag_chunks = []

    return {
        "intent": intent,
        "metrics": metrics.model_dump(),
        "risks": [r.model_dump() for r in risks],
        "rag_chunks": rag_chunks,
        "warnings": [],
        "validation_errors": [],
    }


def route_edge(state: dict[str, Any]) -> str:
    return state.get("intent", "report")


def report_node(state: dict[str, Any]) -> dict[str, Any]:
    sim_state = state["sim_state"]
    metrics = DailyMetrics(**state["metrics"])
    risks = [RiskItem(**r) for r in state.get("risks", [])]
    rag_chunks = state.get("rag_chunks", [])

    model_cfg = get_model_config()
    api_key = get_deepseek_api_key()

    if not api_key:
        reason = "DEEPSEEK_API_KEY 未配置，已降级为纯引擎模板报告"
        md = render_fallback_markdown(sim_state, metrics, risks, rag_chunks, degrade_reason=reason)
        return {
            "draft_markdown": md,
            "mode": "fallback_template",
            "degraded": True,
            "degrade_reason": reason,
            "model_name": model_cfg["name"],
        }

    user_prompt = build_report_user_prompt(
        sim_state=sim_state,
        metrics_dict=state["metrics"],
        risks=state.get("risks", []),
        rag_chunks=rag_chunks,
    )

    try:
        client = OpenAI(
            api_key=api_key,
            base_url=model_cfg["baseUrl"],
            timeout=25.0,
            max_retries=1,
        )
        completion = client.chat.completions.create(
            model=model_cfg["name"],
            temperature=0.3,
            max_tokens=1100,
            messages=[
                {"role": "system", "content": REPORT_SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
        )
        content = (completion.choices[0].message.content or "").strip() if completion.choices else ""
        if not content:
            raise ValueError("Empty LLM response")

        return {
            "draft_markdown": content,
            "mode": "llm",
            "degraded": False,
            "degrade_reason": None,
            "model_name": model_cfg["name"],
        }
    except Exception as exc:
        reason = f"DeepSeek 调用失败（{type(exc).__name__}），已降级为纯引擎模板报告"
        md = render_fallback_markdown(sim_state, metrics, risks, rag_chunks, degrade_reason=reason)
        return {
            "draft_markdown": md,
            "mode": "fallback_template",
            "degraded": True,
            "degrade_reason": reason,
            "model_name": model_cfg["name"],
        }


def draft_node(state: dict[str, Any]) -> dict[str, Any]:

    sim_state = state["sim_state"]
    instruction = (state.get("instruction") or "").strip()
    metrics = DailyMetrics(**state["metrics"])
    model_cfg = get_model_config()

    if not instruction:
        return {
            "llm_draft_raw": None,
            "draft_ok": False,
            "validated_draft": None,
            "draft_reason": "未输入操作指令。",
            "draft_clarify": "请描述你想执行的操作，例如「首购每个色号200支」「用达人联盟投300元，主推01」「接单上限改20」。",
            "mode": "rejected",
            "degraded": False,
            "model_name": model_cfg["name"],
        }

    if sim_state.settled:
        return {
            "llm_draft_raw": None,
            "draft_ok": False,
            "validated_draft": None,
            "draft_reason": "本轮已结算并冻结，无法再生成或执行操作草案。",
            "draft_clarify": None,
            "mode": "rejected",
            "degraded": False,
            "model_name": model_cfg["name"],
        }

    api_key = get_deepseek_api_key()
    if not api_key:
        return {
            "llm_draft_raw": None,
            "draft_ok": False,
            "validated_draft": None,
            "draft_reason": (
                "DEEPSEEK_API_KEY 未配置，当前无法调用模型解析自然语言指令（已降级，不编造草案）。"
                "请在服务端配置 Key，或直接使用工作台右侧手动「经营草案」表单执行操作。"
            ),
            "draft_clarify": None,
            "mode": "degraded",
            "degraded": True,
            "degrade_reason": "DEEPSEEK_API_KEY 未配置",
            "model_name": model_cfg["name"],
        }

    user_prompt = build_draft_user_prompt(
        sim_state=sim_state,
        metrics=metrics,
        instruction=instruction,
    )

    try:
        client = OpenAI(
            api_key=api_key,
            base_url=model_cfg["baseUrl"],
            timeout=25.0,
            max_retries=1,
        )
        completion = client.chat.completions.create(
            model=model_cfg["name"],
            temperature=0.1,
            max_tokens=500,
            response_format={"type": "json_object"},
            messages=[
                {"role": "system", "content": DRAFT_SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
        )
        content = (completion.choices[0].message.content or "").strip() if completion.choices else ""
        if not content:
            raise ValueError("Empty LLM response")
        parsed = _extract_json_object(content)
        return {
            "llm_draft_raw": parsed,
            "mode": "llm",
            "degraded": False,
            "degrade_reason": None,
            "model_name": model_cfg["name"],
        }
    except Exception as exc:
        return {
            "llm_draft_raw": None,
            "draft_ok": False,
            "validated_draft": None,
            "draft_reason": (
                f"DeepSeek 调用或结构化解析失败（{type(exc).__name__}），已降级且不会编造草案。"
                "请重试或直接使用右侧手动表单执行操作。"
            ),
            "draft_clarify": None,
            "mode": "degraded",
            "degraded": True,
            "degrade_reason": f"DeepSeek 调用失败（{type(exc).__name__}）",
            "model_name": model_cfg["name"],
        }


def _validate_report_state(state: dict[str, Any]) -> dict[str, Any]:
    sim_state = state["sim_state"]
    metrics_dict = state["metrics"]
    metrics = DailyMetrics(**metrics_dict)
    risks = [RiskItem(**r) for r in state.get("risks", [])]
    rag_chunks = state.get("rag_chunks", [])

    md = (state.get("draft_markdown") or "").strip()
    mode = state.get("mode", "fallback_template")
    degraded = bool(state.get("degraded", False))
    degrade_reason = state.get("degrade_reason")
    warnings = list(state.get("warnings") or [])
    errors: list[str] = []

    if not md:
        errors.append("日报正文为空")

    if mode == "llm" and md:
        ungrounded = _find_ungrounded_currency_numbers(
            md, metrics_dict, [str(c.get("content", "")) for c in rag_chunks]
        )
        if ungrounded:
            errors.append(f"检测到未在引擎字段中出现的金额数字：{', '.join(ungrounded[:5])}")

    if errors:
        warnings.extend(errors)
        degrade_reason = f"输出校验未通过（{'；'.join(errors)}），已降级为纯引擎模板报告"
        md = render_fallback_markdown(sim_state, metrics, risks, rag_chunks, degrade_reason=degrade_reason)
        mode = "fallback_template"
        degraded = True
    elif "TEST-V1" not in md:
        md = f"> **数据口径声明**：本报告基于 `{TEST_DATA_LABEL}` 生成，不代表正式商业参数。\n\n" + md
        warnings.append("已自动补全 TEST-V1 测试数据声明")

    return {
        "draft_markdown": md,
        "mode": mode,
        "degraded": degraded,
        "degrade_reason": degrade_reason,
        "validation_errors": errors,
        "warnings": warnings,
    }


def _validate_draft_state(state: dict[str, Any]) -> dict[str, Any]:
    sim_state = state["sim_state"]
    instruction = (state.get("instruction") or "").strip()
    mode = state.get("mode", "degraded")
    warnings = list(state.get("warnings") or [])


    if mode in ("degraded", "rejected") or state.get("llm_draft_raw") is None:
        return {
            "draft_ok": False,
            "validated_draft": None,
            "draft_preview_text": None,
            "draft_preview_lines": [],
            "warnings": warnings,
        }

    raw = state["llm_draft_raw"] or {}
    llm_status = str(raw.get("status") or "").strip().lower()
    llm_reason = (str(raw.get("reason")).strip() if raw.get("reason") else None)
    llm_clarify = (str(raw.get("clarify")).strip() if raw.get("clarify") else None)

    if llm_status == "clarify":
        clarify_text = llm_clarify or llm_reason or "指令缺少必要参数，请补充具体数量、预算或色号（01/02/03）。"
        return {
            "draft_ok": False,
            "validated_draft": None,
            "draft_preview_text": None,
            "draft_preview_lines": [],
            "draft_reason": llm_reason or "指令含糊，需要补充信息后才能生成可执行草案。",
            "draft_clarify": clarify_text,
            "mode": "llm",
            "warnings": warnings,
        }

    if llm_status == "conflict":
        return {
            "draft_ok": False,
            "validated_draft": None,
            "draft_preview_text": None,
            "draft_preview_lines": [],
            "draft_reason": llm_reason or "指令与当前经营状态冲突，无法生成可执行草案。",
            "draft_clarify": None,
            "mode": "llm",
            "warnings": warnings,
        }

    raw_draft = raw.get("draft")
    if llm_status != "draft" or not isinstance(raw_draft, dict):
        return {
            "draft_ok": False,
            "validated_draft": None,
            "draft_preview_text": None,
            "draft_preview_lines": [],
            "draft_reason": llm_reason or "模型未返回有效的 OP01–OP08 结构化草案，请明确指令或改用手动表单。",
            "draft_clarify": llm_clarify,
            "mode": "llm",
            "warnings": warnings + ["模型返回格式不符合 OP01–OP08 草案要求"],
        }


    try:
        parsed_draft: Draft = _DRAFT_ADAPTER.validate_python(raw_draft)
    except ValidationError as exc:
        first_err = exc.errors()[0].get("msg", "字段格式不正确") if exc.errors() else "字段格式不正确"
        return {
            "draft_ok": False,
            "validated_draft": None,
            "draft_preview_text": None,
            "draft_preview_lines": [],
            "draft_reason": f"草案字段未通过结构校验（{first_err}），已拦截不可执行草案。",
            "draft_clarify": "请明确操作类型及参数（如各色号 01/02/03 数量、预算金额或接单上限）。",
            "mode": "llm",
            "warnings": warnings + [f"Pydantic 校验失败: {first_err}"],
        }


    grounded, ground_reason, ground_clarify = _check_draft_numeric_grounding(
        parsed_draft, instruction, sim_state
    )
    if not grounded:
        return {
            "draft_ok": False,
            "validated_draft": None,
            "draft_preview_text": None,
            "draft_preview_lines": [],
            "draft_reason": ground_reason,
            "draft_clarify": ground_clarify,
            "mode": "llm",
            "warnings": warnings + ["已拦截未在指令或引擎状态中锚定的数字"],
        }


    ok, mirror_reason, preview_lines, preview_text, normalized = mirror_validate_draft(
        sim_state, parsed_draft
    )
    if not ok or normalized is None:
        return {
            "draft_ok": False,
            "validated_draft": None,
            "draft_preview_text": None,
            "draft_preview_lines": [],
            "draft_reason": mirror_reason or "草案未通过引擎规则校验，禁止返回不可执行草案。",
            "draft_clarify": None,
            "mode": "llm",
            "warnings": warnings + [f"引擎规则镜像校验拦截: {mirror_reason}"],
        }

    return {
        "draft_ok": True,
        "validated_draft": normalized.model_dump(),
        "draft_preview_text": preview_text,
        "draft_preview_lines": preview_lines,
        "draft_reason": None,
        "draft_clarify": None,
        "mode": "llm",
        "warnings": warnings,
    }


def validate_node(state: dict[str, Any]) -> dict[str, Any]:
    if state.get("intent") == "draft":
        return _validate_draft_state(state)
    return _validate_report_state(state)


def respond_node(state: dict[str, Any]) -> dict[str, Any]:
    metrics = DailyMetrics(**state["metrics"])
    rag_chunks = state.get("rag_chunks", [])

    sources: list[SourceRef] = [
        SourceRef(
            kind="引擎数据",
            source=f"SimState (Day {metrics.day}, {TEST_DATA_LABEL})",
            excerpt=f"可用资金 {metrics.availableCashCny:.2f} 元，阶段「{metrics.phase}」，渠道「{metrics.scheme}」，接单上限 {metrics.orderCap}",
        )
    ]
    for chunk in rag_chunks[:5]:
        sources.append(
            SourceRef(
                kind="知乎" if chunk.get("kind") == "知乎知识库" else (chunk.get("kind") or "知识库"),
                source=f"{chunk.get('source', '')}#{chunk.get('chunk_index', 0)}",
                excerpt=str(chunk.get("content", ""))[:140],
            )
        )

    if state.get("intent") == "draft":
        validated = state.get("validated_draft")
        draft_obj: Optional[Draft] = (
            _DRAFT_ADAPTER.validate_python(validated) if (state.get("draft_ok") and validated) else None
        )
        if draft_obj is not None:
            op_label = OP_NAMES.get(draft_obj.op, draft_obj.op)
            sources.insert(
                1,
                SourceRef(
                    kind="引擎数据",
                    source=f"TEST-V1 规则镜像校验（{draft_obj.op} {op_label}）",
                    excerpt=state.get("draft_preview_text") or "",
                ),
            )
        mode_val = state.get("mode", "degraded")
        if mode_val not in ("llm", "degraded", "rejected"):
            mode_val = "degraded"
        payload = DraftResponse(
            ok=bool(state.get("draft_ok") and draft_obj is not None),
            dataLabel=TEST_DATA_LABEL,
            draft=draft_obj,
            previewText=state.get("draft_preview_text") if draft_obj is not None else None,
            previewLines=list(state.get("draft_preview_lines") or []) if draft_obj is not None else [],
            reason=state.get("draft_reason"),
            clarify=state.get("draft_clarify"),
            sources=sources,
            mode=mode_val,
            degraded=bool(state.get("degraded", False)),
            model=state.get("model_name"),
            warnings=list(state.get("warnings") or []),
        )
        return {"response": payload.model_dump()}

    risks = [RiskItem(**r) for r in state.get("risks", [])]
    report_payload = ReportResponse(
        dataLabel=TEST_DATA_LABEL,
        day=metrics.day,
        settled=metrics.settled,
        mode=state.get("mode", "fallback_template"),
        degraded=bool(state.get("degraded", True)),
        degradeReason=state.get("degrade_reason"),
        model=state.get("model_name"),
        markdown=state.get("draft_markdown", ""),
        metrics=metrics,
        risks=risks,
        sources=sources,
        warnings=list(state.get("warnings") or []),
    )
    return {"response": report_payload.model_dump()}
