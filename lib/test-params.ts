/**
 * 临时测试参数。正式报价、汇率、费率、履约模式未核实前，只供交互联调。
 * 替换本文件即可换数，不要把这些数字写成正式商业规则。
 */
export const TEST_DATA_LABEL = "临时测试数据";

export const SKU_IDS = ["01", "02", "03"] as const;
export type SkuId = (typeof SKU_IDS)[number];

export const TEST_PARAMS = {
  nature: TEST_DATA_LABEL,
  caseName: "丝绒唇釉 · 泰国试销",
  horizonDays: 30,
  /** 继续经营跳到的测试节点，不是逐日仿真。 */
  nodes: [1, 8, 12, 20, 30],
  openingCashCny: 80_000,
  /** 1 泰铢折合人民币。待核实。 */
  fxCnyPerThb: 0.2,
  costCny: 18,
  priceThb: 259,
  /** 单个色号的起订量。填 0 表示该色号不采购。 */
  moq: 100,
  leadDays: 7,
  platformRate: 0.06,
  logisticsCnyPerUnit: 8,
  /** 到达回款节点时，已确认收入转入现金的比例。其余保持待结算。 */
  payoutRate: 0.7,
  schemes: {
    A: {
      id: "A" as const,
      name: "方案 A",
      note: "测试档：预算较低，订单较少",
      budgetCny: 8_000,
      units: 240,
    },
    B: {
      id: "B" as const,
      name: "方案 B",
      note: "测试档：预算较高，订单较多",
      budgetCny: 16_000,
      units: 420,
    },
  },
  /** 重大事件若选择承接需求，额外订单件数（按色号权重拆分）。 */
  spikeUnits: 180,
  /** 追加采购时每个色号的测试数量。 */
  reorderEach: 80,
  shades: [
    { id: "01" as const, name: "色号 01", weight: 0.4 },
    { id: "02" as const, name: "色号 02", weight: 0.35 },
    { id: "03" as const, name: "色号 03", weight: 0.25 },
  ],
};

export type SchemeId = keyof typeof TEST_PARAMS.schemes;

export function emptyQty(): Record<SkuId, number> {
  return { "01": 0, "02": 0, "03": 0 };
}
