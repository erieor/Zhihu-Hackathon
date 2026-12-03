import { confirmMarketing, confirmPurchase, createInitial, advance, previewPurchase, availableCash, profitCny, recognizedCny } from "../lib/sim";

function assert(cond: boolean, message: string) {
  if (!cond) throw new Error(message);
}

const initial = createInitial();
assert(!previewPurchase(initial, { "01": 200, "02": 0, "03": 0 }).ok, "200 支首购应拒绝");
assert(previewPurchase(initial, { "01": 300, "02": 0, "03": 0 }).ok, "单色 300 应通过");
assert(previewPurchase(initial, { "01": 200, "02": 200, "03": 200 }).ok, "600 支首购应通过");

let state = confirmPurchase(initial, { "01": 200, "02": 200, "03": 200 }).state;
assert(state.cashCny === 7000, `首购后现金应为 7000，实际 ${state.cashCny}`);
assert(!confirmMarketing(state, "M02", 50, ["01"]).ok, "预算 50 应拒绝");
assert(!confirmPurchase(state, { "01": 50, "02": 0, "03": 0 }).ok, "补货 50 应拒绝");

state = confirmMarketing(state, "M01", 0, ["01", "02", "03"]).state;
assert(!confirmMarketing(state, "M03", 300, ["01", "02", "03"]).ok, "不能改渠道");

let steps = 0;
while (!state.settled && steps < 40) {
  const next = advance(state);
  assert(next.ok, next.message);
  state = next.state;
  steps += 1;
  assert(availableCash(state) >= -0.001, "可用资金不能为负");
  for (const sku of ["01", "02", "03"] as const) {
    assert(state.onHand[sku] >= 0, "库存不能为负");
    assert(state.reserved[sku] >= 0 && state.reserved[sku] <= state.onHand[sku], "预留超出库存");
  }
}

assert(state.settled && state.day === 30 && steps === 30, `应在第 30 天结束，实际第 ${state.day} 天，走了 ${steps} 步`);
assert(!advance(state).ok, "结算后不能再推进");
assert(state.orders.length === 300, `自然路线应承接 300 单，实际 ${state.orders.length}`);

const ships = new Map<number, number>();
for (const order of state.orders) {
  if (order.shipDay) ships.set(order.shipDay, (ships.get(order.shipDay) ?? 0) + 1);
}
for (const [day, count] of ships) assert(count <= 30, `第 ${day} 天发货 ${count} 超过 30`);

const delivered = state.orders.filter((order) => order.status === "已交付" || order.status === "已回款").length;
assert(delivered === 264, `交付应为 264，实际 ${delivered}`);
assert(Math.abs(recognizedCny(state) - 3468.96) < 0.001, `确认收入 ${recognizedCny(state)}`);
assert(Math.abs(profitCny(state) - 1248.96) < 0.001, `利润 ${profitCny(state)}`);
assert(Math.abs(state.cashCny - 8307.52) < 0.001, `现金 ${state.cashCny}`);
assert(Math.abs(state.receivableCny - 1261.44) < 0.001, `待结算 ${state.receivableCny}`);

console.log("smoke ok", { orders: state.orders.length, profit: profitCny(state), cash: state.cashCny });
