import { createContext, useContext, useState, type ReactNode } from "react";

export type Plan = "hosted" | "self-host" | "undecided";

const PlanContext = createContext<[Plan, (p: Plan) => void] | null>(null);

/** Shared so the pricing cards can preselect the plan in the waitlist forms. */
export function PlanProvider({ children }: { children: ReactNode }) {
  const state = useState<Plan>("hosted");
  return <PlanContext.Provider value={state}>{children}</PlanContext.Provider>;
}

export function usePlan() {
  const ctx = useContext(PlanContext);
  if (!ctx) throw new Error("usePlan outside PlanProvider");
  return ctx;
}
