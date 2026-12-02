"use client";

import { Badge } from "@/components/ui/badge";
import { SourceMark } from "@/components/source-mark";
import { cny, pct, thb } from "@/lib/format";
import {
  cogsCny,
  inventoryAssetCny,
  logisticsCny,
  pendingQty,
  pendingSettlementCny,
  phaseKey,
  platformFeeCny,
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
  { label: "汇率", value: `1 泰铢 = ${TEST_PARAMS.fxCnyPerThb} 元` },
  { label: "平台费", value: `${TEST_PARAMS.platformRate * 100}% ，从确认收入中扣除` },
  { label: "物流", value: `${cny(TEST_PARAMS.logisticsCnyPerUnit)} / 件，履约时从可用资金扣除` },
  { label: "回款", value: `第 20 天把当时确认收入的 ${TEST_PARAMS.payoutRate * 100}% 转入现金` },
  { label: "使用限制", value: "正式费率、税务和回款周期待核实" },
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
  const risks = [
    state.cashCny < 8_000 ? "可用资金偏低" : null,
    pending > stock ? "待履约高于可售库存" : null,
    state.major === "待处理" ? "重大事件尚未处理" : null,
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
        <Kpi label="可用资金" value={cny(state.cashCny)} />
        <Kpi label="销售额" value={thb(salesThb(state))} />
        <Kpi label="确认收入" value={cny(recognizedCny(state))} />
        <Kpi label="利润" value={cny(profitCny(state))} />
        <Kpi label="可售库存" value={`${stock} 件`} />
        <Kpi label="待履约" value={`${pending} 件`} />
      </div>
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
            成本 {cny(TEST_PARAMS.costCny)} · 参考售价 {thb(TEST_PARAMS.priceThb)}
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
        起订量每色号 {TEST_PARAMS.moq} 件。未到货不计入可售。本测试里，首批采购之后的追加只在重大事件中开放。
      </p>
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
  const scheme = state.scheme ? TEST_PARAMS.schemes[state.scheme] : null;
  return (
    <div className="flex flex-col gap-3">
      <SectionTitle title="营销与销售" />
      <div className="grid grid-cols-2 gap-2">
        <Kpi label="参考售价" value={thb(TEST_PARAMS.priceThb)} />
        <Kpi label="已投入" value={cny(state.marketingSpendCny)} />
      </div>
      <p className="text-sm leading-6 text-muted-foreground">
        {scheme
          ? `${scheme.name}已确认。订单由规则生成，不能手动新建。`
          : "尚未确认方案。未来订单只是方案上的预计，推进时间后才变成实际订单。"}
      </p>
    </div>
  );
}

function Orders({ state }: { state: SimState }) {
  return (
    <div className="flex flex-col gap-3">
      <SectionTitle title="订单" />
      {state.orders.length === 0 ? (
        <p className="text-sm text-muted-foreground">还没有订单。营销确认后，要等继续经营才会生成。</p>
      ) : (
        state.orders.map((order) => (
          <article key={order.id} className="rounded-xl border p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">色号 {order.sku}</span>
              <span className="text-muted-foreground">第 {order.day} 天</span>
            </div>
            <p className="mt-2">数量 {order.qty} · 已交付 {order.shipped} · {thb(order.amountThb)}</p>
            <p className="mt-1 text-muted-foreground">
              支付 {order.pay} · 履约 {order.fulfill} · 售后 {order.afterSale}
            </p>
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
      <p className="mt-2">可售 {sellable(state, sku)} · 在途 {state.inbound[sku]} · 待履约 {pending}</p>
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
          <p className="mt-2 text-muted-foreground">预计第 {purchase.arriveDay} 天 · 费用含在采购支出中</p>
        </article>
      ))}
      <article className="rounded-xl border p-3 text-sm">
        <p>已交付 {state.orders.reduce((sum, order) => sum + order.shipped, 0)} 件</p>
        <p className="mt-1 text-muted-foreground">物流费 {cny(logisticsCny(state))} · 未交付订单不视为完成</p>
      </article>
    </div>
  );
}

function Finance({ state }: { state: SimState }) {
  const rows = [
    ["初始资金", cny(TEST_PARAMS.openingCashCny)],
    ["可用资金", cny(state.cashCny)],
    ["已到账", cny(state.collectedCny)],
    ["待结算", cny(pendingSettlementCny(state))],
    ["销售额", thb(salesThb(state))],
    ["确认收入", cny(recognizedCny(state))],
    ["采购支出", cny(purchaseSpend(state))],
    ["营销费用", cny(state.marketingSpendCny)],
    ["平台费用", cny(platformFeeCny(state))],
    ["物流费用", cny(logisticsCny(state))],
    ["出库成本", cny(cogsCny(state))],
    ["库存资产", cny(inventoryAssetCny(state))],
    ["经营利润", cny(profitCny(state))],
    ["履约率", pct(fulfillRate(state))],
  ];
  return (
    <div className="flex flex-col gap-3">
      <SectionTitle title="财务" extra={<SourceMark title="计算依据" rows={moneySource} />} />
      <p className="text-sm leading-6 text-muted-foreground">
        销售额是订单金额，不等于到账现金。确认收入只统计已交付部分，并已扣除测试平台费。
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
