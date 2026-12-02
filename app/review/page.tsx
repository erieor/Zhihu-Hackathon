import type { Metadata } from "next";
import { ReviewScreen } from "@/components/review-screen";

export const metadata: Metadata = { title: "结果复盘 · 渡海" };

export default function ReviewPage() {
  return <ReviewScreen />;
}
