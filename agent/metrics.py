from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP

from agent.schemas import (
    CHANNEL_NAMES,
    SHADE_NAMES,
    SKU_IDS,
    TEST_PARAMS,
    DailyMetrics,
    RiskItem,
    SimState,
)


def _fen(value: float) -> float:
    return float(Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def _phase_key(state: SimState) -> str:
    if state.settled:
        return "结算"
    if state.tasks.get("D01") != "已完成":
        return "采购"
    if state.tasks.get("D02") != "已完成":
        return "营销"
    return "经营"


def extract_daily_metrics(state: SimState) -> DailyMetrics:

    on_hand = {sku: int(state.onHand.get(sku, 0)) for sku in SKU_IDS}
    reserved = {sku: int(state.reserved.get(sku, 0)) for sku in SKU_IDS}
    inbound = {sku: int(state.inbound.get(sku, 0)) for sku in SKU_IDS}
    sellable = {sku: on_hand[sku] - reserved[sku] for sku in SKU_IDS}

    total_orders = len(state.orders)
    today_orders = sum(1 for o in state.orders if o.day == state.day)
    pending_ship = sum(1 for o in state.orders if o.status == "待发货")
    shipped = sum(1 for o in state.orders if o.status == "已发货")
    delivered = sum(1 for o in state.orders if o.status == "已交付")
    collected = sum(1 for o in state.orders if o.status == "已回款")
    in_transit_purchases = sum(1 for p in state.purchases if p.status == "在途")

    if state.report is not None:
        available_cash = _fen(state.report.cashCny)
        sales_thb = _fen(state.report.salesThb)
        recognized_cny = _fen(state.report.recognizedCny)
        profit_cny = _fen(state.report.profitCny)
        fulfill_rate = round(float(state.report.fulfillRate), 4)
        inventory_units = int(state.report.inventoryUnits)
        pending_settlement = _fen(state.report.pendingSettlementCny)
        scheme = state.report.scheme
        event = state.report.event
    else:
        available_cash = _fen(state.cashCny - state.fulfillReserveCny)
        sales_thb = _fen(total_orders * TEST_PARAMS["priceThb"])
        recognized_cny = _fen(state.revenueCny - state.platformFeeCny)
        profit_cny = _fen(
            recognized_cny
            - state.commissionCny
            - state.cogsCny
            - state.fulfillmentCny
            - state.marketingSpendCny
        )
        done_orders = delivered + collected
        fulfill_rate = round(done_orders / total_orders, 4) if total_orders > 0 else 0.0
        inventory_units = sum(on_hand.values())
        pending_settlement = _fen(state.receivableCny)
        scheme = CHANNEL_NAMES.get(state.channel, "未选择") if state.channel else "未选择"
        event = "本轮未触发"

    return DailyMetrics(
        day=state.day,
        horizonDays=TEST_PARAMS["horizonDays"],
        settled=state.settled,
        early=state.early,
        phase=_phase_key(state),
        scheme=scheme,
        channel=state.channel,
        paused=state.paused,
        focus=list(state.focus),
        orderCap=state.orderCap,
        shipPerDay=TEST_PARAMS["shipPerDay"],
        cashCny=_fen(state.cashCny),
        fulfillReserveCny=_fen(state.fulfillReserveCny),
        availableCashCny=available_cash,
        marketingSpendCny=_fen(state.marketingSpendCny),
        budgetTotal=_fen(state.budgetTotal),
        budgetLeft=_fen(state.budgetLeft),
        salesThb=sales_thb,
        revenueCny=_fen(state.revenueCny),
        platformFeeCny=_fen(state.platformFeeCny),
        commissionCny=_fen(state.commissionCny),
        cogsCny=_fen(state.cogsCny),
        fulfillmentCny=_fen(state.fulfillmentCny),
        recognizedCny=recognized_cny,
        profitCny=profit_cny,
        collectedCny=_fen(state.collectedCny),
        receivableCny=_fen(state.receivableCny),
        pendingSettlementCny=pending_settlement,
        fulfillRate=fulfill_rate,
        totalOrders=total_orders,
        todayOrders=today_orders,
        pendingShipOrders=pending_ship,
        shippedOrders=shipped,
        deliveredOrders=delivered,
        collectedOrders=collected,
        inventoryUnits=inventory_units,
        onHand=on_hand,
        reserved=reserved,
        sellable=sellable,
        inbound=inbound,
        inTransitPurchases=in_transit_purchases,
        event=event,
    )


def detect_risks(state: SimState, metrics: DailyMetrics) -> list[RiskItem]:

    risks: list[RiskItem] = []

    if not state.settled:
        if state.tasks.get("D01") == "待处理" or (not state.purchases and metrics.inventoryUnits == 0):
            risks.append(
                RiskItem(
                    code="BLOCK_D01",
                    level="high",
                    title="首次采购待完成",
                    detail=f"当前无采购记录，需完成首次采购（整单至少 {TEST_PARAMS['firstMoq']} 支）后才可推进经营。",
                )
            )
        if state.tasks.get("D02") == "待处理" or (state.channel is None and state.purchases):
            risks.append(
                RiskItem(
                    code="BLOCK_D02",
                    level="high",
                    title="首次营销待选择",
                    detail="尚未选定营销渠道（自然流量/达人联盟/付费广告），选定前时间无法推进。",
                )
            )

    zero_skus = [
        SHADE_NAMES[sku]
        for sku in SKU_IDS
        if metrics.sellable[sku] <= 0 and metrics.inbound[sku] <= 0
    ]
    if zero_skus and state.purchases:
        risks.append(
            RiskItem(
                code="STOCKOUT_NO_INBOUND",
                level="high",
                title="部分色号可售库存为 0 且无在途补货",
                detail=f"{'、'.join(zero_skus)} 当前可售 0 支且无在途库存，存在漏单风险。",
            )
        )

    low_skus = [
        f"{SHADE_NAMES[sku]}（可售 {metrics.sellable[sku]} 支）"
        for sku in SKU_IDS
        if 0 < metrics.sellable[sku] <= 12 and metrics.inbound[sku] == 0
    ]
    if low_skus:
        risks.append(
            RiskItem(
                code="LOW_STOCK",
                level="medium",
                title="低库存预警",
                detail=f"{'、'.join(low_skus)} 库存偏低且无在途补货（补货到货周期 {TEST_PARAMS['leadDays']} 天）。",
            )
        )

    if metrics.pendingShipOrders > metrics.shipPerDay:
        risks.append(
            RiskItem(
                code="SHIP_BACKLOG",
                level="high",
                title="待发货积压超过日发货上限",
                detail=f"待发货 {metrics.pendingShipOrders} 单，超过每日发货上限 {metrics.shipPerDay} 单，可考虑下调接单上限（当前 {metrics.orderCap}）。",
            )
        )

    if metrics.channel in ("M02", "M03") and metrics.budgetLeft <= 0 and not metrics.paused:
        risks.append(
            RiskItem(
                code="BUDGET_EXHAUSTED",
                level="medium",
                title="付费推广预算已耗尽",
                detail=f"渠道「{metrics.scheme}」剩余预算为 0.00 元（总预算 {metrics.budgetTotal:.2f} 元），后续仅剩自然需求。",
            )
        )

    if metrics.availableCashCny < 500:
        risks.append(
            RiskItem(
                code="LOW_CASH",
                level="high",
                title="可用资金偏低",
                detail=f"当前可用资金 {metrics.availableCashCny:.2f} 元（现金 {metrics.cashCny:.2f} 元，履约预留 {metrics.fulfillReserveCny:.2f} 元），可能影响补货或履约接单。",
            )
        )

    if not risks:
        risks.append(
            RiskItem(
                code="NO_CRITICAL_RISK",
                level="info",
                title="暂无高危异常",
                detail="当前资金、库存与待发货队列未触发高危阈值，可按计划推进并持续关注在途与回款。",
            )
        )

    return risks
