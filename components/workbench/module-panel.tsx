"use client";

import { Badge } from "@/components/ui/badge";
import { SourceMark } from "@/components/source-mark";
import { cny, pct, thb } from "@/lib/format";
import { MarketingBox, PurchaseBox } from "@/components/workbench/task-form";
import {
  availableCash,
  channelName,
  inventoryAssetCny,
  pendingQty,
  pendingSettlementCny,
  phaseKey,
  fulfillRate,
  profitCny,
  purchaseSpend,
  recognizedCny,
  salesThb,
  sellable,
  type SimState,
} from "@/lib/sim";
import { SKU_IDS, TEST_DATA_LABEL, TEST_PARAMS, type SkuId } from "@/lib/test-params";

export type ModuleId =
  | "overview"
  | "product"
  | "purchase"
  | "marketing"
  | "orders"
  | "inventory"
  | "logistics"
  | "finance"
  | "history";

const moneySource = [
  { label: "性质", value: TEST_DATA_LABEL },
  { label: "汇率", value: `1 泰铢 = ${TEST_PARAMS.fxCnyPerThb} 元，按每一单折成人民币后四舍五入到分` },
  { label: "平台费", value: "售价的 15%，在交付时确认" },
  { label: "履约", value: "每单 3 元，发货时支付。每天最多发 30 单" },
  { label: "回款", value: "交付后 8 天把待结算款转入现金" },
  { label: "本轮不入账", value: "准备费，以及含到仓比商品单价多出的每支 1 元" },
];

export function ModulePanel({ state, module }: { state: SimState; module: ModuleId }) {
  if (module === "product") return <Product />;
  if (module === "purchase") return <Purchase state={state} />;
  if (module === "marketing") return <Marketing state={state} />;
  if (module === "orders") return <Orders state={state} />;
  if (module === "inventory") return <Inventory state={state} />;
  if (module === "logistics") return <Logistics state={state} />;
  if (module === "finance") return <Finance state={state} />;
  if (module === "history") return <History state={state} />;
  return <Overview state={state} />;
}

function Overview({ state }: { state: SimState }) {
  const pending = pendingQty(state);
  const stock = SKU_IDS.reduce((sum, sku) => sum + sellable(state, sku), 0);
  const waiting = Object.values(state.demand).reduce((sum, value) => sum + value, 0);
  const risks = [
    availableCash(state) < 1_000 ? "可用资金偏低" : null,
    pending > 0 && stock === 0 ? "有待发货订单，但没有可售库存" : null,
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
        <Kpi label="可用资金" value={cny(availableCash(state))} />
        <Kpi label="销售额" value={thb(salesThb(state))} />
        <Kpi label="确认收入" value={cny(recognizedCny(state))} />
        <Kpi label="利润" value={cny(profitCny(state))} />
        <Kpi label="可售库存" value={`${stock} 件`} />
        <Kpi label="待发货" value={`${pending} 单`} />
      </div>
      <p className="text-sm text-muted-foreground">今日尚未承接的需求 {waiting}。点下一天才会接单，接不下的部分不留到明天。</p>
      <section className="rounded-xl border p-3">
        <h2 className="font-medium">阶段 {phaseKey(state)}</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          顶部阶段只表示当前引导，不代表其他模块停止。切换左侧或菜单里的业务，不会改变时间或数字。
        </p>
      </section>
      <section className="rounded-xl border p-3">
        <h2 className="font-medium">风险</h2>
        {risks.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">按当前测试规则，没有需要立刻处理的风险。</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {risks.map((risk) => (
              <li key={risk}>{risk}</li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Product() {
  return (
    <div className="flex flex-col gap-3">
      <SectionTitle title="哑光丝绒唇釉" extra={<SourceMark title="商品资料" rows={moneySource} />} />
      {TEST_PARAMS.shades.map((shade) => (
        <article key={shade.id} className="rounded-xl border p-3">
          <div className="flex items-center justify-between">
            <h3 className="font-medium">{shade.name}</h3>
            <Badge variant="secondary">固定</Badge>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            售价 {thb(TEST_PARAMS.priceThb)} · 约 {cny(Math.round(TEST_PARAMS.priceThb * TEST_PARAMS.fxCnyPerThb * 100) / 100)} / 单
          </p>
          <p className="mt-1 text-sm text-muted-foreground">市场资料和合规信息待核实，这里不展示成已证实事实。</p>
        </article>
      ))}
    </div>
  );
}

function Purchase({ state }: { state: SimState }) {
  return (
    <div className="flex flex-col gap-3">
      <SectionTitle title="采购记录" extra={<Badge variant="outline">{TEST_DATA_LABEL}</Badge>} />
      <p className="text-sm leading-6 text-muted-foreground">
        首购整单至少 {TEST_PARAMS.firstMoq} 支，补货至少 {TEST_PARAMS.reorderMoq} 支，单次最多 {TEST_PARAMS.orderMax} 支。某个色号可以是 0。未到货不能卖。
      </p>
      <PurchaseBox first={state.purchases.length === 0} />
      {state.purchases.length === 0 ? (
        <p className="text-sm text-muted-foreground">还没有采购单。</p>
      ) : (
        state.purchases.map((purchase) => (
          <article key={purchase.id} className="rounded-xl border p-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="font-medium">第 {purchase.day} 天</span>
              <Badge variant="secondary">{purchase.status}</Badge>
            </div>
            <p className="mt-2">{SKU_IDS.map((sku) => `${sku} × ${purchase.qty[sku]}`).join(" · ")}</p>
            <p className="mt-1 text-muted-foreground">
              支出 {cny(purchase.spendCny)} · 预计第 {purchase.arriveDay} 天到货
            </p>
          </article>
        ))
      )}
    </div>
  );
}

function Marketing({ state }: { state: SimState }) {
  return (
    <div className="flex flex-col gap-3">
      <SectionTitle title="营销与销售" />
      <div className="grid grid-cols-2 gap-2">
        <Kpi label="参考售价" value={thb(TEST_PARAMS.priceThb)} />
        <Kpi label="已投入" value={cny(state.marketingSpendCny)} />
        <Kpi label="渠道" value={channelName(state.channel)} />
        <Kpi label="剩余预算" value={cny(state.budgetLeft)} />
      </div>
      <p className="text-sm leading-6 text-muted-foreground">
        {state.channel
          ? `${channelName(state.channel)}${state.paused ? "，推广已暂停" : ""}。自然需求每天仍在。订单由引擎生成，不能手填。`
          : "还没选渠道。选完之后，今天的需求才会生成。"}
      </p>
      <MarketingBox />
    </div>
  );
}

function orderGroups(state: SimState) {
  const groups = new Map<string, { key: string; day: number; sku: string; source: string; status: string; count: number }>();
  for (const order of state.orders) {
    const key = `${order.day}-${order.sku}-${order.source}-${order.status}`;
    const current = groups.get(key);
    if (current) current.count += 1;
    else groups.set(key, { key, day: order.day, sku: order.sku, source: order.source, status: order.status, count: 1 });
  }
  return [...groups.values()].slice(-12);
}

function Orders({ state }: { state: SimState }) {
  return (
    <div className="flex flex-col gap-3">
      <SectionTitle title="订单" />
      {state.orders.length === 0 ? (
        <p className="text-sm text-muted-foreground">还没有订单。选完营销后，点下一天才会承接。</p>
      ) : (
        orderGroups(state).map((group) => (
          <article key={group.key} className="rounded-xl border p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">色号 {group.sku} · {group.count} 单</span>
              <span className="text-muted-foreground">第 {group.day} 天</span>
            </div>
            <p className="mt-2">{group.source === "paid" ? "付费" : "自然"} · {group.status}</p>
          </article>
        ))
      )}
    </div>
  );
}

function Inventory({ state }: { state: SimState }) {
  return (
    <div className="flex flex-col gap-3">
      <SectionTitle title="库存" />
      {SKU_IDS.map((sku) => (
        <StockRow key={sku} sku={sku} state={state} />
      ))}
      <p className="text-sm text-muted-foreground">在途和异常都不计入可售。本轮测试没有单独的异常库存。</p>
    </div>
  );
}

function StockRow({ sku, state }: { sku: SkuId; state: SimState }) {
  const pending = pendingQty(state, sku);
  return (
    <article className="rounded-xl border p-3 text-sm">
      <h3 className="font-medium">色号 {sku}</h3>
      <p className="mt-2">可售 {sellable(state, sku)} · 仓内 {state.onHand[sku]} · 预留 {state.reserved[sku]} · 在途 {state.inbound[sku]} · 待发货 {pending}</p>
    </article>
  );
}

function Logistics({ state }: { state: SimState }) {
  return (
    <div className="flex flex-col gap-3">
      <SectionTitle title="物流与交付" />
      <p className="text-sm leading-6 text-muted-foreground">
        直邮或海外仓尚未核实，这里只用一条采购到货和订单交付的测试链路，不建两套物流系统。
      </p>
      {state.purchases.map((purchase) => (
        <article key={purchase.id} className="rounded-xl border p-3 text-sm">
          <div className="flex items-center justify-between">
            <span>采购批次</span>
            <Badge variant="secondary">{purchase.status === "在途" ? "运输中" : "已到货"}</Badge>
          </div>
          <p className="mt-2 text-muted-foreground">预计第 {purchase.arriveDay} 天 · 按商品单价入账，不含到仓加价</p>
        </article>
      ))}
      <article className="rounded-xl border p-3 text-sm">
        <p>已发货 {state.orders.filter((order) => order.status !== "待发货").length} 单</p>
        <p className="mt-1 text-muted-foreground">履约费 {cny(state.fulfillmentCny)} · 发货后 3 天交付，再过 8 天回款</p>
      </article>
    </div>
  );
}

function Finance({ state }: { state: SimState }) {
  const rows = [
    ["初始资金", cny(TEST_PARAMS.openingFundsCny)],
    ["准备费（未入账）", cny(TEST_PARAMS.prepFeeCny)],
    ["保证金（不可用）", cny(TEST_PARAMS.depositCny)],
    ["现金", cny(state.cashCny)],
    ["履约预留", cny(state.fulfillReserveCny)],
    ["可用资金", cny(availableCash(state))],
    ["已到账", cny(state.collectedCny)],
    ["待结算", cny(pendingSettlementCny(state))],
    ["销售额", thb(salesThb(state))],
    ["确认收入", cny(recognizedCny(state))],
    ["采购支出", cny(purchaseSpend(state))],
    ["营销费用", cny(state.marketingSpendCny)],
    ["达人佣金", cny(state.commissionCny)],
    ["平台费用", cny(state.platformFeeCny)],
    ["履约费用", cny(state.fulfillmentCny)],
    ["出库成本", cny(state.cogsCny)],
    ["库存资产", cny(inventoryAssetCny(state))],
    ["经营利润", cny(profitCny(state))],
    ["履约率", pct(fulfillRate(state))],
  ];
  return (
    <div className="flex flex-col gap-3">
      <SectionTitle title="财务" extra={<SourceMark title="计算依据" rows={moneySource} />} />
      <p className="text-sm leading-6 text-muted-foreground">
        销售额是已承接订单的泰铢金额。确认收入在交付时入账，并已扣除平台费。准备费和含到仓多出的 1 元没有进利润。
      </p>
      <dl className="overflow-hidden rounded-xl border">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between border-b px-3 py-2.5 text-sm last:border-0">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function History({ state }: { state: SimState }) {
  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2">
        <h2 className="font-medium">消息</h2>
        {state.messages.map((message) => (
          <article key={message.id} className="rounded-xl border p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{message.from}</span>
              <Badge variant="outline">{message.kind}</Badge>
            </div>
            <p className="mt-2 leading-6">{message.text}</p>
            <p className="mt-1 text-xs text-muted-foreground">第 {message.day} 天 · {message.status}</p>
          </article>
        ))}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-medium">决策历史</h2>
        {state.decisions.length === 0 ? <p className="text-sm text-muted-foreground">还没有记录。</p> : null}
        {state.decisions.map((item) => (
          <article key={item.id} className="rounded-xl border p-3 text-sm">
            <p className="font-medium">{item.title}</p>
            <p className="mt-1 text-muted-foreground">第 {item.day} 天 · {item.before} → {item.after}</p>
          </article>
        ))}
      </section>
    </div>
  );
}

function SectionTitle({ title, extra }: { title: string; extra?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h2 className="font-medium">{title}</h2>
      {extra}
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted/60 px-3 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-medium tabular-nums">{value}</p>
    </div>
  );
}
