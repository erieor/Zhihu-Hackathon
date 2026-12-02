import type { Metadata } from "next";
import { Workbench } from "@/components/workbench/workbench";

export const metadata: Metadata = { title: "经营工作台 · 渡海" };

export default function PlayPage() {
  return <Workbench />;
}
