import type { Metadata } from "next";
import { HomeScreen } from "@/components/home-screen";

export const metadata: Metadata = { title: "渡海 CROSSVEIL" };

export default function Home() {
  return <HomeScreen />;
}
