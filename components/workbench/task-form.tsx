"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSim } from "@/components/sim-provider";
import { cny } from "@/lib/format";
import {
  confirmEvent,
  confirmFulfill,
  confirmMarketing,
  confirmPurchase,
  confirmSelect,
  currentTask,
  previewFulfill,
  previewPurchase,
  type SimState,
} from "@/lib/sim";
import { SKU_IDS, TEST_PARAMS, type SchemeId, type SkuId } from "@/lib/test-params";

export function TaskForm({
  state,
  onOpenEvent,
}: {
  state: SimState;
  onOpenEvent: () => void;
}) {
  const { apply } = useSim();
  const task = currentTask(state);
  const [qtyText, setQtyText] = useState<Record<SkuId, string>>({ "01": "100", "02": "100", "03": "100" });
  const [scheme, setScheme] = useState<SchemeId>("A");

  const qty = useMemo(() => {
    const next = { "01": 0, "02": 0, "03": 0 } as Record<SkuId, number>;
    for (const sku of SKU_IDS) {
      const parsed = Number(qtyText[sku]);
      next[sku] = qtyText[sku].trim() === "" || Number.isNaN(parsed) ? Number.NaN : parsed;
    }
    return next;
  }, [qtyText]);
  const purchase = previewPurchase(qty, state.day);
  const fulfill = previewFulfill(state);

  if (!task) {
    return (
      <div className="flex flex-col gap-2 text-sm">
        <p className="font-medium">当前没有待办</p>
        <p className="leading-6 text-muted-foreground">
          {state.settled ? "本轮已冻结，可以去复盘。" : "可以继续经营，推进到下一个测试节点。"}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="text-xs text-muted-foreground">当前任务</p>
        <h2 className="mt-1 font-medium">{task.title}</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{task.brief}</p>
      </div>
      {task.id === "select" ? (
        <Button className="h-11" onClick={() => apply(confirmSelect)}>
          确认选品
        </Button>
      ) : null}
      {task.id === "procure" ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            apply((current) => confirmPurchase(current, qty));
          }}
        >
          {SKU_IDS.map((sku) => (
            <div key={sku} className="flex flex-col gap-1.5">
              <Label htmlFor={`qty-${sku}`}>色号 {sku}</Label>
              <Input
                id={`qty-${sku}`}
                inputMode="numeric"
                className="h-11"
                value={qtyText[sku]}
                onChange={(event) => setQtyText((current) => ({ ...current, [sku]: event.target.value }))}
              />
            </div>
          ))}
          <Preview
            lines={[
              `采购 ${Number.isFinite(purchase.total) ? purchase.total : "—"} 件`,
              `预计支出 ${Number.isFinite(purchase.spendCny) ? cny(purchase.spendCny) : "—"}`,
              `预计第 ${purchase.arriveDay} 天到货`,
            ]}
            error={purchase.errors[0]}
          />
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => setQtyText({ "01": "100", "02": "100", "03": "100" })}
            >
              返回修改
            </Button>
            <Button type="submit" className="h-11">
              确认采购
            </Button>
          </div>
        </form>
      ) : null}
      {task.id === "market" ? (
        <div className="flex flex-col gap-3">
          {(Object.keys(TEST_PARAMS.schemes) as SchemeId[]).map((id) => {
            const item = TEST_PARAMS.schemes[id];
            const active = scheme === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setScheme(id)}
                className={`rounded-xl border p-3 text-left ${active ? "border-foreground" : "border-border"}`}
              >
                <span className="font-medium">{item.name}</span>
                <span className="mt-1 block text-sm text-muted-foreground">
                  {item.note} · 预算 {cny(item.budgetCny)} · 预计 {item.units} 件订单
                </span>
              </button>
            );
          })}
          <Preview lines={["确认后只记账。订单在下一次继续经营时生成，当前预览不是实际订单。"]} />
          <Button className="h-11" onClick={() => apply((current) => confirmMarketing(current, scheme))}>
            确认投入
          </Button>
        </div>
      ) : null}
      {task.id === "event" ? (
        <Button className="h-11" onClick={onOpenEvent}>
          处理重大事件
        </Button>
      ) : null}
      {task.id === "fulfill" ? (
        <div className="flex flex-col gap-3">
          <Preview
            lines={fulfill.lines.map((line) => `色号 ${line.sku} 交付 ${line.qty} 件`)}
            error={fulfill.ok ? undefined : fulfill.message}
          />
          <Button className="h-11" onClick={() => apply(confirmFulfill)} disabled={!fulfill.ok}>
            确认履约
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function Preview({ lines, error }: { lines: string[]; error?: string }) {
  return (
    <div className="rounded-lg bg-muted/70 p-3 text-sm leading-6">
      <p className="text-xs text-muted-foreground">影响预览 · 尚未执行</p>
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {error ? <p className="text-destructive">{error}</p> : null}
    </div>
  );
}

export function EventEditor({
  state,
  onClose,
}: {
  state: SimState;
  onClose: () => void;
}) {
  const { apply } = useSim();
  const [choice, setChoice] = useState<"reorder" | "hold" | "custom" | null>(null);
  const [custom, setCustom] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  function confirm() {
    if (!choice) {
      setLocalError("先选择一个方案。");
      return;
    }
    const result = apply((current) => confirmEvent(current, choice, custom));
    if (!result.ok) setLocalError(result.message);
    else onClose();
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 text-sm">
        <Stat label="可用资金" value={cny(state.cashCny)} />
        <Stat label="可售库存" value={`${Object.values(state.onHand).reduce((sum, value) => sum + value, 0)} 件`} />
      </div>
      {(
        [
          ["reorder", "追加采购", "承接新增订单，并按测试数量补货。"],
          ["hold", "控制销售", "不承接新增需求，也不追加采购。"],
          ["custom", "自定义方案", "只能写成「追加采购」或「控制销售」。"],
        ] as const
      ).map(([id, title, text]) => (
        <button
          key={id}
          type="button"
          onClick={() => {
            setChoice(id);
            setLocalError(null);
          }}
          className={`rounded-xl border p-3 text-left ${choice === id ? "border-foreground" : "border-border"}`}
        >
          <span className="font-medium">{title}</span>
          <span className="mt-1 block text-sm text-muted-foreground">{text}</span>
        </button>
      ))}
      {choice === "custom" ? (
        <Textarea
          value={custom}
          className="min-h-24 text-base"
          placeholder="例如：追加采购 60"
          onChange={(event) => setCustom(event.target.value)}
        />
      ) : null}
      {localError ? <p className="text-sm text-destructive">{localError}</p> : null}
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={() => {
            setChoice(null);
            setCustom("");
            setLocalError(null);
          }}
        >
          返回修改
        </Button>
        <Button type="button" className="h-11" onClick={confirm}>
          确认执行
        </Button>
      </div>
      <Button type="button" variant="ghost" className="h-11" onClick={onClose}>
        暂时关闭，查看经营数据
      </Button>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-muted/70 px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-medium tabular-nums">{value}</p>
    </div>
  );
}
