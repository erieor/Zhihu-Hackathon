"use client";

import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSim } from "@/components/sim-provider";

const steps = [
  { title: "理解商业", text: "先看清商品、资金和这一轮要守住的目标。" },
  { title: "模拟经营", text: "采购、投放、履约都先预览，确认后才改数字。" },
  { title: "决策复盘", text: "结算后看这一轮的资金、履约和决策记录。" },
];

export function HomeScreen() {
  const { ready, state } = useSim();
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col bg-background lg:max-w-5xl">
      <header className="flex items-center justify-between px-4 py-4 lg:px-8">
        <div className="flex items-baseline gap-2">
          <span className="text-sm font-semibold tracking-tight">渡海</span>
          <span className="font-mono text-xs tracking-[0.14em] text-muted-foreground">CROSSVEIL</span>
        </div>
        <Badge variant="outline">DEMO</Badge>
      </header>
      <main className="flex flex-1 flex-col gap-8 px-4 pb-28 lg:px-8 lg:pb-16">
        <section className="flex flex-col gap-4 lg:max-w-2xl lg:pt-8">
          <p className="text-sm text-muted-foreground">从中国到泰国 · TikTok Shop · 唇釉</p>
          <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight lg:text-5xl lg:leading-[1.1]">
            不止阅读商业经验，更要亲自经历商业决策。
          </h1>
          <p className="text-sm leading-6 text-muted-foreground lg:text-base">
            你是一名中国跨境电商创业者，通过 TikTok Shop 销售中国唇釉。合理安排采购、营销和履约。
          </p>
        </section>
        <Card>
          <CardHeader>
            <CardTitle>你的第一次美妆出海创业</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <div className="flex items-center gap-2 text-muted-foreground">
              <span>中国采购</span>
              <ArrowRightIcon className="size-3.5" />
              <span>泰国销售</span>
            </div>
            <p>单一案例。哑光丝绒唇釉，3 个固定色号。不设搜索，也不切换其他案例。</p>
          </CardContent>
        </Card>
        <ol className="grid gap-3 lg:grid-cols-3">
          {steps.map((step, index) => (
            <li key={step.title} className="rounded-xl bg-muted/60 p-4">
              <p className="font-mono text-xs text-muted-foreground">0{index + 1}</p>
              <p className="mt-2 font-medium">{step.title}</p>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{step.text}</p>
            </li>
          ))}
        </ol>
      </main>
      <div className="fixed inset-x-0 bottom-0 border-t bg-background/95 p-3 backdrop-blur lg:static lg:border-0 lg:bg-transparent lg:px-8 lg:pb-10">
        <div className="mx-auto flex max-w-lg flex-col gap-2 lg:max-w-none lg:flex-row">
          <Link href="/prepare" className={cn(buttonVariants({ className: "h-11 lg:w-52" }))}>
            {ready && state && !state.settled ? "查看案例准备" : "开始案例体验"}
          </Link>
          {ready && state && !state.settled ? (
            <Link href="/play" className={cn(buttonVariants({ variant: "outline", className: "h-11 lg:w-40" }))}>
              回到当前轮次
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}
