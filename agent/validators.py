from __future__ import annotations

import math
import re
from typing import Any, Optional

from pydantic import TypeAdapter

from agent.metrics import _fen
from agent.schemas import (
    CHANNELS,
    CHANNEL_NAMES,
    SHADE_NAMES,
    SKU_IDS,
    TEST_PARAMS,
    Draft,
    DraftBudget,
    DraftFocus,
    DraftHold,
    DraftMarketing,
    DraftOrderCap,
    DraftPause,
    DraftPurchase,
    SimState,
    tier_unit_cost,
)

_DRAFT_ADAPTER: TypeAdapter[Draft] = TypeAdapter(Draft)


def _collect_allowed_numbers(metrics: dict[str, Any]) -> set[float]:

    allowed: set[float] = {0.0, 1.0, 2.0, 3.0, 100.0}

    def walk(obj: Any) -> None:
        if isinstance(obj, bool):
            return
        if isinstance(obj, (int, float)):
            val = float(obj)
            allowed.add(round(val, 2))
            allowed.add(round(val, 1))
            allowed.add(round(val, 0))
            if 0.0 <= val <= 1.0:
                pct = val * 100.0
                allowed.add(round(pct, 1))
                allowed.add(round(pct, 2))
                allowed.add(round(pct, 0))
        elif isinstance(obj, dict):
            for v in obj.values():
                walk(v)
        elif isinstance(obj, list):
            for item in obj:
                walk(item)

    walk(metrics)
    walk(TEST_PARAMS)
    return allowed


def _find_ungrounded_currency_numbers(
    markdown: str, metrics: dict[str, Any], extra_texts: list[str] | None = None
) -> list[str]:

    allowed = _collect_allowed_numbers(metrics)
    for text in extra_texts or []:
        for m in re.finditer(r"-?\d+(?:,\d{3})*(?:\.\d+)?", text or ""):
            try:
                allowed.add(float(m.group(0).replace(",", "")))
            except ValueError:
                continue

    pattern = re.compile(
        r"(?:¥\s*(-?\d+(?:,\d{3})*(?:\.\d+)?))|"
        r"((-?\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:元|CNY|RMB|THB|泰铢))"
    )
    ungrounded: list[str] = []
    for match in pattern.finditer(markdown):
        raw = match.group(1) or match.group(3)
        if not raw:
            continue
        try:
            num = float(raw.replace(",", ""))
        except ValueError:
            continue

        if not any(abs(num - candidate) <= 0.015 for candidate in allowed):
            ungrounded.append(match.group(0).strip())
    return ungrounded


_CN_DIGITS: dict[str, int] = {
    "零": 0,
    "〇": 0,
    "一": 1,
    "二": 2,
    "两": 2,
    "兩": 2,
    "三": 3,
    "四": 4,
    "五": 5,
    "六": 6,
    "七": 7,
    "八": 8,
    "九": 9,
}

_CN_UNITS: dict[str, int] = {
    "十": 10,
    "百": 100,
    "千": 1000,
    "万": 10000,
}


def _parse_cn_numeral(token: str) -> Optional[int]:

    if not token:
        return None
    if not any(ch in _CN_UNITS or ch in _CN_DIGITS for ch in token):
        return None
    total = 0
    section = 0
    current = 0
    last_unit = 0
    for ch in token:
        if ch in _CN_DIGITS:
            current = _CN_DIGITS[ch]
        elif ch in _CN_UNITS:
            unit = _CN_UNITS[ch]
            if unit == 10000:
                section = (section + current) * unit
                total += section
                section = 0
                current = 0
                last_unit = unit
            else:
                if current == 0 and unit == 10 and section == 0:
                    current = 1
                section += current * unit
                current = 0
                last_unit = unit
        else:
            return None

    if current > 0 and last_unit >= 100 and "零" not in token and "〇" not in token:
        section += current * (last_unit // 10)
    else:
        section += current
    return total + section


def _extract_instruction_numbers(text: str) -> set[float]:

    nums: set[float] = set()
    for match in re.finditer(r"-?\d+(?:,\d{3})*(?:\.\d+)?", text or ""):
        try:
            nums.add(float(match.group(0).replace(",", "")))
        except ValueError:
            continue
    for match in re.finditer(r"[零〇一二两兩三四五六七八九十百千万]+", text or ""):
        parsed = _parse_cn_numeral(match.group(0))
        if parsed is not None:
            nums.add(float(parsed))
    return nums


def _extract_state_numbers(state: SimState) -> set[float]:

    nums: set[float] = {
        0.0,
        float(state.orderCap),
        float(state.budgetTotal),
        float(state.budgetLeft),
        _fen(state.cashCny),
        _fen(state.cashCny - state.fulfillReserveCny),
    }
    for sku in SKU_IDS:
        on_hand = int(state.onHand.get(sku, 0))
        reserved = int(state.reserved.get(sku, 0))
        inbound = int(state.inbound.get(sku, 0))
        nums.add(float(on_hand))
        nums.add(float(on_hand - reserved))
        nums.add(float(inbound))
    return nums


def _matches_any(value: float, candidates: set[float], tol: float = 0.015) -> bool:
    return any(abs(value - c) <= tol for c in candidates)


def _check_draft_numeric_grounding(
    draft: Draft, instruction: str, state: SimState
) -> tuple[bool, Optional[str], Optional[str]]:

    instr_nums = _extract_instruction_numbers(instruction)
    state_nums = _extract_state_numbers(state)
    allowed = instr_nums | state_nums

    if isinstance(draft, DraftPurchase):
        non_zero = [q for q in draft.qty.values() if q > 0]
        total = sum(draft.qty.values())
        if not non_zero:
            return (
                False,
                "采购草案未包含有效正整数数量。",
                "请明确各色号（01/02/03）的采购支数，例如「每个色号 200 支」或「01 买 300 支」。",
            )


        all_skus_grounded = all(_matches_any(float(q), allowed) for q in non_zero)
        total_grounded = _matches_any(float(total), instr_nums)
        if not (all_skus_grounded or total_grounded):
            return (
                False,
                "指令中未提供明确的采购数量，系统禁止模型自行猜测数量。",
                "请明确要采购的数量及各色号分配（色号 01/02/03），例如「首购每个色号 200 支」。",
            )
        return True, None, None

    if isinstance(draft, DraftMarketing):
        if draft.channel != "M01" and not _matches_any(float(draft.budget), allowed):
            return (
                False,
                "指令中未提供明确的付费推广预算金额，系统禁止模型自行编造预算。",
                f"请明确 {CHANNEL_NAMES[draft.channel]} 的总预算（{TEST_PARAMS['budgetMin']}–{TEST_PARAMS['budgetMax']} 元），例如「用{CHANNEL_NAMES[draft.channel]}投 300 元」。",
            )
        return True, None, None

    if isinstance(draft, DraftBudget):

        relative_candidates = set(allowed)
        for n in instr_nums:
            relative_candidates.add(_fen(state.budgetTotal + n))
            relative_candidates.add(_fen(state.budgetTotal - n))
        if not _matches_any(float(draft.budget), relative_candidates):
            return (
                False,
                "指令中未提供明确的预算目标或调整幅度，系统禁止模型猜测预算。",
                f"请明确要调整到的总预算（当前 {state.budgetTotal:.2f} 元，范围 {TEST_PARAMS['budgetMin']}–{TEST_PARAMS['budgetMax']} 元）。",
            )
        return True, None, None

    if isinstance(draft, DraftOrderCap):
        stop_words = ("归零", "清零", "不接单", "停止接单", "暂停接单")
        cap_candidates = set(allowed)
        for n in instr_nums:
            cap_candidates.add(float(state.orderCap + n))
            cap_candidates.add(float(state.orderCap - n))
        if draft.cap == 0 and any(w in instruction for w in stop_words):
            return True, None, None
        if not _matches_any(float(draft.cap), cap_candidates):
            return (
                False,
                "指令中未提供明确的接单上限数字，系统禁止模型猜测。",
                f"请明确每日接单上限（0 到 {TEST_PARAMS['orderCap']} 的整数，当前为 {state.orderCap}）。",
            )
        return True, None, None

    return True, None, None


def mirror_validate_draft(
    state: SimState, draft: Draft
) -> tuple[bool, Optional[str], list[str], Optional[str], Optional[Draft]]:

    if state.settled:
        return False, "本轮已结算。", [], None, None

    avail = _fen(state.cashCny - state.fulfillReserveCny)

    if isinstance(draft, DraftPurchase):
        first = len(state.purchases) == 0
        if draft.op == "OP01" and not first:
            return False, "已经有首购，请用追加采购。", [], None, None
        if draft.op == "OP02" and first:
            return False, "还没有首购，不能追加。", [], None, None

        total = 0
        clean_qty: dict[str, int] = {}
        for sku in SKU_IDS:
            val = draft.qty.get(sku, 0)
            if isinstance(val, bool) or not isinstance(val, int) or val < 0:
                return False, f"{SHADE_NAMES[sku]} 要填非负整数", [], None, None
            clean_qty[sku] = val
            total += val

        min_moq = TEST_PARAMS["firstMoq"] if first else TEST_PARAMS["reorderMoq"]
        if total < min_moq:
            msg = f"首购整单至少 {min_moq} 支" if first else f"补货整单至少 {min_moq} 支"
            return False, msg, [], None, None
        if total > TEST_PARAMS["orderMax"]:
            return False, f"单次最多 {TEST_PARAMS['orderMax']} 支", [], None, None

        unit_cost = tier_unit_cost(total)
        if unit_cost is None:
            return False, "数量不在价格档位里", [], None, None

        spend_cny = _fen(total * unit_cost)
        if spend_cny > avail:
            return (
                False,
                f"可用资金不足（需 {spend_cny:.2f} 元，当前可用 {avail:.2f} 元），整笔不会执行",
                [],
                None,
                None,
            )

        kind = "首次采购" if first else "追加采购"
        arrive_day = state.day + TEST_PARAMS["leadDays"]
        remain_cash = _fen(avail - spend_cny)
        lines = [
            f"{kind}共 {total} 支（色号 01: {clean_qty['01']} / 色号 02: {clean_qty['02']} / 色号 03: {clean_qty['03']}）",
            f"商品单价 {unit_cost:g} 元，预计支出 {spend_cny:.2f} 元（确认后剩余可用资金约 {remain_cash:.2f} 元）",
            f"预计第 {arrive_day} 天到货，到货前不可售（含到仓多出的 1 元本轮不入账）。",
        ]
        if arrive_day > TEST_PARAMS["horizonDays"]:
            lines.append(f"注意：到货日晚于第 {TEST_PARAMS['horizonDays']} 天，这批货在本轮内到不了。")
        normalized = DraftPurchase(op=draft.op, qty=clean_qty)
        return True, None, lines, " ".join(lines), normalized

    if isinstance(draft, DraftMarketing):
        if state.channel is not None:
            return False, "营销渠道已经选定，不能更换", [], None, None
        if state.tasks.get("D01") != "已完成":
            return False, "请先完成首次采购", [], None, None
        if len(draft.focus) == 0:
            return False, "至少选择一个推广色号", [], None, None

        budget = 0.0 if draft.channel == "M01" else _fen(draft.budget)
        if draft.channel != "M01":
            if (
                not math.isfinite(budget)
                or budget < TEST_PARAMS["budgetMin"]
                or budget > TEST_PARAMS["budgetMax"]
            ):
                return (
                    False,
                    f"付费预算要在 {TEST_PARAMS['budgetMin']} 到 {TEST_PARAMS['budgetMax']} 元之间",
                    [],
                    None,
                    None,
                )

        ch_name = CHANNEL_NAMES[draft.channel]
        focus_label = "、".join(f"色号 {s}" for s in draft.focus)
        if draft.channel == "M01":
            lines = [
                f"首次营销：{ch_name}（主推 {focus_label}）",
                f"不花推广费，每天每色号产生 {TEST_PARAMS['naturalPerSku']} 单自然需求，确认后立即生成今日需求。",
            ]
        else:
            spend_today = min(float(TEST_PARAMS["dailyAdCap"]), budget)
            short = avail + 0.001 < spend_today
            rate = CHANNELS[draft.channel]["rate"]
            comm = CHANNELS[draft.channel]["commission"]
            comm_note = f"（含 {int(comm * 100)}% 达人佣金）" if comm > 0 else ""
            lines = [
                f"首次营销：{ch_name}{comm_note}，总预算 {budget:.2f} 元，主推 {focus_label}",
                f"按测试参数每 {rate:.2f} 元产生 1 个付费需求，确认后今天投入不超过 {spend_today:.2f} 元（每日封顶 {TEST_PARAMS['dailyAdCap']} 元），并立即生成今日需求。"
                + ("按当前可用资金，今天会跳过付费投入。" if short else ""),
            ]
        normalized = DraftMarketing(
            op="OP03", channel=draft.channel, budget=budget, focus=list(draft.focus)
        )
        return True, None, lines, " ".join(lines), normalized

    if isinstance(draft, DraftBudget):
        if state.channel not in ("M02", "M03"):
            return False, "只有付费渠道可以调整预算。", [], None, None
        spent = _fen(state.budgetTotal - state.budgetLeft)
        budget = _fen(draft.budget)
        if (
            not math.isfinite(budget)
            or budget < TEST_PARAMS["budgetMin"]
            or budget > TEST_PARAMS["budgetMax"]
        ):
            return (
                False,
                f"预算要在 {TEST_PARAMS['budgetMin']} 到 {TEST_PARAMS['budgetMax']} 元之间",
                [],
                None,
                None,
            )
        if budget + 0.001 < spent:
            return False, f"新预算不能低于已经花掉的金额（已花 {spent:.2f} 元）。", [], None, None
        if budget == _fen(state.budgetTotal) and not (draft.resume and state.paused):
            return False, "预算没有变化。", [], None, None

        new_left = _fen(budget - spent)
        lines = [
            f"总预算调整为 {budget:.2f} 元（已花 {spent:.2f} 元，剩余可用预算 {new_left:.2f} 元）",
            "同时恢复付费推广" if (draft.resume and state.paused) else "不改变暂停状态",
            "今天的投入已经发生，从明天起用新预算。"
            if state.cp02Day == state.day
            else "将用于今天尚未执行的投入。",
        ]
        normalized = DraftBudget(op="OP04", budget=budget, resume=draft.resume)
        return True, None, lines, " ".join(lines), normalized

    if isinstance(draft, DraftPause):
        if state.channel not in ("M02", "M03"):
            return False, "当前没有可暂停的付费推广。", [], None, None
        if state.paused:
            return False, "推广已经暂停。", [], None, None
        lines = [
            "暂停后续付费推广投入（仅保留每色每日 4 单自然需求）",
            "今天已发生的费用和需求不撤销。"
            if state.cp02Day == state.day
            else "今天将不再发生付费投入。",
        ]
        return True, None, lines, " ".join(lines), DraftPause(op="OP05")

    if isinstance(draft, DraftFocus):
        if not state.channel:
            return False, "请先选定营销渠道。", [], None, None
        if len(draft.focus) == 0:
            return False, "至少保留一个色号。", [], None, None
        focus_label = "、".join(f"色号 {s}" for s in draft.focus)
        lines = [
            f"后续付费推广需求分配给：{focus_label}",
            f"自然需求仍保持每色每天 {TEST_PARAMS['naturalPerSku']} 单。",
            "今天已生成的需求不变，从明天起生效。"
            if state.cp02Day == state.day
            else "将用于今天的付费需求。",
        ]
        normalized = DraftFocus(op="OP06", focus=list(draft.focus))
        return True, None, lines, " ".join(lines), normalized

    if isinstance(draft, DraftOrderCap):
        if isinstance(draft.cap, bool) or not isinstance(draft.cap, int) or draft.cap < 0 or draft.cap > TEST_PARAMS["orderCap"]:
            return (
                False,
                f"接单上限要是 0 到 {TEST_PARAMS['orderCap']} 的整数",
                [],
                None,
                None,
            )
        lines = [
            f"每日新接单上限从 {state.orderCap} 改为 {draft.cap} 单/日",
            f"仓库发货能力仍是每天 {TEST_PARAMS['shipPerDay']} 单，已接订单继续正常履约。",
        ]
        return True, None, lines, " ".join(lines), DraftOrderCap(op="OP07", cap=draft.cap)


    lines = ["保持现状：不修改采购、营销、库存、资金或时间，仅记录本次决策。"]
    return True, None, lines, " ".join(lines), DraftHold(op="OP08")
