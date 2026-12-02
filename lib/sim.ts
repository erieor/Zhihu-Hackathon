import {
  emptyQty,
  SKU_IDS,
  TEST_PARAMS,
  type SchemeId,
  type SkuId,
} from "./test-params";

export type Qty = Record<SkuId, number>;

export type Purchase = {
  id: string;
  day: number;
  qty: Qty;
  spendCny: number;
  arriveDay: number;
  status: "在途" | "已到货";
};

export type OrderBatch = {
  id: string;
  day: number;
  sku: SkuId;
  qty: number;
  shipped: number;
  amountThb: number;
  pay: "已支付";
  fulfill: "待履约" | "部分交付" | "已交付";
  afterSale: "无" | "未承接";
};

export type Decision = {
  id: string;
  day: number;
  title: string;
  before: string;
  after: string;
};

export type SimMessage = {
  id: string;
  day: number;
  from: string;
  kind: "通知" | "风险" | "商业" | "重大";
  text: string;
  status: "待处理" | "已处理";
};

export type MajorStatus = "未出现" | "待处理" | "已处理";

export type SimState = {
  day: number;
  settled: boolean;
  selected: boolean;
  cashCny: number;
  collectedCny: number;
  marketingSpendCny: number;
  scheme: SchemeId | null;
  onHand: Qty;
  inbound: Qty;
  purchases: Purchase[];
  orders: OrderBatch[];
  major: MajorStatus;
  majorChoice: string | null;
  decisions: Decision[];
  messages: SimMessage[];
  seq: number;
};

export type Result = { ok: boolean; message: string; state: SimState };

export type PurchasePreview = {
  ok: boolean;
  errors: string[];
  total: number;
  spendCny: number;
  arriveDay: number;
};

const P = TEST_PARAMS;

export function createInitial(): SimState {
  return {
    day: 1,
    settled: false,
    selected: false,
    cashCny: P.openingCashCny,
    collectedCny: 0,
    marketingSpendCny: 0,
    scheme: null,
    onHand: emptyQty(),
    inbound: emptyQty(),
    purchases: [],
    orders: [],
    major: "未出现",
    majorChoice: null,
    decisions: [],
    messages: [
      {
        id: "m0",
        day: 1,
        from: "系统",
        kind: "通知",
        text: "本轮使用临时测试数据。汇率、费率、履约模式尚未核实。",
        status: "已处理",
      },
    ],
    seq: 1,
  };
}

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function nextId(state: SimState, prefix: string) {
  state.seq += 1;
  return `${prefix}-${state.seq}`;
}

export function sellable(state: SimState, sku: SkuId) {
  return state.onHand[sku];
}

export function pendingQty(state: SimState, sku?: SkuId) {
  return state.orders.reduce((sum, order) => {
    if (sku && order.sku !== sku) return sum;
    return sum + (order.qty - order.shipped);
  }, 0);
}

export function salesThb(state: SimState) {
  return state.orders.reduce((sum, order) => sum + order.amountThb, 0);
}

export function shippedUnits(state: SimState) {
  return state.orders.reduce((sum, order) => sum + order.shipped, 0);
}

export function recognizedCny(state: SimState) {
  const gross = shippedUnits(state) * P.priceThb * P.fxCnyPerThb;
  return gross * (1 - P.platformRate);
}

export function platformFeeCny(state: SimState) {
  const gross = shippedUnits(state) * P.priceThb * P.fxCnyPerThb;
  return gross * P.platformRate;
}

export function logisticsCny(state: SimState) {
  return shippedUnits(state) * P.logisticsCnyPerUnit;
}

export function cogsCny(state: SimState) {
  return shippedUnits(state) * P.costCny;
}

export function profitCny(state: SimState) {
  return recognizedCny(state) - cogsCny(state) - logisticsCny(state) - state.marketingSpendCny;
}

export function inventoryAssetCny(state: SimState) {
  const units = SKU_IDS.reduce((sum, sku) => sum + state.onHand[sku] + state.inbound[sku], 0);
  return units * P.costCny;
}

export function pendingSettlementCny(state: SimState) {
  return Math.max(0, recognizedCny(state) - state.collectedCny);
}

export function fulfillRate(state: SimState) {
  const total = state.orders.reduce((sum, order) => sum + order.qty, 0);
  if (total === 0) return 0;
  return shippedUnits(state) / total;
}

export type TaskId = "select" | "procure" | "market" | "event" | "fulfill";

export type TaskInfo = {
  id: TaskId;
  title: string;
  brief: string;
  blocksAdvance: boolean;
};

export function currentTask(state: SimState): TaskInfo | null {
  if (state.settled) return null;
  if (!state.selected) {
    return {
      id: "select",
      title: "确认固定商品",
      brief: "商品已固定为丝绒唇釉 3 个色号。确认后进入采购，不推进时间。",
      blocksAdvance: true,
    };
  }
  if (state.purchases.length === 0) {
    return {
      id: "procure",
      title: "制定首批采购计划",
      brief: "为三个色号分配数量。确认后占用资金，到货前不计入可售库存。",
      blocksAdvance: true,
    };
  }
  if (state.day >= 8 && !state.scheme) {
    return {
      id: "market",
      title: "确认营销投入",
      brief: "选择一个测试方案。确认后记账，订单在下一次推进时生成。",
      blocksAdvance: true,
    };
  }
  if (state.major === "待处理") {
    return {
      id: "event",
      title: "处理重大事件",
      brief: "达人推广后需求增长。时间已暂停，处理完成前不能继续经营。",
      blocksAdvance: true,
    };
  }
  if (canShip(state)) {
    return {
      id: "fulfill",
      title: "处理履约批次",
      brief: "按现有可售库存交付待履约订单。未交付的部分保持待履约。",
      blocksAdvance: true,
    };
  }
  return null;
}

export function phaseKey(state: SimState) {
  if (state.settled) return "结算";
  if (!state.selected) return "选品";
  if (state.purchases.length === 0 || state.day < 8) return "采购";
  if (state.day < 12) return "销售";
  if (pendingQty(state) > 0) return "交付";
  return "交付";
}

export const PHASES = ["选品", "采购", "销售", "交付", "结算"] as const;

function pushDecision(state: SimState, title: string, before: string, after: string) {
  state.decisions.push({
    id: nextId(state, "d"),
    day: state.day,
    title,
    before,
    after,
  });
}

export function confirmSelect(state: SimState): Result {
  if (state.selected) {
    return { ok: false, message: "选品已经确认，不能重复执行。", state };
  }
  const next = clone(state);
  next.selected = true;
  pushDecision(next, "确认选品", "未确认固定商品", "确认丝绒唇釉 · 3 个色号");
  next.messages.unshift({
    id: nextId(next, "m"),
    day: next.day,
    from: "系统",
    kind: "通知",
    text: "已确认固定商品。可以制定首批采购。",
    status: "已处理",
  });
  return { ok: true, message: "已确认选品。时间未推进。", state: next };
}

export function previewPurchase(qty: Qty, day = 1): PurchasePreview {
  const errors: string[] = [];
  let total = 0;
  for (const sku of SKU_IDS) {
    const value = qty[sku];
    if (!Number.isFinite(value) || value < 0 || !Number.isInteger(value)) {
      errors.push(`${shadeName(sku)} 数量无效`);
      continue;
    }
    if (value !== 0 && value < P.moq) {
      errors.push(`${shadeName(sku)} 低于起订量 ${P.moq}`);
    }
    total += value;
  }
  if (total === 0) errors.push("至少采购一个色号");
  const spendCny = total * P.costCny;
  return {
    ok: errors.length === 0,
    errors,
    total,
    spendCny,
    arriveDay: day + P.leadDays,
  };
}

export function confirmPurchase(state: SimState, qty: Qty): Result {
  if (!state.selected) return { ok: false, message: "请先确认选品。", state };
  if (state.purchases.length > 0) {
    return { ok: false, message: "首批采购已执行，不能重复提交。", state };
  }
  const preview = previewPurchase(qty, state.day);
  if (!preview.ok) {
    return { ok: false, message: preview.errors[0] ?? "采购未通过校验", state };
  }
  if (preview.spendCny > state.cashCny) {
    return { ok: false, message: "可用资金不足，采购未执行。", state };
  }
  const next = clone(state);
  const before = `可用资金 ${Math.round(next.cashCny)}`;
  next.cashCny -= preview.spendCny;
  for (const sku of SKU_IDS) next.inbound[sku] += qty[sku];
  next.purchases.push({
    id: nextId(next, "po"),
    day: next.day,
    qty: { ...qty },
    spendCny: preview.spendCny,
    arriveDay: preview.arriveDay,
    status: "在途",
  });
  pushDecision(
    next,
    "确认首批采购",
    before,
    `支出 ${Math.round(preview.spendCny)}，预计第 ${preview.arriveDay} 天到货`,
  );
  next.messages.unshift({
    id: nextId(next, "m"),
    day: next.day,
    from: "模拟供应商",
    kind: "商业",
    text: `已接受采购单，共 ${preview.total} 件，预计第 ${preview.arriveDay} 天到货。`,
    status: "已处理",
  });
  return { ok: true, message: "采购已确认。库存仍不可售，直到到货。", state: next };
}

export function confirmMarketing(state: SimState, scheme: SchemeId): Result {
  if (state.day < 8) return { ok: false, message: "采购到货后才能确认营销。", state };
  if (state.scheme) return { ok: false, message: "营销方案已确认，不能重复执行。", state };
  const plan = P.schemes[scheme];
  if (plan.budgetCny > state.cashCny) {
    return { ok: false, message: "可用资金不足以支付该方案。", state };
  }
  const next = clone(state);
  const before = `可用资金 ${Math.round(next.cashCny)}`;
  next.cashCny -= plan.budgetCny;
  next.marketingSpendCny += plan.budgetCny;
  next.scheme = scheme;
  pushDecision(next, "确认营销投入", before, `${plan.name}，支出 ${plan.budgetCny}`);
  next.messages.unshift({
    id: nextId(next, "m"),
    day: next.day,
    from: "系统",
    kind: "通知",
    text: `${plan.name}已记账。订单会在继续经营后按测试规则生成。`,
    status: "已处理",
  });
  return { ok: true, message: "营销已确认。订单尚未生成。", state: next };
}

export type EventChoice = "reorder" | "hold" | "custom";

export function resolveCustom(text: string): { choice: "reorder" | "hold"; each?: number } | null {
  const raw = text.trim();
  if (!raw) return null;
  if (raw.includes("控制销售")) return { choice: "hold" };
  const match = raw.match(/追加采购\s*(\d+)?/);
  if (match) {
    const each = match[1] ? Number(match[1]) : P.reorderEach;
    return { choice: "reorder", each };
  }
  return null;
}

export function previewEvent(state: SimState, choice: EventChoice, customText = "") {
  if (state.major !== "待处理") {
    return { ok: false, message: "当前没有待处理的重大事件。", spendCny: 0, extraUnits: 0, note: "" };
  }
  let resolved: "reorder" | "hold" | null = choice === "custom" ? null : choice;
  let each = P.reorderEach;
  if (choice === "custom") {
    const parsed = resolveCustom(customText);
    if (!parsed) {
      return {
        ok: false,
        message: "无法映射到允许的行动。请写「追加采购」或「控制销售」。",
        spendCny: 0,
        extraUnits: 0,
        note: "",
      };
    }
    resolved = parsed.choice;
    if (parsed.each) each = parsed.each;
  }
  if (resolved === "hold") {
    return {
      ok: true,
      message: "不承接新增需求。已有订单保持不变，不追加采购。",
      spendCny: 0,
      extraUnits: 0,
      note: "错过的需求不计入销售额。",
    };
  }
  if (!Number.isInteger(each) || each <= 0) {
    return { ok: false, message: "追加数量无效。", spendCny: 0, extraUnits: 0, note: "" };
  }
  const spendCny = each * SKU_IDS.length * P.costCny;
  if (spendCny > state.cashCny) {
    return { ok: false, message: "可用资金不足，追加采购不会执行。", spendCny, extraUnits: P.spikeUnits, note: "" };
  }
  return {
    ok: true,
    message: `追加每个色号 ${each} 件，并承接 ${P.spikeUnits} 件新增订单。`,
    spendCny,
    extraUnits: P.spikeUnits,
    note: "新采购到货前不能交付这批增量。",
    each,
  };
}

export function confirmEvent(state: SimState, choice: EventChoice, customText = ""): Result {
  const preview = previewEvent(state, choice, customText);
  if (!preview.ok) return { ok: false, message: preview.message, state };
  const next = clone(state);
  const before = `可用资金 ${Math.round(next.cashCny)} · 待履约 ${pendingQty(next)}`;
  if (choice === "hold" || (choice === "custom" && resolveCustom(customText)?.choice === "hold")) {
    next.major = "已处理";
    next.majorChoice = "控制销售";
    pushDecision(next, "控制销售", before, "未承接新增需求");
  } else {
    const each = preview.each ?? P.reorderEach;
    next.cashCny -= preview.spendCny;
    const qty = emptyQty();
    for (const sku of SKU_IDS) {
      qty[sku] = each;
      next.inbound[sku] += each;
    }
    next.purchases.push({
      id: nextId(next, "po"),
      day: next.day,
      qty,
      spendCny: preview.spendCny,
      arriveDay: next.day + P.leadDays,
      status: "在途",
    });
    addOrders(next, P.spikeUnits, "无");
    next.major = "已处理";
    next.majorChoice = `追加采购 ${each}/色号`;
    pushDecision(next, "追加采购", before, `支出 ${Math.round(preview.spendCny)}，新增订单 ${P.spikeUnits} 件`);
  }
  const eventMessage = next.messages.find((item) => item.kind === "重大" && item.status === "待处理");
  if (eventMessage) eventMessage.status = "已处理";
  next.messages.unshift({
    id: nextId(next, "m"),
    day: next.day,
    from: "系统",
    kind: "通知",
    text: preview.message,
    status: "已处理",
  });
  return { ok: true, message: "事件已处理。可以继续查看经营数据。", state: next };
}

function addOrders(state: SimState, units: number, afterSale: OrderBatch["afterSale"]) {
  const shares = splitUnits(units);
  for (const sku of SKU_IDS) {
    const qty = shares[sku];
    if (qty <= 0) continue;
    const shipped = 0;
    state.orders.push({
      id: nextId(state, "so"),
      day: state.day,
      sku,
      qty,
      shipped,
      amountThb: qty * P.priceThb,
      pay: "已支付",
      fulfill: "待履约",
      afterSale,
    });
  }
}

function splitUnits(units: number): Qty {
  const qty = emptyQty();
  let used = 0;
  SKU_IDS.forEach((sku, index) => {
    const shade = P.shades[index];
    if (index === SKU_IDS.length - 1) {
      qty[sku] = units - used;
    } else {
      qty[sku] = Math.round(units * shade.weight);
      used += qty[sku];
    }
  });
  return qty;
}

export function canShip(state: SimState) {
  return SKU_IDS.some((sku) => sellable(state, sku) > 0 && pendingQty(state, sku) > 0);
}

export function previewFulfill(state: SimState) {
  const lines = SKU_IDS.map((sku) => {
    const qty = Math.min(sellable(state, sku), pendingQty(state, sku));
    return { sku, qty };
  });
  const total = lines.reduce((sum, line) => sum + line.qty, 0);
  return {
    ok: total > 0,
    lines,
    total,
    logisticsCny: total * P.logisticsCnyPerUnit,
    message: total > 0 ? `本批可交付 ${total} 件。` : "没有可同时满足的库存和待履约订单。",
  };
}

export function confirmFulfill(state: SimState): Result {
  const preview = previewFulfill(state);
  if (!preview.ok) return { ok: false, message: preview.message, state };
  if (state.major === "待处理") {
    return { ok: false, message: "请先处理重大事件。", state };
  }
  const next = clone(state);
  const before = `可售 ${stockTotal(next)} · 待履约 ${pendingQty(next)}`;
  next.cashCny -= preview.logisticsCny;
  for (const sku of SKU_IDS) {
    let left = Math.min(next.onHand[sku], pendingQty(next, sku));
    next.onHand[sku] -= left;
    for (const order of next.orders) {
      if (left <= 0) break;
      if (order.sku !== sku) continue;
      const room = order.qty - order.shipped;
      if (room <= 0) continue;
      const take = Math.min(room, left);
      order.shipped += take;
      left -= take;
      order.fulfill = order.shipped >= order.qty ? "已交付" : "部分交付";
    }
  }
  pushDecision(next, "确认履约", before, `交付 ${preview.total} 件，物流费 ${preview.logisticsCny}`);
  next.messages.unshift({
    id: nextId(next, "m"),
    day: next.day,
    from: "模拟物流",
    kind: "商业",
    text: `本批已交付 ${preview.total} 件。未交付订单仍为待履约。`,
    status: "已处理",
  });
  return { ok: true, message: preview.message, state: next };
}

function stockTotal(state: SimState) {
  return SKU_IDS.reduce((sum, sku) => sum + state.onHand[sku], 0);
}

function receivePurchases(state: SimState) {
  let arrived = 0;
  for (const purchase of state.purchases) {
    if (purchase.status === "已到货" || purchase.arriveDay > state.day) continue;
    purchase.status = "已到货";
    for (const sku of SKU_IDS) {
      state.inbound[sku] -= purchase.qty[sku];
      state.onHand[sku] += purchase.qty[sku];
      arrived += purchase.qty[sku];
    }
  }
  if (arrived > 0) {
    state.messages.unshift({
      id: nextId(state, "m"),
      day: state.day,
      from: "模拟物流",
      kind: "通知",
      text: `${arrived} 件采购已到货，计入可售库存。`,
      status: "已处理",
    });
  }
}

function payout(state: SimState) {
  const due = recognizedCny(state) - state.collectedCny;
  const pay = Math.max(0, Math.round(due * P.payoutRate));
  if (pay <= 0) return;
  state.collectedCny += pay;
  state.cashCny += pay;
  state.messages.unshift({
    id: nextId(state, "m"),
    day: state.day,
    from: "模拟平台",
    kind: "商业",
    text: `测试回款 ${pay} 元已入账。其余确认收入仍为待结算。`,
    status: "已处理",
  });
}

export function advanceBlocker(state: SimState) {
  if (state.settled) return "本轮已结算。";
  if (state.major === "待处理") return "重大事件未处理，不能继续经营。";
  const task = currentTask(state);
  if (task?.blocksAdvance) return `请先完成「${task.title}」。`;
  if (!P.nodes.some((node) => node > state.day)) return "已经是最后一个节点。";
  return null;
}

export function advance(state: SimState): Result {
  const blocker = advanceBlocker(state);
  if (blocker) return { ok: false, message: blocker, state };
  const nextDay = P.nodes.find((node) => node > state.day);
  if (!nextDay) return { ok: false, message: "已经是最后一个节点。", state };
  const next = clone(state);
  next.day = nextDay;
  receivePurchases(next);
  if (nextDay === 12 && next.scheme) {
    addOrders(next, P.schemes[next.scheme].units, "无");
    next.major = "待处理";
    next.messages.unshift({
      id: nextId(next, "m"),
      day: next.day,
      from: "模拟达人",
      kind: "重大",
      text: "推广后咨询增加。需要决定追加采购或控制销售。时间已暂停。",
      status: "待处理",
    });
  }
  if (nextDay === 20) payout(next);
  if (nextDay === 30) {
    next.settled = true;
    next.messages.unshift({
      id: nextId(next, "m"),
      day: next.day,
      from: "系统",
      kind: "通知",
      text: "本轮已结算并冻结。未完成订单和未回款仍保留。",
      status: "已处理",
    });
  }
  return { ok: true, message: `已推进到第 ${nextDay} 天。`, state: next };
}

export type Report = {
  cashCny: number;
  salesThb: number;
  recognizedCny: number;
  profitCny: number;
  fulfillRate: number;
  inventoryUnits: number;
  pendingSettlementCny: number;
  scheme: string;
  event: string;
};

export function report(state: SimState): Report {
  return {
    cashCny: state.cashCny,
    salesThb: salesThb(state),
    recognizedCny: recognizedCny(state),
    profitCny: profitCny(state),
    fulfillRate: fulfillRate(state),
    inventoryUnits: SKU_IDS.reduce((sum, sku) => sum + state.onHand[sku], 0),
    pendingSettlementCny: pendingSettlementCny(state),
    scheme: state.scheme ? P.schemes[state.scheme].name : "未投放",
    event: state.majorChoice ?? "未处理",
  };
}

/** 用同一套规则跑一条固定路线，供复盘对照。不是作者的历史路线。 */
export function baselineState() {
  let state = createInitial();
  state = confirmSelect(state).state;
  state = confirmPurchase(state, { "01": 200, "02": 160, "03": 120 }).state;
  state = advance(state).state;
  state = confirmMarketing(state, "A").state;
  state = advance(state).state;
  state = confirmEvent(state, "hold").state;
  state = confirmFulfill(state).state;
  state = advance(state).state;
  state = advance(state).state;
  return state;
}

export function shadeName(sku: SkuId) {
  return P.shades.find((shade) => shade.id === sku)?.name ?? sku;
}

export function purchaseSpend(state: SimState) {
  return state.purchases.reduce((sum, purchase) => sum + purchase.spendCny, 0);
}
