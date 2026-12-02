"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { createInitial, type Result, type SimState } from "@/lib/sim";

const STORAGE_KEY = "crossveil-round-v2";

type Apply = (fn: (state: SimState) => Result) => Result;

type SimContextValue = {
  ready: boolean;
  state: SimState | null;
  notice: string | null;
  start: () => void;
  reset: () => void;
  apply: Apply;
};

const SimContext = createContext<SimContextValue | null>(null);

export function SimProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<SimState | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as SimState;
        if (saved.settled) sessionStorage.removeItem(STORAGE_KEY);
        else setState(saved);
      }
    } catch {
      sessionStorage.removeItem(STORAGE_KEY);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (state) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    else sessionStorage.removeItem(STORAGE_KEY);
  }, [ready, state]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const value = useMemo<SimContextValue>(() => {
    return {
      ready,
      state,
      notice,
      start: () =>
    setState((current) => (current && !current.settled ? current : createInitial())),
      reset: () => {
        setNotice("已恢复相同的测试初始条件。");
        setState(createInitial());
      },
      apply: (fn) => {
        if (!state) {
          const missed = { ok: false, message: "尚未开始本轮经营。", state: createInitial() };
          setNotice(missed.message);
          return missed;
        }
        const result = fn(state);
        setNotice(result.message);
        if (result.ok) setState(result.state);
        return result;
      },
    };
  }, [notice, ready, state]);

  return (
    <SimContext.Provider value={value}>
      {children}
      {notice ? (
        <div className="pointer-events-none fixed inset-x-3 top-3 z-[80] mx-auto max-w-md lg:top-4">
          <div role="status" className="rounded-lg border bg-background px-3 py-2 text-sm shadow-lg">
            {notice}
          </div>
        </div>
      ) : null}
    </SimContext.Provider>
  );
}

export function useSim() {
  const value = useContext(SimContext);
  if (!value) throw new Error("useSim 必须在 SimProvider 内使用");
  return value;
}
