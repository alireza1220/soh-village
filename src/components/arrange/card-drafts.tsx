"use client";
import { createContext, useContext, useLayoutEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";

// Each editor reports its own pending work, including photo sets inside a card.
// Keep the setter stable so editing one form never unregisters another.
const empty = { pending: 0, saving: 0 };
const Count = createContext<Dispatch<SetStateAction<typeof empty>> | null>(null);
const Pending = createContext(empty);

export function CardDrafts({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(empty);
  // Each photo set or card contributes once to its parent while any editor is pending.
  useCardDraft(count.pending > 0, count.saving > 0);
  return <Count.Provider value={setCount}><Pending.Provider value={count}>{children}</Pending.Provider></Count.Provider>;
}

export function useCardDraft(dirty: boolean, saving = false) {
  const update = useContext(Count);
  const pending = dirty || saving;
  useLayoutEffect(() => {
    if (!pending || !update) return;
    const change = (delta: number) => update(n => ({
      pending: n.pending + delta,
      saving: n.saving + (saving ? delta : 0),
    }));
    change(1);
    return () => change(-1);
  }, [pending, saving, update]);
}

export const usePendingDrafts = (excludeOwn = false) => useContext(Pending).pending > (excludeOwn ? 1 : 0);
export const useSaving = () => useContext(Pending).saving > 0;
