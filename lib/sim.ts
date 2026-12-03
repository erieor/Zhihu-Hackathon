import {
  CHANNELS,
  emptyQty,
  SKU_IDS,
  TEST_PARAMS,
  tierUnitCost,
  type ChannelId,
  type SkuId,
} from "./test-params";

export type Qty = Record<SkuId, number>;

export type Purchase = {
  id: string;
  day: number;
  qty: Qty;
  spendCny: number;
  unitCost: number;
  arriveDay: number;
  status: "在途" | "已到货";
};

export type OrderStatus = "待发货" | "已发货" | "已交付" | "已回款";
export type DemandSource = "natural" | "paid";

export type Order = {
  id: string;
  n: number;
  day: number;
  sku: SkuId;
  source: DemandSource;
  grossCny: number;
  status: OrderStatus;
  shipDay?: number;
  deliverDay?: number;
  payoutDay?: number;
  cogsCny?: number;
  receivableCny?: number;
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
  kind: "通知" | "风险" | "商业";
  text: string;
  status: "已处理";
};

export type TaskId =
  | "PRE01"
  | "PRE02"
  | "PRE03"
  | "D01"
  | "SYS01"
  | "D02"
  | "OBS01"
  | "D03"
  | "EVT-01"
  | "OBS02"
  | "SYS02"
  | "REV01";

export type TaskStatus = "未开始" | "待处理" | "处理中" | "已完成" | "异常" | "已跳过";

export type SimState = {
  version: 3;
  day: number;
  settled: boolean;
  early: boolean;
  /** 已跑过当日 CP02 的日期。0 表示还没有。 */
  cp02Day: number;
  cashCny: number;
  fulfillReserveCny: number;
  marketingSpendCny: number;
  budgetTotal: number;
  budgetLeft: number;
  channel: ChannelId | null;
  paused: boolean;
  focus: SkuId[];
  orderCap: number;
  onHand: Qty;
  reserved: Qty;
  inbound: Qty;
  avgCost: Qty;
  demand: Record<string, number>;
  purchases: Purchase[];
  orders: Order[];
  revenueCny: number;
  platformFeeCny: number;
  commissionCny: number;
  cogsCny: number;
  fulfillmentCny: number;
  collectedCny: number;
  receivableCny: number;
  tasks: Record<TaskId, TaskStatus>;
  decisions: Decision[];
  messages: SimMessage[];
  seq: number;
};

export type Result = { ok: boolean; message: string; state: SimState };

export type PurchasePreview = {
  ok: boolean;
  errors: string[];
  total: number;
  unitCost: number;
  spendCny: number;
  arriveDay: number;
  kind: "首次采购" | "追加采购";
};

const P = TEST_PARAMS;
const UNIT_GROSS = fen(P.priceThb * P.fxCnyPerThb);

const TASK_ORDER: TaskId[] = [
  "PRE01",
  "PRE02",
  "PRE03",
  "D01",
  "SYS01",
  "D02",
  "OBS01",
  "D03",
  "EVT-01",
  "OBS02",
  "SYS02",
  "REV01",
];

export const TASK_DEFS: Record<TaskId, { title: string; brief: string; blocksAdvance: boolean }> = {
  PRE01: { title: "确认案例", brief: "确认这是一局泰国唇釉试销。", blocksAdvance: false },
  PRE02: { title: "确认商品", brief: "商品固定为一款哑光丝绒唇釉、三个色号。", blocksAdvance: false },
  PRE03: { title: "确认资金和经营条件", brief: "确认 TEST-V1 的可用资金和测试条件。", blocksAdvance: false },
  D01: { title: "首次采购", brief: "整单至少 300 支，单个色号可以是 0。确认后占用资金，到货前不能卖。", blocksAdvance: true },
  SYS01: { title: "首次采购到货", brief: "首单实际入库后自动完成，不挡住时间。", blocksAdvance: false },
  D02: { title: "首次营销", brief: "在自然流量、达人联盟、付费广告里选一个。达人和广告不能中途互换。", blocksAdvance: true },
  OBS01: { title: "销售表现观察", brief: "看过承接和库存之后，用确认按钮完成。只打开面板不算完成。", blocksAdvance: false },
  D03: { title: "主线市场事件", brief: "本轮不触发。", blocksAdvance: false },
  "EVT-01": { title: "动态重大事件", brief: "本轮不触发。", blocksAdvance: false },
  OBS02: { title: "履约及资金观察", brief: "出现交付后可以确认。不挡住下一天。", blocksAdvance: false },
  SYS02: { title: "经营结算", brief: "第 30 天做完当日业务后结算，也可以提前结束。", blocksAdvance: false },
  REV01: { title: "经营复盘", brief: "可选。结算后到复盘页确认。", blocksAdvance: false },
};

export function fen(value: number) {
  return Math.round(value * 100) / 100;
}

function demandKey(sku: SkuId, source: DemandSource) {
  return `${sku}:${source}`;
}

function blankTasks(): Record<TaskId, TaskStatus> {
  return {
    PRE01: "已完成",
    PRE02: "已完成",
    PRE03: "已完成",
    D01: "待处理",
    SYS01: "未开始",
    D02: "未开始",
    OBS01: "未开始",
    D03: "未开始",
    "EVT-01": "未开始",
    OBS02: "未开始",
    SYS02: "未开始",
    REV01: "未开始",
  };
}

export function createInitial(): SimState {
  const state: SimState = {
    version: 3,
    day: 1,
    settled: false,
    early: false,
    cp02Day: 0,
    cashCny: P.openingCashCny,
    fulfillReserveCny: 0,
    marketingSpendCny: 0,
    budgetTotal: 0,
    budgetLeft: 0,
    channel: null,
    paused: false,
    focus: [...SKU_IDS],
    orderCap: P.orderCap,
    onHand: emptyQty(),
    reserved: emptyQty(),
    inbound: emptyQty(),
    avgCost: emptyQty(),
    demand: {},
    purchases: [],
    orders: [],
    revenueCny: 0,
    platformFeeCny: 0,
    commissionCny: 0,
    cogsCny: 0,
    fulfillmentCny: 0,
    collectedCny: 0,
    receivableCny: 0,
    tasks: blankTasks(),
    decisions: [],
    messages: [],
    seq: 1,
  };
  pushDecision(state, "确认开局", "第 0 天准备", "已确认案例、商品、资金和经营条件");
  note(state, "系统", "通知", "本轮使用 TEST-V1。准备费和含到仓多出的 1 元暂不入账。从第 1 天逐日经营。");
  return state;
}

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function nextId(state: SimState, prefix: string) {
  state.seq += 1;
  return `${prefix}-${state.seq}`;
}

function note(state: SimState, from: string, kind: SimMessage["kind"], text: string) {
  state.messages.unshift({
    id: nextId(state, "m"),
    day: state.day,
    from,
    kind,
    text,
    status: "已处理",
  });
  if (state.messages.length > 40) state.messages.length = 40;
}

function pushDecision(state: SimState, title: string, before: string, after: string) {
  state.decisions.push({ id: nextId(state, "d"), day: state.day, title, before, after });
}

export function availableCash(state: SimState) {
  return fen(state.cashCny - state.fulfillReserveCny);
}

export function sellable(state: SimState, sku: SkuId) {
  return state.onHand[sku] - state.reserved[sku];
}

export function pendingQty(state: SimState, sku?: SkuId) {
  return state.orders.reduce((sum, order) => {
    if (order.status !== "待发货") return sum;
    if (sku && order.sku !== sku) return sum;
    return sum + 1;
  }, 0);
}

export function salesThb(state: SimState) {
  return state.orders.length * P.priceThb;
}

export function recognizedCny(state: SimState) {
  return fen(state.revenueCny - state.platformFeeCny);
}

export function profitCny(state: SimState) {
  return fen(recognizedCny(state) - state.commissionCny - state.cogsCny - state.fulfillmentCny - state.marketingSpendCny);
}

export function inventoryAssetCny(state: SimState) {
  const inbound = state.purchases.reduce((sum, purchase) => {
    return purchase.status === "在途" ? sum + purchase.spendCny : sum;
  }, 0);
  const onHand = SKU_IDS.reduce((sum, sku) => sum + state.onHand[sku] * state.avgCost[sku], 0);
  const shipped = state.orders.reduce((sum, order) => {
    return order.status === "已发货" ? sum + (order.cogsCny ?? 0) : sum;
  }, 0);
  return fen(inbound + onHand + shipped);
}

export function pendingSettlementCny(state: SimState) {
  return state.receivableCny;
}

export function fulfillRate(state: SimState) {
  if (state.orders.length === 0) return 0;
  const done = state.orders.filter((order) => order.status === "已交付" || order.status === "已回款").length;
  return done / state.orders.length;
}

export function purchaseSpend(state: SimState) {
  return fen(state.purchases.reduce((sum, purchase) => sum + purchase.spendCny, 0));
}

export function shadeName(sku: SkuId) {
  return P.shades.find((shade) => shade.id === sku)?.name ?? sku;
}

export function channelName(channel: ChannelId | null) {
  return channel ? CHANNELS[channel].name : "未选择";
}

export type TaskInfo = {
  id: TaskId;
  title: string;
  brief: string;
  blocksAdvance: boolean;
};

export function currentTask(state: SimState): TaskInfo | null {
  if (state.settled && state.tasks.REV01 !== "待处理") return null;
  const preferred: TaskId[] = ["D01", "D02", "OBS01", "OBS02", "REV01"];
  for (const id of preferred) {
    if (state.tasks[id] !== "待处理") continue;
    if ((id === "OBS01" || id === "OBS02" || id === "REV01") && state.tasks.D01 === "待处理") continue;
    const def = TASK_DEFS[id];
    return { id, title: def.title, brief: def.brief, blocksAdvance: def.blocksAdvance && !state.settled };
  }
  return null;
}

export function taskRows(state: SimState) {
  return TASK_ORDER.map((id) => ({ id, status: state.tasks[id], ...TASK_DEFS[id] }));
}

export function phaseKey(state: SimState) {
  if (state.settled) return "结算";
  if (state.tasks.D01 !== "已完成") return "采购";
  if (state.tasks.D02 !== "已完成") return "营销";
  return "经营";
}

export const PHASES = ["准备", "采购", "营销", "经营", "结算"] as const;

export function previewPurchase(state: SimState, qty: Qty): PurchasePreview {
  const first = state.purchases.length === 0;
  const errors: string[] = [];
  let total = 0;
  for (const sku of SKU_IDS) {
    const value = qty[sku];
    if (!Number.isInteger(value) || value < 0) {
      errors.push(`${shadeName(sku)} 要填非负整数`);
      continue;
    }
    total += value;
  }
  const min = first ? P.firstMoq : P.reorderMoq;
  if (errors.length === 0 && total < min) errors.push(first ? `首购整单至少 ${min} 支` : `补货整单至少 ${min} 支`);
  if (total > P.orderMax) errors.push(`单次最多 ${P.orderMax} 支`);
  const unitCost = tierUnitCost(total) ?? 0;
  if (errors.length === 0 && unitCost === 0) errors.push("数量不在价格档位里");
  const spendCny = fen(total * unitCost);
  if (errors.length === 0 && spendCny > availableCash(state)) errors.push("可用资金不足，整笔不会执行");
  return {
    ok: errors.length === 0,
    errors,
    total,
    unitCost,
    spendCny,
    arriveDay: state.day + P.leadDays,
    kind: first ? "首次采购" : "追加采购",
  };
}

export function confirmPurchase(state: SimState, qty: Qty): Result {
  if (state.settled) return { ok: false, message: "本轮已结算，不能再采购。", state };
  const preview = previewPurchase(state, qty);
  if (!preview.ok) return { ok: false, message: preview.errors[0] ?? "采购未通过校验", state };
  const next = clone(state);
  const before = `可用 ${availableCash(next).toFixed(2)}`;
  next.cashCny = fen(next.cashCny - preview.spendCny);
  for (const sku of SKU_IDS) next.inbound[sku] += qty[sku];
  next.purchases.push({
    id: nextId(next, "po"),
    day: next.day,
    qty: { ...qty },
    spendCny: preview.spendCny,
    unitCost: preview.unitCost,
    arriveDay: preview.arriveDay,
    status: "在途",
  });
  if (preview.kind === "首次采购") {
    next.tasks.D01 = "已完成";
    next.tasks.SYS01 = "待处理";
    next.tasks.D02 = "待处理";
  }
  pushDecision(next, preview.kind, before, `支出 ${preview.spendCny.toFixed(2)}，第 ${preview.arriveDay} 天到货`);
  note(next, "供应商", "商业", `${preview.kind} ${preview.total} 支已接受，第 ${preview.arriveDay} 天到货。到货前不能销售。`);
  return { ok: true, message: `${preview.kind}已确认。`, state: next };
}

export function previewMarketing(state: SimState, channel: ChannelId, budget: number, focus: SkuId[]) {
  const errors: string[] = [];
  if (state.channel) errors.push("营销渠道已经选定，不能更换");
  if (state.tasks.D01 !== "已完成") errors.push("请先完成首次采购");
  if (focus.length === 0) errors.push("至少选择一个推广色号");
  if (channel !== "M01") {
    if (!Number.isFinite(budget) || budget < P.budgetMin || budget > P.budgetMax) {
      errors.push(`付费预算要在 ${P.budgetMin} 到 ${P.budgetMax} 元之间`);
    }
  }
  const spendToday = channel === "M01" || errors.length > 0 ? 0 : Math.min(P.dailyAdCap, budget);
  const short = channel !== "M01" && errors.length === 0 && availableCash(state) + 0.001 < spendToday;
  return {
    ok: errors.length === 0,
    errors,
    spendToday,
    note: channel === "M01"
      ? "不花钱。每天仍有每色 4 单自然需求。"
      : `确认后今天投入不超过 ${spendToday} 元，以后每天同样封顶。${short ? "按现在的可用资金，今天会跳过投入。" : ""}`,
  };
}

export function confirmMarketing(state: SimState, channel: ChannelId, budget: number, focus: SkuId[]): Result {
  if (state.settled) return { ok: false, message: "本轮已结算。", state };
  const preview = previewMarketing(state, channel, budget, focus);
  if (!preview.ok) return { ok: false, message: preview.errors[0] ?? "营销未通过校验", state };
  const next = clone(state);
  next.channel = channel;
  next.focus = [...focus];
  next.paused = false;
  if (channel === "M01") {
    next.budgetTotal = 0;
    next.budgetLeft = 0;
  } else {
    next.budgetTotal = fen(budget);
    next.budgetLeft = fen(budget);
  }
  next.tasks.D02 = "已完成";
  pushDecision(next, "首次营销", "未选渠道", `${CHANNELS[channel].name}${channel === "M01" ? "" : `，预算 ${fen(budget).toFixed(2)}`}`);
  runCP02(next);
  return { ok: true, message: "营销已确认，今天的需求已生成。", state: next };
}

export type Draft =
  | { op: "OP01" | "OP02"; qty: Qty }
  | { op: "OP03"; channel: ChannelId; budget: number; focus: SkuId[] }
  | { op: "OP04"; budget: number; resume: boolean }
  | { op: "OP05" }
  | { op: "OP06"; focus: SkuId[] }
  | { op: "OP07"; cap: number }
  | { op: "OP08" };

export function previewDraft(state: SimState, draft: Draft) {
  const lines: string[] = [];
  if (state.settled) return { ok: false, message: "本轮已结算。", lines };
  if (draft.op === "OP01" || draft.op === "OP02") {
    const first = state.purchases.length === 0;
    if (draft.op === "OP01" && !first) return { ok: false, message: "已经有首购，请用追加采购。", lines };
    if (draft.op === "OP02" && first) return { ok: false, message: "还没有首购，不能追加。", lines };
    const preview = previewPurchase(state, draft.qty);
    lines.push(`${preview.kind} ${Number.isFinite(preview.total) ? preview.total : "—"} 支`);
    lines.push(`商品单价 ${preview.unitCost || "—"} 元，支出 ${preview.ok ? preview.spendCny.toFixed(2) : "—"} 元`);
    lines.push(`含到仓多出的 1 元本轮不入账。预计第 ${preview.arriveDay} 天到货。`);
    return { ok: preview.ok, message: preview.errors[0] ?? "草案可以执行", lines };
  }
  if (draft.op === "OP03") {
    const preview = previewMarketing(state, draft.channel, draft.budget, draft.focus);
    lines.push(CHANNELS[draft.channel].name);
    lines.push(preview.note);
    return { ok: preview.ok, message: preview.errors[0] ?? "草案可以执行", lines };
  }
  if (draft.op === "OP04") {
    if (state.channel !== "M02" && state.channel !== "M03") return { ok: false, message: "只有付费渠道可以调整预算。", lines };
    const spent = fen(state.budgetTotal - state.budgetLeft);
    if (!Number.isFinite(draft.budget) || draft.budget < P.budgetMin || draft.budget > P.budgetMax) {
      return { ok: false, message: `预算要在 ${P.budgetMin} 到 ${P.budgetMax} 元之间`, lines };
    }
    if (draft.budget + 0.001 < spent) return { ok: false, message: "新预算不能低于已经花掉的金额。", lines };
    if (fen(draft.budget) === state.budgetTotal && !(draft.resume && state.paused)) {
      return { ok: false, message: "预算没有变化。", lines };
    }
    lines.push(`预算改为 ${fen(draft.budget).toFixed(2)} 元，已花 ${spent.toFixed(2)} 元`);
    lines.push(draft.resume && state.paused ? "同时恢复推广" : "不改变暂停状态");
    lines.push(state.cp02Day === state.day ? "今天的投入已经发生，从明天起用新预算。" : "将用于今天尚未执行的投入。");
    return { ok: true, message: "草案可以执行", lines };
  }
  if (draft.op === "OP05") {
    if (state.channel !== "M02" && state.channel !== "M03") return { ok: false, message: "当前没有可暂停的付费推广。", lines };
    if (state.paused) return { ok: false, message: "推广已经暂停。", lines };
    lines.push("暂停后续付费投入");
    lines.push(state.cp02Day === state.day ? "今天已发生的费用和需求不撤销。" : "今天将不再投入。");
    return { ok: true, message: "草案可以执行", lines };
  }
  if (draft.op === "OP06") {
    if (!state.channel) return { ok: false, message: "请先选定营销渠道。", lines };
    if (draft.focus.length === 0) return { ok: false, message: "至少保留一个色号。", lines };
    lines.push(`以后付费需求给 ${draft.focus.join("、")}`);
    lines.push("自然需求仍然每色每天 4 单。");
    lines.push(state.cp02Day === state.day ? "今天已生成的需求不变。" : "会用于今天的付费需求。");
    return { ok: true, message: "草案可以执行", lines };
  }
  if (draft.op === "OP07") {
    if (!Number.isInteger(draft.cap) || draft.cap < 0 || draft.cap > P.orderCap) {
      return { ok: false, message: `接单上限要是 0 到 ${P.orderCap} 的整数`, lines };
    }
    lines.push(`每日新接单上限改为 ${draft.cap}`);
    lines.push("发货能力仍是每天 30 单。已接订单继续履约。");
    return { ok: true, message: "草案可以执行", lines };
  }
  lines.push("不修改采购、营销、库存、资金或时间。");
  return { ok: true, message: "草案可以执行", lines };
}

export function confirmDraft(state: SimState, draft: Draft): Result {
  const preview = previewDraft(state, draft);
  if (!preview.ok) return { ok: false, message: preview.message, state };
  if (draft.op === "OP01" || draft.op === "OP02") return confirmPurchase(state, draft.qty);
  if (draft.op === "OP03") return confirmMarketing(state, draft.channel, draft.budget, draft.focus);
  const next = clone(state);
  if (draft.op === "OP04") {
    const spent = fen(next.budgetTotal - next.budgetLeft);
    next.budgetTotal = fen(draft.budget);
    next.budgetLeft = fen(draft.budget - spent);
    if (draft.resume) next.paused = false;
    pushDecision(next, "调整预算", `剩余 ${state.budgetLeft.toFixed(2)}`, `预算 ${next.budgetTotal.toFixed(2)}${next.paused ? "，仍暂停" : ""}`);
    note(next, "系统", "通知", preview.lines.join(""));
    return { ok: true, message: "预算已更新。", state: next };
  }
  if (draft.op === "OP05") {
    next.paused = true;
    pushDecision(next, "暂停推广", "付费推广进行中", "后续投入暂停");
    note(next, "系统", "通知", preview.lines.join(""));
    return { ok: true, message: "已暂停后续推广。", state: next };
  }
  if (draft.op === "OP06") {
    next.focus = [...draft.focus];
    pushDecision(next, "调整推广色号", state.focus.join("、"), next.focus.join("、"));
    note(next, "系统", "通知", preview.lines.join(""));
    return { ok: true, message: "推广色号已更新。", state: next };
  }
  if (draft.op === "OP07") {
    const before = String(next.orderCap);
    next.orderCap = draft.cap;
    pushDecision(next, "调整接单上限", before, String(draft.cap));
    note(next, "系统", "通知", `每日新接单上限改为 ${draft.cap}。`);
    return { ok: true, message: "接单上限已更新。", state: next };
  }
  pushDecision(next, "保持现状", "未改数字", "确认不调整");
  return { ok: true, message: "已记录保持现状。数字没有变化。", state: next };
}

export function confirmObserve(state: SimState, id: "OBS01" | "OBS02" | "REV01"): Result {
  if (state.tasks[id] !== "待处理") return { ok: false, message: "这项观察现在不能确认。", state };
  const next = clone(state);
  next.tasks[id] = "已完成";
  pushDecision(next, TASK_DEFS[id].title, "待确认", "已确认");
  return { ok: true, message: `${TASK_DEFS[id].title}已确认。`, state: next };
}

function runCP01(state: SimState) {
  let arrived = 0;
  for (const purchase of state.purchases) {
    if (purchase.status === "已到货" || purchase.arriveDay > state.day) continue;
    purchase.status = "已到货";
    for (const sku of SKU_IDS) {
      const qty = purchase.qty[sku];
      if (qty <= 0) continue;
      const before = state.onHand[sku];
      const nextQty = before + qty;
      state.avgCost[sku] = fen((before * state.avgCost[sku] + qty * purchase.unitCost) / nextQty);
      state.onHand[sku] = nextQty;
      state.inbound[sku] -= qty;
      arrived += qty;
    }
    if (state.tasks.SYS01 === "待处理") state.tasks.SYS01 = "已完成";
  }
  let delivered = 0;
  for (const order of state.orders) {
    if (order.status !== "已发货" || (order.deliverDay ?? 99) > state.day) continue;
    order.status = "已交付";
    const platform = fen(order.grossCny * P.platformRate);
    const commission = order.source === "paid" && state.channel === "M02" ? fen(order.grossCny * CHANNELS.M02.commission) : 0;
    const receivable = fen(order.grossCny - platform - commission);
    order.receivableCny = receivable;
    state.revenueCny = fen(state.revenueCny + order.grossCny);
    state.platformFeeCny = fen(state.platformFeeCny + platform);
    state.commissionCny = fen(state.commissionCny + commission);
    state.cogsCny = fen(state.cogsCny + (order.cogsCny ?? 0));
    state.receivableCny = fen(state.receivableCny + receivable);
    delivered += 1;
  }
  if (delivered > 0 && state.tasks.OBS02 === "未开始") state.tasks.OBS02 = "待处理";
  let collected = 0;
  for (const order of state.orders) {
    if (order.status !== "已交付" || (order.payoutDay ?? 99) > state.day) continue;
    order.status = "已回款";
    const cash = order.receivableCny ?? 0;
    state.cashCny = fen(state.cashCny + cash);
    state.collectedCny = fen(state.collectedCny + cash);
    state.receivableCny = fen(state.receivableCny - cash);
    collected += 1;
  }
  if (arrived > 0) note(state, "仓储", "通知", `${arrived} 支到货，计入可售库存。`);
  if (delivered > 0) note(state, "平台", "商业", `${delivered} 单完成交付，确认收入并挂待结算。`);
  if (collected > 0) note(state, "平台", "商业", `${collected} 单回款已进入现金。`);
}

function runCP02(state: SimState) {
  if (state.cp02Day === state.day) return;
  state.cp02Day = state.day;
  for (const sku of SKU_IDS) {
    state.demand[demandKey(sku, "natural")] = P.naturalPerSku;
    state.demand[demandKey(sku, "paid")] = 0;
  }
  if (state.channel !== "M02" && state.channel !== "M03") {
    note(state, "市场", "通知", "今日只有自然需求，每色 4 单。");
    return;
  }
  if (state.paused) {
    note(state, "市场", "通知", "推广暂停，今日只有自然需求。");
    return;
  }
  if (state.budgetLeft <= 0) {
    note(state, "市场", "通知", "付费预算已用完，今日只有自然需求。");
    return;
  }
  const rate = CHANNELS[state.channel].rate;
  const planned = Math.min(P.dailyAdCap, state.budgetLeft);
  const units = Math.floor(planned / rate);
  const cost = fen(units * rate);
  if (units < 1 || cost > availableCash(state) + 0.001) {
    note(state, "市场", "风险", "可用资金不够支付今日推广，已跳过投入。自然需求仍在。");
    return;
  }
  state.cashCny = fen(state.cashCny - cost);
  state.budgetLeft = fen(state.budgetLeft - cost);
  state.marketingSpendCny = fen(state.marketingSpendCny + cost);
  const shares = allocate(units, state.focus, state.day);
  for (const sku of SKU_IDS) state.demand[demandKey(sku, "paid")] = shares[sku];
  note(state, "市场", "商业", `今日投入 ${cost.toFixed(2)} 元，付费需求 ${units}，自然需求每色 4 单。`);
}

function allocate(total: number, skus: SkuId[], day: number): Qty {
  const qty = emptyQty();
  if (total <= 0 || skus.length === 0) return qty;
  const base = Math.floor(total / skus.length);
  let remainder = total - base * skus.length;
  const start = (day - 1) % skus.length;
  for (const sku of skus) qty[sku] = base;
  for (let i = 0; i < remainder; i += 1) qty[skus[(start + i) % skus.length]] += 1;
  return qty;
}

function runCP03(state: SimState) {
  const groups: { sku: SkuId; source: DemandSource }[] = [];
  for (const source of ["natural", "paid"] as const) {
    for (const sku of SKU_IDS) groups.push({ sku, source });
  }
  const ordered = groups.map((_, index) => groups[(state.day - 1 + index) % groups.length]);
  let accepted = 0;
  let guard = 0;
  while (accepted < state.orderCap && guard < 20_000) {
    let moved = false;
    for (const group of ordered) {
      if (accepted >= state.orderCap) break;
      const key = demandKey(group.sku, group.source);
      if ((state.demand[key] ?? 0) <= 0) continue;
      if (sellable(state, group.sku) <= 0) continue;
      if (availableCash(state) + 0.001 < P.fulfillCny) continue;
      state.demand[key] -= 1;
      state.reserved[group.sku] += 1;
      state.fulfillReserveCny = fen(state.fulfillReserveCny + P.fulfillCny);
      state.orders.push({
        id: nextId(state, "so"),
        n: state.seq,
        day: state.day,
        sku: group.sku,
        source: group.source,
        grossCny: UNIT_GROSS,
        status: "待发货",
      });
      accepted += 1;
      moved = true;
    }
    if (!moved) break;
    guard += 1;
  }
  const unmet = Object.values(state.demand).reduce((sum, value) => sum + value, 0);
  state.demand = {};
  let shipped = 0;
  const queue = state.orders.filter((order) => order.status === "待发货").sort((a, b) => a.n - b.n);
  for (const order of queue) {
    if (shipped >= P.shipPerDay) break;
    state.cashCny = fen(state.cashCny - P.fulfillCny);
    state.fulfillReserveCny = fen(state.fulfillReserveCny - P.fulfillCny);
    state.fulfillmentCny = fen(state.fulfillmentCny + P.fulfillCny);
    state.onHand[order.sku] -= 1;
    state.reserved[order.sku] -= 1;
    order.cogsCny = state.avgCost[order.sku];
    order.status = "已发货";
    order.shipDay = state.day;
    order.deliverDay = state.day + P.deliverDays;
    order.payoutDay = state.day + P.deliverDays + P.payoutDays;
    shipped += 1;
  }
  if (accepted > 0 && state.tasks.OBS01 === "未开始") state.tasks.OBS01 = "待处理";
  note(state, "履约", "通知", `今日承接 ${accepted} 单，发货 ${shipped} 单。未承接 ${unmet} 不结转到明天。`);
}

function settle(state: SimState, early: boolean) {
  state.settled = true;
  state.early = early;
  state.tasks.SYS02 = "已完成";
  state.tasks.REV01 = "待处理";
  if (early) {
    for (const id of ["D01", "D02", "SYS01"] as const) {
      if (state.tasks[id] !== "已完成") state.tasks[id] = "已跳过";
    }
  }
  note(state, "系统", "通知", early ? "已提前结束。库存、在途、未完成订单和待结算款都保留。" : "第 30 天业务已完成，账本冻结。");
}

export function advanceBlocker(state: SimState) {
  if (state.settled) return "本轮已结算。";
  if (state.tasks.D01 !== "已完成") return "请先完成首次采购。时间停在今天。";
  if (state.tasks.D02 !== "已完成") return "请先完成首次营销。时间停在今天。";
  return null;
}

export function advance(state: SimState): Result {
  const blocker = advanceBlocker(state);
  if (blocker) return { ok: false, message: blocker, state };
  const next = clone(state);
  runCP03(next);
  if (next.day >= P.horizonDays) {
    settle(next, false);
    return { ok: true, message: "第 30 天已结算。", state: next };
  }
  next.day += 1;
  runCP01(next);
  runCP02(next);
  return { ok: true, message: `进入第 ${next.day} 天。`, state: next };
}

export function endEarly(state: SimState): Result {
  if (state.settled) return { ok: false, message: "本轮已经结束。", state };
  const next = clone(state);
  next.demand = {};
  settle(next, true);
  pushDecision(next, "提前结束", `第 ${state.day} 天`, "冻结账本，不清算库存");
  return { ok: true, message: "已提前结束。", state: next };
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
    cashCny: availableCash(state),
    salesThb: salesThb(state),
    recognizedCny: recognizedCny(state),
    profitCny: profitCny(state),
    fulfillRate: fulfillRate(state),
    inventoryUnits: SKU_IDS.reduce((sum, sku) => sum + state.onHand[sku], 0),
    pendingSettlementCny: pendingSettlementCny(state),
    scheme: channelName(state.channel),
    event: "本轮未触发",
  };
}
