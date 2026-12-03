/**
 * TEST-V1 研发参数。不是正式商业报价。
 * 含到仓比商品单价多出的 1 元、准备费是否进入经营利润，这两项等《经营计算说明》，本轮不入账。
 * 现金从可用资金 10,000 起算。一单等于一支。
 */
export const TEST_DATA_LABEL = "TEST-V1 测试数据";

export const SKU_IDS = ["01", "02", "03"] as const;
export type SkuId = (typeof SKU_IDS)[number];

export const CHANNELS = {
  M01: { id: "M01" as const, name: "自然流量", rate: 0, commission: 0 },
  M02: { id: "M02" as const, name: "达人联盟", rate: 2.5, commission: 0.1 },
  M03: { id: "M03" as const, name: "付费广告", rate: 3.5, commission: 0 },
};

export type ChannelId = keyof typeof CHANNELS;

export const TEST_PARAMS = {
  nature: TEST_DATA_LABEL,
  caseName: "丝绒唇釉 · 泰国试销",
  horizonDays: 30,
  openingFundsCny: 12_000,
  prepFeeCny: 1_500,
  depositCny: 500,
  openingCashCny: 10_000,
  fxCnyPerThb: 0.1957,
  priceThb: 79,
  firstMoq: 300,
  reorderMoq: 100,
  orderMax: 1_200,
  leadDays: 5,
  fulfillCny: 3,
  shipPerDay: 30,
  deliverDays: 3,
  payoutDays: 8,
  platformRate: 0.15,
  naturalPerSku: 4,
  dailyAdCap: 50,
  budgetMin: 100,
  budgetMax: 1_200,
  orderCap: 30,
  shades: [
    { id: "01" as const, name: "色号 01" },
    { id: "02" as const, name: "色号 02" },
    { id: "03" as const, name: "色号 03" },
  ],
};

export function emptyQty(): Record<SkuId, number> {
  return { "01": 0, "02": 0, "03": 0 };
}

/** 本轮只使用商品单价。含到仓单价仅供对照，不参与扣款和成本。 */
export function tierUnitCost(total: number): number | null {
  if (total >= 900 && total <= 1_200) return 4.5;
  if (total >= 600 && total <= 899) return 5;
  if (total >= 100 && total <= 599) return 5.5;
  return null;
}
