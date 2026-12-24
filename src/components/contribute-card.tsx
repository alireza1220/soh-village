"use client";
// One "way to help" card: always open on wide screens; on phones folded to its title, which is then a button.
import { useId, useState, type ReactNode } from "react";

export function ContributeCard({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={`ms-give${open ? " is-open" : ""}`}>
      <h3 className="ms-h3">
        <span className="ms-give__wide">{title}</span>
        <button type="button" className="ms-give__toggle" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{title}</button>
      </h3>
      <div id={id} className="ms-give__body">{children}</div>
    </div>
  );
}
