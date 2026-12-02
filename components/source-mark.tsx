"use client";

import { useState } from "react";
import { InfoIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { TEST_DATA_LABEL } from "@/lib/test-params";

export function SourceMark({
  title,
  rows,
}: {
  title: string;
  rows: { label: string; value: string }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label={`查看${title}的数据来源`}
        onClick={() => setOpen(true)}
      >
        <InfoIcon className="size-3.5" />
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-2xl">
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription>查看来源不会改变经营状态，也不会推进时间。</SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-3 px-4 pb-6">
            <Badge variant="outline">{TEST_DATA_LABEL}</Badge>
            <dl className="divide-y rounded-xl border">
              {rows.map((row) => (
                <div key={row.label} className="grid grid-cols-[6.5rem_1fr] gap-3 px-3 py-2.5">
                  <dt className="text-muted-foreground">{row.label}</dt>
                  <dd>{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
