"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ClipboardListIcon,
  HistoryIcon,
  LayoutDashboardIcon,
  MegaphoneIcon,
  MenuIcon,
  PackageIcon,
  ShoppingCartIcon,
  TruckIcon,
  WalletIcon,
  WarehouseIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "cn";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useSim } from "@/components/sim-provider";
import { ModulePanel, type ModuleId } from "@/components/workbench/module-panel";
import { EventEditor, TaskForm } from "@/components/workbench/task-form";
import { advance, advanceBlocker, currentTask, PHASES, phaseKey } from "@/lib/sim";
import { TEST_DATA_LABEL, TEST_PARAMS } from "@/lib/test-params";

const modules: { id: ModuleId; label: string; icon: typeof PackageIcon }[] = [
  { id: "overview", label: "总览", icon: LayoutDashboardIcon },
  { id: "product", label: "商品", icon: PackageIcon },
  { id: "purchase", label: "采购", icon: ShoppingCartIcon },
  { id: "marketing", label: "营销销售", icon: MegaphoneIcon },
  { id: "orders", label: "订单", icon: ClipboardListIcon },
  { id: "inventory", label: "库存", icon: WarehouseIcon },
  { id: "logistics", label: "物流", icon: TruckIcon },
  { id: "finance", label: "财务", icon: WalletIcon },
  { id: "history", label: "事件历史", icon: HistoryIcon },
];

export function Workbench() {
  const { ready, state, apply, reset, start } = useSim();
  const [module, setModule] = useState<ModuleId>("overview");
  const [navOpen, setNavOpen] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const [eventOpen, setEventOpen] = useState(false);

  useEffect(() => {
    if (state?.major === "待处理") setEventOpen(true);
  }, [state?.major, state?.day]);

  useEffect(() => {
    if (state && !currentTask(state)) setTaskOpen(false);
  }, [state]);

  if (!ready) return <p className="p-6 text-sm text-muted-foreground">加载中</p>;
  if (!state) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 px-4">
        <h1 className="text-xl font-semibold">还没有开始本轮</h1>
        <p className="text-sm text-muted-foreground">从第 1 天开始。确认选品之后才会进入采购。</p>
        <Button className="h-11" onClick={() => start()}>
          开始经营
        </Button>
      </div>
    );
  }

  const task = currentTask(state);
  const blocker = advanceBlocker(state);
  const phase = phaseKey(state);

  function openTask() {
    if (task?.id === "event") setEventOpen(true);
    else setTaskOpen(true);
  }

  return (
    <div className="min-h-dvh bg-muted/30 lg:grid lg:h-dvh lg:grid-cols-[13.75rem_minmax(0,1fr)_22rem] lg:overflow-hidden lg:bg-background">
      <aside className="hidden border-r lg:flex lg:flex-col">
        <Brand />
        <Nav module={module} onChange={setModule} />
      </aside>
      <div className="flex min-w-0 flex-col lg:overflow-hidden">
        <header className="sticky top-0 z-20 flex items-center gap-2 border-b bg-background/95 px-3 py-2 backdrop-blur lg:static">
          <Button variant="outline" size="icon" className="lg:hidden" onClick={() => setNavOpen(true)} aria-label="打开业务菜单">
            <MenuIcon />
          </Button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{TEST_PARAMS.caseName}</p>
            <p className="text-xs text-muted-foreground">第 {state.day} / {TEST_PARAMS.horizonDays} 天</p>
          </div>
          <Badge variant="outline">{state.settled ? "已冻结" : phase}</Badge>
        </header>
        <div className="flex gap-2 overflow-x-auto px-3 py-2">
          {PHASES.map((item) => (
            <span
              key={item}
              className={`shrink-0 rounded-full px-2.5 py-1 text-xs ${item === phase ? "bg-foreground text-background" : "bg-background text-muted-foreground ring-1 ring-foreground/10"}`}
            >
              {item}
            </span>
          ))}
        </div>
        <p className="px-3 pb-2 text-xs text-muted-foreground">{TEST_DATA_LABEL} · 切换模块不会推进时间</p>
        <main className="flex-1 px-3 pb-28 lg:overflow-y-auto lg:pb-6">
          {state.settled ? (
            <div className="mb-4 rounded-xl border bg-background p-4">
              <p className="font-medium">这一轮已经结束</p>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                第 {state.day} 天的结果已冻结。要再玩一局，从第 1 天重新开始。
              </p>
              <Button className="mt-3 h-11" onClick={() => reset()}>
                重新体验
              </Button>
            </div>
          ) : null}
          <ModulePanel state={state} module={module} />
        </main>
      </div>
      <aside className="hidden border-l lg:flex lg:flex-col lg:overflow-y-auto">
        <div className="flex flex-col gap-4 p-4">
          <TaskForm state={state} onOpenEvent={() => setEventOpen(true)} />
          <Button className="h-11" disabled={Boolean(blocker)} onClick={() => apply(advance)}>
            继续经营
          </Button>
          {blocker ? <p className="text-xs leading-5 text-muted-foreground">{blocker}</p> : null}
          {state.settled ? (
            <div className="grid grid-cols-2 gap-2">
              <Button className="h-11" onClick={() => reset()}>
                重新体验
              </Button>
              <Link href="/review" className={cn(buttonVariants({ variant: "outline", className: "h-11" }))}>
                查看复盘
              </Link>
            </div>
          ) : null}
          <MessagePeek stateMessages={state.messages.slice(0, 3)} />
        </div>
      </aside>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 p-3 backdrop-blur lg:hidden" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
        {state.settled ? (
          <div className="grid grid-cols-2 gap-2">
            <Button className="h-11" onClick={() => reset()}>
              重新体验
            </Button>
            <Link href="/review" className={cn(buttonVariants({ variant: "outline", className: "h-11" }))}>
              查看复盘
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-11" onClick={openTask} disabled={!task}>
              进入任务
            </Button>
            <Button className="h-11" disabled={Boolean(blocker)} onClick={() => apply(advance)}>
              继续经营
            </Button>
          </div>
        )}
      </div>
      <Sheet open={navOpen} onOpenChange={setNavOpen}>
        <SheetContent side="left" className="w-[82vw] max-w-xs">
          <SheetHeader>
            <SheetTitle>业务</SheetTitle>
            <SheetDescription>只切换查看的内容。</SheetDescription>
          </SheetHeader>
          <Nav
            module={module}
            onChange={(id) => {
              setModule(id);
              setNavOpen(false);
            }}
          />
        </SheetContent>
      </Sheet>
      <Sheet open={taskOpen} onOpenChange={setTaskOpen}>
        <SheetContent side="bottom" className="max-h-[88dvh] overflow-y-auto rounded-t-2xl">
          <SheetHeader>
            <SheetTitle>任务</SheetTitle>
            <SheetDescription>确认前只预览。失败不会改动现有数字。</SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-6">
            <TaskForm state={state} onOpenEvent={() => { setTaskOpen(false); setEventOpen(true); }} />
          </div>
        </SheetContent>
      </Sheet>
      <Dialog open={eventOpen && state.major === "待处理"} onOpenChange={setEventOpen}>
        <DialogContent className="max-h-[min(100dvh-2rem,44rem)] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>重大经营事件</DialogTitle>
            <DialogDescription>模拟时间已暂停。关掉窗口不算处理完成。</DialogDescription>
          </DialogHeader>
          <p className="font-medium">达人推广后需求增长</p>
          <EventEditor state={state} onClose={() => setEventOpen(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Brand() {
  return (
    <div className="flex items-baseline gap-2 px-4 py-4">
      <span className="text-sm font-semibold">渡海</span>
      <span className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground">CROSSVEIL</span>
    </div>
  );
}

function Nav({ module, onChange }: { module: ModuleId; onChange: (id: ModuleId) => void }) {
  return (
    <nav className="flex flex-col gap-1 px-2 pb-4">
      {modules.map((item) => {
        const Icon = item.icon;
        const active = module === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className={`flex h-11 items-center gap-2 rounded-lg px-3 text-left text-sm ${active ? "bg-muted font-medium" : "text-muted-foreground"}`}
          >
            <Icon className="size-4" />
            {item.label}
          </button>
        );
      })}
    </nav>
  );
}

function MessagePeek({ stateMessages }: { stateMessages: { id: string; from: string; text: string }[] }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">最新消息</p>
      {stateMessages.map((message) => (
        <p key={message.id} className="text-sm leading-5">
          <span className="text-muted-foreground">{message.from} · </span>
          {message.text}
        </p>
      ))}
    </div>
  );
}
