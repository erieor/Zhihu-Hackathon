from __future__ import annotations

from typing import Annotated, Any, Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

TEST_DATA_LABEL = "TEST-V1 测试数据"

SkuId = Literal["01", "02", "03"]
ChannelId = Literal["M01", "M02", "M03"]
OrderStatus = Literal["待发货", "已发货", "已交付", "已回款"]
DemandSource = Literal["natural", "paid"]
PurchaseStatus = Literal["在途", "已到货"]

SKU_IDS: tuple[SkuId, ...] = ("01", "02", "03")

SHADE_NAMES: dict[str, str] = {
    "01": "色号 01",
    "02": "色号 02",
    "03": "色号 03",
}

CHANNEL_NAMES: dict[str, str] = {
    "M01": "自然流量",
    "M02": "达人联盟",
    "M03": "付费广告",
}

CHANNELS: dict[str, dict[str, Any]] = {
    "M01": {"id": "M01", "name": "自然流量", "rate": 0.0, "commission": 0.0},
    "M02": {"id": "M02", "name": "达人联盟", "rate": 2.5, "commission": 0.1},
    "M03": {"id": "M03", "name": "付费广告", "rate": 3.5, "commission": 0.0},
}

OP_NAMES: dict[str, str] = {
    "OP01": "首次采购",
    "OP02": "追加采购",
    "OP03": "首次营销",
    "OP04": "调整预算",
    "OP05": "暂停推广",
    "OP06": "调整推广色号",
    "OP07": "调整接单上限",
    "OP08": "保持现状",
}


def tier_unit_cost(total: int) -> Optional[float]:

    if 900 <= total <= 1200:
        return 4.5
    if 600 <= total <= 899:
        return 5.0
    if 100 <= total <= 599:
        return 5.5
    return None


TEST_PARAMS: dict[str, Any] = {
    "nature": TEST_DATA_LABEL,
    "caseName": "丝绒唇釉 · 泰国试销",
    "horizonDays": 30,
    "openingFundsCny": 12000,
    "prepFeeCny": 1500,
    "depositCny": 500,
    "openingCashCny": 10000,
    "fxCnyPerThb": 0.1957,
    "priceThb": 79,
    "firstMoq": 300,
    "reorderMoq": 100,
    "orderMax": 1200,
    "leadDays": 5,
    "fulfillCny": 3,
    "shipPerDay": 30,
    "deliverDays": 3,
    "payoutDays": 8,
    "platformRate": 0.15,
    "naturalPerSku": 4,
    "dailyAdCap": 50,
    "budgetMin": 100,
    "budgetMax": 1200,
    "orderCap": 30,
}


class TolerantModel(BaseModel):


    model_config = ConfigDict(extra="ignore", populate_by_name=True)


class Purchase(TolerantModel):
    id: str = ""
    day: int = 1
    qty: dict[str, int] = Field(default_factory=lambda: {"01": 0, "02": 0, "03": 0})
    spendCny: float = 0.0
    unitCost: float = 0.0
    arriveDay: int = 1
    status: str = "在途"


class Order(TolerantModel):
    id: str = ""
    n: int = 0
    day: int = 1
    sku: str = "01"
    source: str = "natural"
    grossCny: float = 0.0
    status: str = "待发货"
    shipDay: Optional[int] = None
    deliverDay: Optional[int] = None
    payoutDay: Optional[int] = None
    cogsCny: Optional[float] = None
    receivableCny: Optional[float] = None


class Decision(TolerantModel):
    id: str = ""
    day: int = 1
    title: str = ""
    before: str = ""
    after: str = ""


class SimMessage(TolerantModel):
    id: str = ""
    day: int = 1
    from_: str = Field(default="", alias="from")
    kind: str = "通知"
    text: str = ""
    status: str = "已处理"


class EngineReport(TolerantModel):


    cashCny: float
    salesThb: float
    recognizedCny: float
    profitCny: float
    fulfillRate: float
    inventoryUnits: int
    pendingSettlementCny: float
    scheme: str
    event: str = "本轮未触发"


class SimState(TolerantModel):


    version: int = 3
    day: int = 1
    settled: bool = False
    early: bool = False
    cp02Day: int = 0
    cashCny: float = 10000.0
    fulfillReserveCny: float = 0.0
    marketingSpendCny: float = 0.0
    budgetTotal: float = 0.0
    budgetLeft: float = 0.0
    channel: Optional[ChannelId] = None
    paused: bool = False
    focus: list[SkuId] = Field(default_factory=lambda: ["01", "02", "03"])
    orderCap: int = 30
    onHand: dict[str, int] = Field(default_factory=lambda: {"01": 0, "02": 0, "03": 0})
    reserved: dict[str, int] = Field(default_factory=lambda: {"01": 0, "02": 0, "03": 0})
    inbound: dict[str, int] = Field(default_factory=lambda: {"01": 0, "02": 0, "03": 0})
    avgCost: dict[str, float] = Field(default_factory=lambda: {"01": 0.0, "02": 0.0, "03": 0.0})
    demand: dict[str, int] = Field(default_factory=dict)
    purchases: list[Purchase] = Field(default_factory=list)
    orders: list[Order] = Field(default_factory=list)
    revenueCny: float = 0.0
    platformFeeCny: float = 0.0
    commissionCny: float = 0.0
    cogsCny: float = 0.0
    fulfillmentCny: float = 0.0
    collectedCny: float = 0.0
    receivableCny: float = 0.0
    tasks: dict[str, str] = Field(default_factory=dict)
    decisions: list[Decision] = Field(default_factory=list)
    messages: list[SimMessage] = Field(default_factory=list)
    seq: int = 1

    report: Optional[EngineReport] = None

    @model_validator(mode="before")
    @classmethod
    def _unwrap_nested_snapshot(cls, value: Any) -> Any:

        if not isinstance(value, dict):
            return value
        for wrapper_key in ("simState", "sim_state", "state"):
            nested = value.get(wrapper_key)
            if isinstance(nested, dict) and "day" not in value:
                merged = dict(nested)
                if "report" in value and "report" not in merged:
                    merged["report"] = value["report"]
                return merged
        return value


def _dedupe_skus(focus: list[SkuId]) -> list[SkuId]:
    seen: list[SkuId] = []
    for sku in focus:
        if sku not in seen:
            seen.append(sku)
    return seen


class DraftPurchase(TolerantModel):
    op: Literal["OP01", "OP02"]
    qty: dict[SkuId, int]

    @field_validator("qty", mode="before")
    @classmethod
    def _validate_qty(cls, value: Any) -> dict[str, int]:
        if not isinstance(value, dict):
            raise ValueError("qty 必须为包含 01/02/03 数量的字典")
        unknown = [k for k in value.keys() if k not in SKU_IDS]
        if unknown:
            raise ValueError(f"包含未知色号：{', '.join(map(str, unknown))}")
        normalized: dict[str, int] = {}
        for sku in SKU_IDS:
            raw = value.get(sku, 0)
            if isinstance(raw, bool) or not isinstance(raw, int):
                raise ValueError(f"色号 {sku} 数量必须为整数")
            normalized[sku] = raw
        return normalized


class DraftMarketing(TolerantModel):
    op: Literal["OP03"]
    channel: ChannelId
    budget: float
    focus: list[SkuId]

    @field_validator("budget", mode="before")
    @classmethod
    def _reject_bool_budget(cls, value: Any) -> float:
        if isinstance(value, bool):
            raise ValueError("budget 不能为布尔值")
        return float(value)

    @field_validator("focus")
    @classmethod
    def _normalize_focus(cls, value: list[SkuId]) -> list[SkuId]:
        return _dedupe_skus(value)


class DraftBudget(TolerantModel):
    op: Literal["OP04"]
    budget: float
    resume: bool = False

    @field_validator("budget", mode="before")
    @classmethod
    def _reject_bool_budget(cls, value: Any) -> float:
        if isinstance(value, bool):
            raise ValueError("budget 不能为布尔值")
        return float(value)


class DraftPause(TolerantModel):
    op: Literal["OP05"]


class DraftFocus(TolerantModel):
    op: Literal["OP06"]
    focus: list[SkuId]

    @field_validator("focus")
    @classmethod
    def _normalize_focus(cls, value: list[SkuId]) -> list[SkuId]:
        return _dedupe_skus(value)


class DraftOrderCap(TolerantModel):
    op: Literal["OP07"]
    cap: int

    @field_validator("cap", mode="before")
    @classmethod
    def _reject_bool_cap(cls, value: Any) -> int:
        if isinstance(value, bool) or not isinstance(value, int):
            raise ValueError("cap 必须为整数")
        return value


class DraftHold(TolerantModel):
    op: Literal["OP08"]


Draft = Annotated[
    Union[
        DraftPurchase,
        DraftMarketing,
        DraftBudget,
        DraftPause,
        DraftFocus,
        DraftOrderCap,
        DraftHold,
    ],
    Field(discriminator="op"),
]


class DailyMetrics(BaseModel):


    day: int
    horizonDays: int = 30
    settled: bool
    early: bool
    phase: str
    scheme: str
    channel: Optional[str] = None
    paused: bool
    focus: list[str]
    orderCap: int
    shipPerDay: int = 30

    cashCny: float
    fulfillReserveCny: float
    availableCashCny: float
    marketingSpendCny: float
    budgetTotal: float
    budgetLeft: float

    salesThb: float
    revenueCny: float
    platformFeeCny: float
    commissionCny: float
    cogsCny: float
    fulfillmentCny: float
    recognizedCny: float
    profitCny: float
    collectedCny: float
    receivableCny: float
    pendingSettlementCny: float
    fulfillRate: float

    totalOrders: int
    todayOrders: int
    pendingShipOrders: int
    shippedOrders: int
    deliveredOrders: int
    collectedOrders: int

    inventoryUnits: int
    onHand: dict[str, int]
    reserved: dict[str, int]
    sellable: dict[str, int]
    inbound: dict[str, int]
    inTransitPurchases: int
    event: str = "本轮未触发"


class RiskItem(BaseModel):
    code: str
    level: Literal["high", "medium", "info"]
    title: str
    detail: str
    source: str = "引擎数据"


class SourceRef(BaseModel):
    kind: Literal["引擎数据", "知识库", "知乎", "推测"]
    source: str
    excerpt: Optional[str] = None


class ReportResponse(BaseModel):
    dataLabel: str = TEST_DATA_LABEL
    day: int
    settled: bool
    mode: Literal["llm", "fallback_template"]
    degraded: bool
    degradeReason: Optional[str] = None
    model: Optional[str] = None
    markdown: str
    metrics: DailyMetrics
    risks: list[RiskItem] = Field(default_factory=list)
    sources: list[SourceRef] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class DraftRequest(TolerantModel):


    state: SimState
    instruction: str = Field(..., max_length=1000)

    @model_validator(mode="before")
    @classmethod
    def _normalize_state_key(cls, value: Any) -> Any:
        if not isinstance(value, dict):
            return value
        if "state" not in value:
            for alt in ("simState", "sim_state"):
                if alt in value:
                    copied = dict(value)
                    copied["state"] = copied[alt]
                    return copied
        return value


class DraftResponse(BaseModel):


    ok: bool
    dataLabel: str = TEST_DATA_LABEL
    draft: Optional[Draft] = None
    previewText: Optional[str] = None
    previewLines: list[str] = Field(default_factory=list)
    reason: Optional[str] = None
    clarify: Optional[str] = None
    sources: list[SourceRef] = Field(default_factory=list)
    mode: Literal["llm", "degraded", "rejected"]
    degraded: bool = False
    model: Optional[str] = None
    warnings: list[str] = Field(default_factory=list)


class HealthResponse(BaseModel):
    ok: bool
    model: dict[str, Any]
    rag: dict[str, Any]
