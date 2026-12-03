"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSim } from "@/components/sim-provider";
import { cny } from "@/lib/format";
import {
  availableCash,
  confirmDraft,
  confirmMarketing,
  confirmObserve,
  confirmPurchase,
  currentTask,
  previewDraft,
  previewMarketing,
  previewPurchase,
  taskRows,
  type Draft,
  type SimState,
} from "@/lib/sim";
import { CHANNELS, SKU_IDS, type ChannelId, type SkuId } from "@/lib/test-params";

function readQty(text: Record<SkuId, string>): Record<SkuId, number> {
  const next = { "01": 0, "02": 0, "03": 0 } as Record<SkuId, number>;
  for (const sku of SKU_IDS) {
    const parsed = Number(text[sku]);
    next[sku] = text[sku].trim() === "" || !Number.isInteger(parsed) ? Number.NaN : parsed;
  }
  return next;
}

export function TaskForm({ state }: { state: SimState }) {
  const task = currentTask(state);
  return (
    <div className="flex flex-col gap-4">
      {task ? (
        <div>
          <p className="text-xs text-muted-foreground">当前可处理</p>
          <h2 className="mt-1 font-medium">{task.title}</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{task.brief}</p>
        </div>
      ) : (
        <p className="text-sm leading-6 text-muted-foreground">
          {state.settled ? "本轮已冻结。复盘在结果页完成。" : "今天没有必须停下的任务。点下一天会承接并发货。"}
        </p>
      )}
      {!state.settled && state.tasks.D01 === "待处理" ? <PurchaseBox first /> : null}
      {!state.settled && state.tasks.D01 === "已完成" ? <PurchaseBox /> : null}
      {!state.settled && state.tasks.D02 === "待处理" ? <MarketingBox /> : null}
      {state.tasks.OBS01 === "待处理" ? <ObserveButton id="OBS01" label="确认已看过销售表现" /> : null}
      {state.tasks.OBS02 === "待处理" ? <ObserveButton id="OBS02" label="确认已看过履约和资金" /> : null}
      {!state.settled ? <DraftBox state={state} /> : null}
      <div>
        <p className="text-xs text-muted-foreground">全部任务</p>
        <ul className="mt-2 flex flex-col gap-1">
          {taskRows(state).map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-2 text-sm">
              <span className={item.status === "待处理" ? "font-medium" : "text-muted-foreground"}>{item.title}</span>
              <span className="text-xs text-muted-foreground">{item.status}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function PurchaseBox({ first = false }: { first?: boolean }) {
  const { state, apply } = useSim();
  const [qtyText, setQtyText] = useState<Record<SkuId, string>>({ "01": "200", "02": "200", "03": "200" });
  const qty = useMemo(() => readQty(qtyText), [qtyText]);
  if (!state || state.settled) return null;
  if (first && state.tasks.D01 !== "待处理") return null;
  if (!first && state.tasks.D01 !== "已完成") return null;
  const preview = previewPurchase(state, qty);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        apply((current) => confirmPurchase(current, qty));
      }}
    >
      <p className="text-sm font-medium">{first ? "首次采购" : "追加采购"}</p>
      {SKU_IDS.map((sku) => (
        <div key={sku} className="flex flex-col gap-1.5">
          <Label htmlFor={`${first ? "first" : "more"}-${sku}`}>色号 {sku}</Label>
          <Input
            id={`${first ? "first" : "more"}-${sku}`}
            inputMode="numeric"
            className="h-11"
            value={qtyText[sku]}
            onChange={(event) => setQtyText((current) => ({ ...current, [sku]: event.target.value }))}
          />
        </div>
      ))}
      <Preview
        lines={[
          `${preview.kind} ${Number.isFinite(preview.total) ? preview.total : "—"} 支`,
          `商品单价 ${preview.unitCost || "—"} 元，支出 ${preview.ok ? cny(preview.spendCny) : "—"}`,
          `第 ${preview.arriveDay} 天到货。含到仓多出的 1 元不入账。`,
          preview.arriveDay > 30 ? "到货日晚于第 30 天，这批货在本轮内到不了。" : "",
        ].filter(Boolean)}
        error={preview.errors[0]}
      />
      <Button type="submit" className="h-11" disabled={!preview.ok}>
        确认采购
      </Button>
    </form>
  );
}

export function MarketingBox() {
  const { state, apply } = useSim();
  const [channel, setChannel] = useState<ChannelId>("M01");
  const [budget, setBudget] = useState("300");
  const [focus, setFocus] = useState<SkuId[]>([...SKU_IDS]);
  if (!state || state.settled || state.tasks.D02 !== "待处理") return null;
  const amount = Number(budget);
  const preview = previewMarketing(state, channel, amount, focus);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium">首次营销</p>
      {(Object.keys(CHANNELS) as ChannelId[]).map((id) => (
        <button
          key={id}
          type="button"
          onClick={() => setChannel(id)}
          className={`rounded-xl border p-3 text-left ${channel === id ? "border-foreground" : "border-border"}`}
        >
          <span className="font-medium">{CHANNELS[id].name}</span>
          <span className="mt-1 block text-sm text-muted-foreground">
            {id === "M01" ? "不另花钱" : `每 ${CHANNELS[id].rate.toFixed(2)} 元产生 1 个付费需求`}
          </span>
        </button>
      ))}
      {channel !== "M01" ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="budget">总预算（元）</Label>
          <Input id="budget" inputMode="decimal" className="h-11" value={budget} onChange={(event) => setBudget(event.target.value)} />
        </div>
      ) : null}
      <FocusPicker focus={focus} onChange={setFocus} />
      <Preview lines={[preview.note]} error={preview.errors[0]} />
      <Button className="h-11" disabled={!preview.ok} onClick={() => apply((current) => confirmMarketing(current, channel, amount, focus))}>
        确认营销
      </Button>
    </div>
  );
}

function ObserveButton({ id, label }: { id: "OBS01" | "OBS02"; label: string }) {
  const { apply } = useSim();
  return (
    <Button variant="outline" className="h-11" onClick={() => apply((current) => confirmObserve(current, id))}>
      {label}
    </Button>
  );
}

const OPS = [
  ["OP01", "首次采购"],
  ["OP02", "追加采购"],
  ["OP03", "首次营销"],
  ["OP04", "调整预算"],
  ["OP05", "暂停推广"],
  ["OP06", "调整推广色号"],
  ["OP07", "调整接单上限"],
  ["OP08", "保持现状"],
] as const;

function DraftBox({ state }: { state: SimState }) {
  const { apply } = useSim();
  const [op, setOp] = useState<(typeof OPS)[number][0]>("OP08");
  const [qtyText, setQtyText] = useState<Record<SkuId, string>>({ "01": "200", "02": "200", "03": "200" });
  const [channel, setChannel] = useState<ChannelId>("M02");
  const [budget, setBudget] = useState("300");
  const [resume, setResume] = useState(true);
  const [focus, setFocus] = useState<SkuId[]>([...SKU_IDS]);
  const [cap, setCap] = useState(String(state.orderCap));
  const [previewing, setPreviewing] = useState(false);
  useEffect(() => {
    setPreviewing(false);
  }, [state.seq]);
  const qty = useMemo(() => readQty(qtyText), [qtyText]);

  function build(): Draft {
    if (op === "OP01" || op === "OP02") return { op, qty };
    if (op === "OP03") return { op, channel, budget: Number(budget), focus };
    if (op === "OP04") return { op, budget: Number(budget), resume };
    if (op === "OP06") return { op, focus };
    if (op === "OP07") return { op, cap: Number(cap) };
    return { op: op === "OP05" ? "OP05" : "OP08" };
  }

  const draft = build();
  const preview = previewing ? previewDraft(state, draft) : null;

  return (
    <div className="flex flex-col gap-3 rounded-xl border p-3">
      <div>
        <p className="text-sm font-medium">经营草案</p>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">未接入模型。选一个操作，生成草案后要再确认才会改数字。</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {OPS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setOp(id);
              setPreviewing(false);
            }}
            className={`rounded-lg border px-2 py-2 text-left text-sm ${op === id ? "border-foreground" : "border-border"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {op === "OP01" || op === "OP02" ? (
        <div className="flex flex-col gap-2">
          {SKU_IDS.map((sku) => (
            <Input
              key={sku}
              aria-label={`草案色号 ${sku}`}
              inputMode="numeric"
              className="h-11"
              value={qtyText[sku]}
              onChange={(event) => {
                setQtyText((current) => ({ ...current, [sku]: event.target.value }));
                setPreviewing(false);
              }}
            />
          ))}
        </div>
      ) : null}
      {op === "OP03" ? (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(CHANNELS) as ChannelId[]).map((id) => (
              <Button key={id} type="button" variant={channel === id ? "default" : "outline"} className="h-11" onClick={() => { setChannel(id); setPreviewing(false); }}>
                {CHANNELS[id].name}
              </Button>
            ))}
          </div>
          {channel !== "M01" ? (
            <Input inputMode="decimal" className="h-11" aria-label="草案预算" value={budget} onChange={(event) => { setBudget(event.target.value); setPreviewing(false); }} />
          ) : null}
          <FocusPicker focus={focus} onChange={(next) => { setFocus(next); setPreviewing(false); }} />
        </div>
      ) : null}
      {op === "OP04" ? (
        <div className="flex flex-col gap-2">
          <Input inputMode="decimal" className="h-11" aria-label="新预算" value={budget} onChange={(event) => { setBudget(event.target.value); setPreviewing(false); }} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={resume} onChange={(event) => { setResume(event.target.checked); setPreviewing(false); }} />
            若已暂停，同时恢复推广
          </label>
        </div>
      ) : null}
      {op === "OP06" ? <FocusPicker focus={focus} onChange={(next) => { setFocus(next); setPreviewing(false); }} /> : null}
      {op === "OP07" ? (
        <Input inputMode="numeric" className="h-11" aria-label="接单上限" value={cap} onChange={(event) => { setCap(event.target.value); setPreviewing(false); }} />
      ) : null}
      <p className="text-xs text-muted-foreground">当前可用 {cny(availableCash(state))} · 接单上限 {state.orderCap}</p>
      {preview ? <Preview lines={preview.lines} error={preview.ok ? undefined : preview.message} /> : null}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" className="h-11" onClick={() => setPreviewing(true)}>
          生成草案
        </Button>
        <Button
          type="button"
          className="h-11"
          disabled={!preview?.ok}
          onClick={() => {
            const result = apply((current) => confirmDraft(current, draft));
            if (result.ok) setPreviewing(false);
          }}
        >
          确认执行
        </Button>
      </div>
    </div>
  );
}

function FocusPicker({ focus, onChange }: { focus: SkuId[]; onChange: (next: SkuId[]) => void }) {
  return (
    <div className="flex gap-2">
      {SKU_IDS.map((sku) => {
        const on = focus.includes(sku);
        return (
          <button
            key={sku}
            type="button"
            onClick={() => onChange(on ? focus.filter((item) => item !== sku) : [...focus, sku])}
            className={`h-11 flex-1 rounded-lg border text-sm ${on ? "border-foreground" : "border-border text-muted-foreground"}`}
          >
            色号 {sku}
          </button>
        );
      })}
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
