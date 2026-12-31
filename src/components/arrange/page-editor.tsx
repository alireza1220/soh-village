"use client";

import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { useSession } from "@/components/use-session";
import type { Locale } from "@/lib/i18n";
import { useProfile } from "@/lib/use-profile";
import { usePendingDrafts, useSaving } from "./card-drafts";
import "@/styles/admin.css";

const Editing = createContext(false);
export const usePageEditing = () => useContext(Editing);

/** This is a view setting for one page. The API still authorizes every edit. */
export function PageEditor({ lang, children }: { lang: Locale; children: ReactNode }) {
  const { session } = useSession();
  const { profile } = useProfile();
  const admin = profile?.role === "admin" ? session?.user.id : undefined;
  const [editor, setEditor] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const toolbar = useRef<HTMLDivElement>(null);
  const reading = useRef<{ card: HTMLElement; top: number } | null>(null);
  const pending = usePendingDrafts();
  const saving = useSaving();
  const editing = !!admin && editor === admin;
  const fa = lang === "fa";

  // Adding tools to earlier cards must not push the current biography out of view.
  useLayoutEffect(() => {
    const anchor = reading.current;
    reading.current = null;
    if (!anchor || !anchor.card.isConnected) return;
    window.scrollBy({ top: anchor.card.getBoundingClientRect().top - anchor.top, behavior: "instant" });
  }, [editing]);

  if (editor && editor !== admin) {
    setEditor(null);
    setConfirm(false);
  }

  function toggle(discard = false) {
    if (!admin || saving) return;
    if (editing && pending && !discard) { setConfirm(true); return; }
    setConfirm(false);
    const bar = toolbar.current?.getBoundingClientRect();
    if (bar && bar.top <= 0) {
      for (const card of document.querySelectorAll<HTMLElement>(".pg-card[id]")) {
        const { top, bottom } = card.getBoundingClientRect();
        if (top < window.innerHeight / 2 && bottom > bar.bottom) {
          reading.current = { card, top };
          break;
        }
      }
    }
    setEditor(editing ? null : admin);
  }

  return (
    <Editing.Provider value={editing}>
      {admin && (
        <div ref={toolbar} className="pg-editor" data-editing={editing}>
          <div className="wrap pg-editor__inner">
            <span role="status">{saving
              ? (fa ? "تا پایان ذخیره یا بارگذاری صبر کنید." : "Please wait for saves and uploads to finish.")
              : editing
              ? (fa ? "در حال ویرایش" : "Editing this page")
              : (fa ? "ابزار مدیر" : "Admin tools")}</span>
            <button type="button" className="btn btn--primary" disabled={saving} onClick={() => toggle()}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={editing ? "m5 12 4 4L19 6" : "m15 5 4 4M4 20l5-1L21 7l-4-4L5 15z"} />
              </svg>
              {editing ? (fa ? "پایان ویرایش" : "Done editing") : (fa ? "ویرایش این صفحه" : "Edit this page")}
            </button>
          </div>
          <ConfirmDialog lang={lang} open={confirm}
            title={fa ? "تغییرات ذخیره‌نشده کنار گذاشته شوند؟" : "Discard unsaved changes?"}
            text={fa ? "برای ادامهٔ ویرایش و ذخیرهٔ تغییرات، انصراف را بزنید." : "Cancel to keep editing and save your changes."}
            confirmLabel={fa ? "کنار گذاشتن تغییرات" : "Discard changes"}
            onCancel={() => setConfirm(false)}
            onConfirm={() => toggle(true)} />
        </div>
      )}
      {children}
    </Editing.Provider>
  );
}
