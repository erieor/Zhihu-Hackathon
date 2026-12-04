from __future__ import annotations

import json
import re
from typing import Any

from agent.config import TEST_DATA_LABEL
from agent.schemas import SKU_IDS, TEST_PARAMS, DailyMetrics, SimState

REPORT_SYSTEM_PROMPT = """你是渡海 Crossveil 跨境电商经营模拟的「经营应对 Ops Advisor」，负责撰写每日经营日报。

你必须严格遵守以下硬约束：
1. 【数字唯一来源】报告中出现的每一个数字都必须逐字引用输入 JSON 中 `metrics` / `risks` 给出的引擎字段，严禁自行加减乘除计算利润、收入、成本、费率或预测销量。
2. 【来源标注】每条核心结论必须带来源标注：`[引擎数据]`、`[知识库]` 或 `[推测]`；禁止编造不存在的引擎字段或平台规则。
3. 【TEST-V1 声明】报告顶部必须明确标注「TEST-V1 测试数据，仅用于模拟推演，不代表真实商业报价或经营可行性」。
4. 【不承诺收益】不得承诺回本、利润或转化率，仅基于当前引擎状态给出谨慎、可执行的明日观察与操作方向。
5. 【格式】使用简洁中文 Markdown，包含以下小节：
   - 今日概览
   - 接单与履约
   - 资金与库存
   - 风险提示
   - 明日建议
"""


DRAFT_SYSTEM_PROMPT = """你是渡海 Crossveil 跨境电商经营模拟的「经营应对 Ops Advisor」，负责把用户的一句话操作指令转换为严格对齐引擎的 OP01–OP08 结构化操作草案（JSON）。

你必须严格输出单个合法 JSON 对象（不要输出任何 Markdown 围栏或多余文字），结构固定为：
{
  "status": "draft" | "clarify" | "conflict",
  "draft": <OP01-OP08 对象，仅 status=="draft" 时非 null，否则必须为 null>,
  "reason": <字符串或 null；status 为 "conflict" 或 "clarify" 时填写简明原因>,
  "clarify": <字符串或 null；仅 status=="clarify" 时填写给用户的具体追问问题>
}

允许的 8 种操作（draft 字段必须严格匹配，不得新增或改名字段）：
- OP01（首次采购，仅在 hasPurchases==false 时可用）：{"op":"OP01","qty":{"01":<非负整数>,"02":<非负整数>,"03":<非负整数>}}
- OP02（追加采购，仅在 hasPurchases==true 时可用）：{"op":"OP02","qty":{"01":<非负整数>,"02":<非负整数>,"03":<非负整数>}}
- OP03（首次营销，仅在 d01Done==true 且 channel==null 时可用）：{"op":"OP03","channel":"M01"|"M02"|"M03","budget":<数字，M01填0>,"focus":["01"|"02"|"03",...]}
  - 渠道映射：自然流量=M01，达人联盟=M02，付费广告=M03
- OP04（调整预算，仅在 channel 为 M02/M03 时可用）：{"op":"OP04","budget":<新总预算数字>,"resume":<true|false>}
- OP05（暂停推广，仅在 channel 为 M02/M03 且 paused==false 时可用）：{"op":"OP05"}
- OP06（调整推广色号，仅在 channel!=null 时可用）：{"op":"OP06","focus":["01"|"02"|"03",...]}
- OP07（调整接单上限）：{"op":"OP07","cap":<0到30的整数>}
- OP08（保持现状）：{"op":"OP08"}

硬约束（违反任何一条都不可接受）：
1. 【严禁猜测含糊指令】若指令缺少必要数字或参数（例如「多备点货」「补点货」没给具体数量、「开达人联盟」没给预算、「调一下接单上限」没给数字），必须返回 status="clarify"、draft=null，并在 clarify 中提出清晰追问。
2. 【色号口径（TEST-V1）】当前 TEST-V1 仅定义了三个固定编号色号：`01`（色号 01）、`02`（色号 02）、`03`（色号 03），没有定义色号别名（如「珊瑚红」「豆沙色」等）。若用户明确给出编号（01/02/03、全部/三色/每个色号），直接映射；若用户使用未定义的颜色别名导致无法唯一确定对应 01/02/03 哪一个，必须返回 status="clarify"、draft=null，请用户确认对应色号 01/02/03。首次营销（OP03）若用户未限定特定色号，可沿用引擎当前 focus（通常为 ["01","02","03"]）。
3. 【冲突直接拒绝】若指令与当前状态冲突（如已有首购仍要求首次采购、尚未首购就要求追加采购或首次营销、已选定营销渠道又要求首次营销或更换渠道、自然流量下要求暂停推广或调整预算、推广已暂停又要求暂停、本轮已结算），必须返回 status="conflict"、draft=null，并在 reason 说明原因。
4. 【数字硬约束】草案中的数量、预算、接单上限只能严格来自用户指令本身或引擎状态，严禁编造数字、单价、费率或预算。
"""


def build_report_user_prompt(
    sim_state: SimState,
    metrics_dict: dict[str, Any],
    risks: list[dict[str, Any]],
    rag_chunks: list[dict[str, Any]],
) -> str:

    recent_decisions = [d.model_dump() for d in sim_state.decisions[-5:]]
    recent_messages = [m.model_dump(by_alias=True) for m in sim_state.messages[:5]]
    rag_context = [
        {
            "source": c.get("source", ""),
            "heading": c.get("heading", ""),
            "excerpt": str(c.get("content", ""))[:260],
        }
        for c in rag_chunks[:5]
    ]

    user_payload = {
        "dataLabel": TEST_DATA_LABEL,
        "metrics": metrics_dict,
        "risks": risks,
        "recentDecisions": recent_decisions,
        "recentMessages": recent_messages,
        "knowledgeReferences": rag_context,
    }
    return (
        "请根据以下只读引擎事实 JSON 生成今日经营日报。"
        "严禁自行计算或修改任何数字：\n\n"
        + json.dumps(user_payload, ensure_ascii=False, indent=2)
    )


def build_draft_user_prompt(
    sim_state: SimState,
    metrics: DailyMetrics,
    instruction: str,
) -> str:

    state_summary = {
        "dataLabel": TEST_DATA_LABEL,
        "day": metrics.day,
        "horizonDays": metrics.horizonDays,
        "settled": sim_state.settled,
        "phase": metrics.phase,
        "hasPurchases": len(sim_state.purchases) > 0,
        "d01Done": sim_state.tasks.get("D01") == "已完成",
        "d02Done": sim_state.tasks.get("D02") == "已完成",
        "availableCashCny": metrics.availableCashCny,
        "channel": sim_state.channel,
        "channelName": metrics.scheme,
        "paused": sim_state.paused,
        "budgetTotal": metrics.budgetTotal,
        "budgetLeft": metrics.budgetLeft,
        "focus": list(sim_state.focus),
        "orderCap": sim_state.orderCap,
        "sellable": metrics.sellable,
        "inbound": metrics.inbound,
        "rules": {
            "shades": list(SKU_IDS),
            "firstMoq": TEST_PARAMS["firstMoq"],
            "reorderMoq": TEST_PARAMS["reorderMoq"],
            "orderMax": TEST_PARAMS["orderMax"],
            "budgetMin": TEST_PARAMS["budgetMin"],
            "budgetMax": TEST_PARAMS["budgetMax"],
            "orderCapMax": TEST_PARAMS["orderCap"],
        },
    }
    return (
        "当前引擎状态（只读，TEST-V1）：\n"
        + json.dumps(state_summary, ensure_ascii=False, indent=2)
        + f"\n\n用户指令：{instruction}\n\n"
        "请输出单个合法 JSON 对象（不要编造任何未提供的数字）："
    )


def _extract_json_object(raw: str) -> dict[str, Any]:

    cleaned = raw.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start == -1 or end == -1 or end <= start:
            raise
        parsed = json.loads(cleaned[start : end + 1])
    if not isinstance(parsed, dict):
        raise ValueError("LLM draft output is not a JSON object")
    return parsed
