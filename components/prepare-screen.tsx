"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SourceMark } from "@/components/source-mark";
import { useSim } from "@/components/sim-provider";
import { cny, thb } from "@/lib/format";
import { TEST_DATA_LABEL, TEST_PARAMS } from "@/lib/test-params";

const sourceRows = [
  { label: "名称", value: "TEST-V1" },
  { label: "性质", value: TEST_DATA_LABEL },
  { label: "发布机构", value: "研发测试，不是正式报价" },
  { label: "原始链接", value: "无" },
  { label: "适用主体", value: "本演示的单一模拟案例" },
  { label: "取值依据", value: "八项技术方案里已经写明的测试参数" },
  { label: "使用限制", value: "不能当作真实经营参数。准备费和含到仓加价本轮不入账" },
];

export function PrepareScreen() {
  const router = useRouter();
  const { ready, state, start } = useSim();
  const inProgress = ready && state !== null && !state.settled;

  function begin() {
    start();
    router.push("/play");
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col lg:max-w-3xl">
      <header className="flex items-center justify-between px-4 py-4 lg:px-8">
        <Link href="/" className="text-sm text-muted-foreground">
          返回首页
        </Link>
        <Badge variant="outline">{TEST_DATA_LABEL}</Badge>
      </header>
      <main className="flex flex-col gap-4 px-4 pb-32 lg:px-8">
        <div>
          <p className="text-sm text-muted-foreground">中国采购与创业 → 泰国销售与交付</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">案例准备</h1>
        </div>
        <Card>
          <CardHeader>
            <CardTitle>固定商品</CardTitle>
          </CardHeader>
          <CardContent className="text-sm leading-6">
            哑光丝绒唇釉，色号 01 / 02 / 03。不能新增、删除或替换。
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>初始条件</CardTitle>
            <SourceMark title="初始条件" rows={sourceRows} />
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <Item label="初始资金" value={cny(TEST_PARAMS.openingFundsCny)} />
              <Item label="可用资金" value={cny(TEST_PARAMS.openingCashCny)} />
              <Item label="参考售价" value={thb(TEST_PARAMS.priceThb)} />
              <Item label="汇率" value={`1 泰铢 = ${TEST_PARAMS.fxCnyPerThb} 元`} />
              <Item label="首购" value={`整单至少 ${TEST_PARAMS.firstMoq} 支`} />
              <Item label="到货" value={`下单后 ${TEST_PARAMS.leadDays} 天`} />
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>这一轮要守住的事</CardTitle>
          </CardHeader>
          <CardContent className="text-sm leading-6 text-muted-foreground">
            合规、盈利、现金健康、履约。合规条件尚未核实，本轮只把它当作目标，不设可执行的合规动作。
          </CardContent>
        </Card>
        <p className="text-xs leading-5 text-muted-foreground">
          预设案例会直接加载，不会显示成实时解析。正式参数未核实前，这些数字只用于测试。
        </p>
      </main>
      <div className="fixed inset-x-0 bottom-0 border-t bg-background/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-lg flex-col gap-2 lg:max-w-3xl">
          <Button className="h-11" onClick={begin} disabled={!ready}>
            {inProgress ? "回到当前轮次" : "开始经营"}
          </Button>
          {inProgress ? (
            <p className="text-center text-xs text-muted-foreground">已有一轮进行中。再次进入不会重新初始化。</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-muted/60 px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium tabular-nums">{value}</dd>
    </div>
  );
}
