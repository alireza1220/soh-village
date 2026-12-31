"use client";
import { createContext, useContext, useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";

// Each editor reports its own pending work, including photo sets inside a card.
// Keep the setter stable so editing one form never unregisters another.
const Count = createContext<Dispatch<SetStateAction<number>> | null>(null);
const Pending = createContext(false);

export function CardDrafts({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  // A card contributes once to its enclosing page while any of its editors is pending.
  useCardDraft(count > 0);
  return <Count.Provider value={setCount}><Pending.Provider value={count > 0}>{children}</Pending.Provider></Count.Provider>;
}

export function useCardDraft(dirty: boolean) {
  const update = useContext(Count);
  useEffect(() => {
    if (!dirty || !update) return;
    update(n => n + 1);
    return () => update(n => n - 1);
  }, [dirty, update]);
}

export const usePendingDrafts = () => useContext(Pending);
