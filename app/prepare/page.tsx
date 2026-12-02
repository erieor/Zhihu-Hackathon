import type { Metadata } from "next";
import { PrepareScreen } from "@/components/prepare-screen";

export const metadata: Metadata = { title: "案例准备 · 渡海" };

export default function PreparePage() {
  return <PrepareScreen />;
}
