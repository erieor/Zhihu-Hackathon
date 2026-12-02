"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSim } from "@/components/sim-provider";
import { cny, pct, thb } from "@/lib/format";
import { baselineState, report, type Report } from "@/lib/sim";
import { TEST_DATA_LABEL } from "@/lib/test-params";

export function ReviewScreen() {
  const router = useRouter();
  const { ready, state, reset } = useSim();
  const base = useMemo(() => report(baselineState()), []);

  if (!ready) return <p className="p-6 text-sm text-muted-foreground">加载中</p>;
  if (!state) {
    return (
      <Empty
        title="还没有经营记录"
        action={<Link href="/prepare" className={cn(buttonVariants({ className: "h-11" }))}>去案例准备</Link>}
      />
    );
  }

  const user = report(state);
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col lg:max-w-3xl">
      <header className="flex items-center justify-between px-4 py-4 lg:px-8">
        <Link href={state.settled ? "/play" : "/play"} className="text-sm text-muted-foreground">
          返回工作台
        </Link>
        <Badge variant="outline">{TEST_DATA_LABEL}</Badge>
      </header>
      <main className="flex flex-col gap-4 px-4 pb-28 lg:px-8">
        <div>
          <p className="text-sm text-muted-foreground">中国 → 泰国</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">
            {state.settled ? "本轮经营已结束" : "尚未结算"}
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {state.settled
              ? "状态已冻结。未完成订单和未回款仍保留在下面的数字里。"
              : "走到第 30 天并完成当前任务后，这里才会冻结本轮结果。"}
          </p>
        </div>
        <section className="grid grid-cols-2 gap-2">
          <Metric label="最终资金" value={cny(user.cashCny)} />
          <Metric label="销售额" value={thb(user.salesThb)} />
          <Metric label="确认收入" value={cny(user.recognizedCny)} />
          <Metric label="利润" value={cny(user.profitCny)} />
          <Metric label="履约率" value={pct(user.fulfillRate)} />
          <Metric label="库存" value={`${user.inventoryUnits} 件`} />
          <Metric label="未结算" value={cny(user.pendingSettlementCny)} />
          <Metric label="事件选择" value={user.event} />
        </section>
        <Card>
          <CardHeader>
            <CardTitle>基准路线与你的路线</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p className="text-sm leading-6 text-muted-foreground">
              基准路线用同一初始条件和同一套测试规则演算：每色号采购 200 / 160 / 120，方案 A，重大事件选择控制销售。它不是某位作者的历史路线。
            </p>
            <div className="grid grid-cols-[4.5rem_1fr_1fr] gap-2 text-xs text-muted-foreground">
              <span />
              <span>你的路线</span>
              <span>基准</span>
            </div>
            <Compare label="可用资金" user={cny(user.cashCny)} base={cny(base.cashCny)} />
            <Compare label="确认收入" user={cny(user.recognizedCny)} base={cny(base.recognizedCny)} />
            <Compare label="利润" user={cny(user.profitCny)} base={cny(base.profitCny)} />
            <Compare label="履约率" user={pct(user.fulfillRate)} base={pct(base.fulfillRate)} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>决策时间线</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {state.decisions.length === 0 ? (
              <p className="text-sm text-muted-foreground">还没有已确认的决策。</p>
            ) : (
              state.decisions.map((item) => (
                <article key={item.id} className="border-b pb-3 last:border-0 last:pb-0">
                  <p className="text-xs text-muted-foreground">第 {item.day} 天 · 只读</p>
                  <p className="mt-1 font-medium">{item.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{item.before} → {item.after}</p>
                </article>
              ))
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>说明</CardTitle>
          </CardHeader>
          <CardContent className="text-sm leading-6">
            <Badge variant="outline" className="mb-3">预设说明，不是模型生成</Badge>
            <p>{explain(user, base)}</p>
          </CardContent>
        </Card>
      </main>
      <div className="fixed inset-x-0 bottom-0 border-t bg-background/95 p-3 backdrop-blur">
        <div className="mx-auto grid max-w-lg grid-cols-2 gap-2 lg:max-w-3xl">
          <Button
            variant="outline"
            className="h-11"
            onClick={() => {
              reset();
              router.push("/play");
            }}
          >
            重新体验
          </Button>
          <Link href="/" className={cn(buttonVariants({ variant: "secondary", className: "h-11" }))}>
            返回首页
          </Link>
        </div>
      </div>
    </div>
  );
}

function explain(user: Report, base: Report) {
  const profit = user.profitCny - base.profitCny;
  const cash = user.cashCny - base.cashCny;
  const profitText = profit === 0 ? "经营利润与基准相同" : `经营利润比基准${profit > 0 ? "高" : "低"} ${cny(Math.abs(profit))}`;
  const cashText = cash === 0 ? "期末资金与基准相同" : `期末可用资金比基准${cash > 0 ? "高" : "低"} ${cny(Math.abs(cash))}`;
  return `${profitText}，${cashText}。差异来自采购数量、营销方案和重大事件的选择。费率与履约模式仍是测试占位。`;
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted/60 px-3 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-medium tabular-nums">{value}</p>
    </div>
  );
}

function Compare({ label, user, base }: { label: string; user: string; base: string }) {
  return (
    <div className="grid grid-cols-[4.5rem_1fr_1fr] gap-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{user}</span>
      <span className="tabular-nums text-muted-foreground">{base}</span>
    </div>
  );
}

function Empty({ title, action }: { title: string; action: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 px-4">
      <h1 className="text-xl font-semibold">{title}</h1>
      {action}
    </div>
  );
}
