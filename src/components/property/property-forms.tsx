import { useId, useState } from "react";
import type { Locale } from "@/lib/i18n";
import { normalizeUsername, PROPERTY_LIMITS, propertyError, type PropertyFields, type PropertyRecord } from "@/lib/my-property";
import { propertyCall } from "./property-api";
import { PropertyMap } from "./property-map";
import { ChooseUsername, usernameInput } from "./property-username";

type Props = { lang: Locale; userId: string };
type EditorProps = Props & { item?: PropertyRecord; onCancel: () => void; onSave: (id: string) => Promise<void> };

export function PropertyEditor({ lang, userId, item: initial, onCancel, onSave }: EditorProps) {
  const fa = lang === "fa";
  // The revision must describe the draft's original fields, even after a list refresh.
  const [item] = useState(initial);
  const [pin, setPin] = useState({ lat: item?.lat ?? null, lon: item?.lon ?? null });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Native maxlength silently discards the end of a paste. Keep the draft intact.
  function field(name: "title" | "specification" | "details") {
    const limit = PROPERTY_LIMITS[name];
    return {
      name, defaultValue: item?.[name], readOnly: busy,
      onInput({ currentTarget: el }: React.FormEvent<HTMLInputElement | HTMLTextAreaElement>) {
        const message = fa ? `حداکثر ${limit.toLocaleString(lang)} نویسه بنویسید.` : `Use at most ${limit} characters.`;
        el.setCustomValidity(el.value.length > limit ? message : "");
      },
    };
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const fields: PropertyFields = {
      title: String(form.get("title")).trim(),
      specification: String(form.get("specification")).trim(),
      details: String(form.get("details")).trim(),
      ...pin,
    };
    if (!fields.title) return setError("bad_fields");
    setBusy(true);
    setError("");
    const result = await propertyCall(userId, { action: item ? "update" : "create", id: item?.id, revision: item?.revision, fields });
    if (result.ok) await onSave(item?.id ?? String(result.data.id));
    else setError(String(result.data.error));
    setBusy(false);
  }

  return (
    <form className="mk-panel" autoComplete="off" aria-busy={busy} onSubmit={save}>
      <h2>{item ? (fa ? "ویرایش ملک" : "Edit property") : (fa ? "افزودن ملک" : "Add property")}</h2>
      <label className="field">
        <span className="label">{fa ? "عنوان ملک" : "Property title"}</span>
        <input className="input" {...field("title")} required dir="auto" />
      </label>
      <label className="field">
        <span className="label">{fa ? "مشخصات" : "Specifications"}</span>
        <textarea className="textarea mp-spec" {...field("specification")} rows={2}
          dir="auto" placeholder={fa ? "مثلاً مساحت و نوع سند" : "Area, deed type, etc."} />
      </label>
      <label className="field">
        <span className="label">{fa ? "توضیحات" : "Details"}</span>
        <textarea className="textarea" {...field("details")} rows={4} dir="auto" />
      </label>
      <PropertyMap lang={lang} {...pin} disabled={busy} onChange={(lat, lon) => setPin({ lat, lon })} />
      {!item && <p className="field-hint">{fa ? "بعد از ذخیره، عکس یا تصویر صفحه اضافه کنید." : "After saving, you can add photos or screenshots."}</p>}
      {error && <p className="mk-msg mk-msg--warn" role="alert">{propertyError(error, lang)}</p>}
      <div className="mk-actions">
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {busy ? (fa ? "در حال ذخیره…" : "Saving…") : (fa ? "ذخیره" : "Save")}
        </button>
        <button className="btn btn--ghost" type="button" disabled={busy} onClick={onCancel}>{fa ? "انصراف" : "Cancel"}</button>
      </div>
    </form>
  );
}

type SharingProps = Props & {
  item: PropertyRecord;
  username: string | null;
  onClaim: (name: string) => void;
  refresh: () => Promise<void>;
};

export function Sharing({ lang, userId, item, username, onClaim, refresh }: SharingProps) {
  const fa = lang === "fa";
  const inputId = useId();
  const [recipient, setRecipient] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function change(action: "share" | "unshare", name: string) {
    if (busy) return;
    setError("");
    setNotice("");
    const target = normalizeUsername(name);
    if (!target) return setError("bad_username");
    setBusy(true);
    const result = await propertyCall(userId, { action, id: item.id, username: target });
    // A recipient can leave while the owner has this panel open.
    if (result.ok || (action === "unshare" && result.status === 404)) {
      if (action === "share") setRecipient("");
      await refresh();
      setNotice(action === "share" ? (fa ? "دسترسی داده شد." : "Shared.") : (fa ? "دسترسی برداشته شد." : "Access removed."));
    } else {
      setError(String(result.data.error));
      // A dropped response can still mean a committed grant or revocation.
      if (result.status === 0 || result.status >= 500 || result.status === 200) await refresh();
    }
    setBusy(false);
  }

  return (
    <section className="mk-panel">
      <h2>{fa ? "اشتراک‌گذاری" : "Sharing"}</h2>
      {!username ? (
        <ChooseUsername lang={lang} userId={userId} onClaim={onClaim} />
      ) : (
        <>
          {item.sharedWith.length >= PROPERTY_LIMITS.shares ? <p className="muted">{propertyError("too_many_shares", lang)}</p> : (
            <form className="field" autoComplete="off" onSubmit={(e) => { e.preventDefault(); void change("share", recipient); }}>
              <label className="label" htmlFor={inputId}>{fa ? "نام کاربری گیرنده" : "Recipient’s username"}</label>
              <div className="mp-inline">
                <input id={inputId} className="input" readOnly={busy} {...usernameInput(lang)} value={recipient}
                  onChange={(e) => { setRecipient(e.target.value); setNotice(""); setError(""); }} />
                <button type="submit" className="btn btn--primary" disabled={busy}>{fa ? "اشتراک‌گذاری" : "Share"}</button>
              </div>
              <p className="field-hint">{fa ? "گیرنده فقط می‌تواند ملک را ببیند." : "The recipient can only view this property."}</p>
            </form>
          )}
          {error && <p className="mk-msg mk-msg--warn" role="alert">{propertyError(error, lang)}</p>}
          {notice && <p className="mp-notice" role="status">{notice}</p>}
          {!!item.sharedWith.length && (
            <ul className="mp-list">
              {item.sharedWith.map((name) => (
                <li key={name} className="mp-bar">
                  <bdi dir="ltr">@{name}</bdi>
                  <button className="mp-link" type="button" disabled={busy} onClick={() => change("unshare", name)}>
                    {fa ? "قطع دسترسی" : "Remove access"}<span className="sr-only"> @{name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
