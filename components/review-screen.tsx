"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSim } from "@/components/sim-provider";
import { cny, pct, thb } from "@/lib/format";
import { confirmObserve, report } from "@/lib/sim";
import { TEST_DATA_LABEL } from "@/lib/test-params";

export function ReviewScreen() {
  const router = useRouter();
  const { ready, state, reset, apply } = useSim();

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
              : "走到第 30 天并完成当天业务，或提前结束后，这里的数字才会冻结。"}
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
          <Metric label="渠道" value={user.scheme} />
        </section>
        {state.tasks.REV01 === "待处理" ? (
          <Button className="h-11" onClick={() => apply((current) => confirmObserve(current, "REV01"))}>
            完成复盘
          </Button>
        ) : null}
        <Card>
          <CardHeader>
            <CardTitle>基准路线</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm leading-6 text-muted-foreground">
              基准回放这轮先不做。限单数量和两个事件都还没定，拿现在的结果去对那张验收表会对不上。
            </p>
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
            <Badge variant="outline" className="mb-3">TEST-V1</Badge>
            <p>利润不含准备费，库存成本不含到仓加价。一单按一支算。未交付的订单还留在履约率里。</p>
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

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted/60 px-3 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-medium tabular-nums">{value}</p>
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
