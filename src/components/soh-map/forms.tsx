"use client";
// The forms under the map: a member's own pin, and (admins) a place or a road. The position comes from the map.
import { useId, useState, type FormEvent } from "react";
import type { Locale } from "@/lib/i18n";
import { isLat, isLon, MAP_LIMITS, type PlaceFields } from "@/lib/map-features";
import { PLACE_CATS, PLACE_STATUS, type PlaceCat, type PlaceStatus } from "@/lib/map-places";
import { MY_PLACES } from "@/lib/my-places";
import { T } from "./text";

type FieldProps = { label: string; value: string; onChange: (v: string) => void; max?: number; area?: boolean; lang?: "fa" | "en"; disabled: boolean; autoFocus?: boolean };
function Field({ label, value, onChange, max, area, lang, disabled, autoFocus }: FieldProps) {
  const id = useId();
  const common = { id, value, maxLength: max, disabled, autoFocus, lang, dir: lang ? (lang === "fa" ? "rtl" : "ltr") : "auto" };
  return (
    <div className="field">
      <label className="label" htmlFor={id}>{label}</label>
      {area
        ? <textarea className="textarea sm-note" rows={3} {...common} onChange={(e) => onChange(e.target.value)} />
        : <input className="input" type="text" {...common} onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
}

function Buttons({ lang, busy, error, onCancel }: { lang: Locale; busy: boolean; error: string; onCancel: () => void }) {
  return (
    <>
      <div className="sm-row">
        <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? T.saving[lang] : T.save[lang]}</button>
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy}>{T.cancel[lang]}</button>
      </div>
      {error && <p className="sm-bad" role="alert">{error}</p>}
    </>
  );
}

type Common = { lang: Locale; busy: boolean; error: string; onCancel: () => void };

export function MyForm({ lang, busy, error, onCancel, title, initial, onSave }: Common & { title: string; initial: { name: string; note: string }; onSave: (v: { name: string; note: string }) => void }) {
  const [name, setName] = useState(initial.name);
  const [note, setNote] = useState(initial.note);
  const [missing, setMissing] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setMissing(!name.trim());
    if (name.trim()) onSave({ name: name.trim(), note: note.trim() });
  };
  return (
    <form className="sm-form" onSubmit={submit} noValidate aria-label={title}>
      <h3>{title}</h3>
      <p className="field-hint">{T.onlyYou[lang]}</p>
      <Field label={T.name[lang]} value={name} onChange={setName} max={MY_PLACES.name} disabled={busy} autoFocus />
      <Field label={T.note[lang]} value={note} onChange={setNote} max={MY_PLACES.note} disabled={busy} area />
      <Buttons lang={lang} busy={busy} error={missing ? T.nameNeeded[lang] : error} onCancel={onCancel} />
    </form>
  );
}

type Pos = { lat: number; lon: number };
export function PlaceForm({ lang, busy, error, onCancel, title, initial, pos, onPos, onSave }: Common & { title: string; initial: PlaceFields; pos: Pos; onPos: (p: Pos) => void; onSave: (f: PlaceFields) => void }) {
  const uid = useId();
  const [f, setF] = useState(initial);
  const [bad, setBad] = useState("");
  // What is being typed into the coordinate boxes; a drag on the map replaces it.
  const [typed, setTyped] = useState({ ...pos, latText: String(pos.lat), lonText: String(pos.lon) });
  if (typed.lat !== pos.lat || typed.lon !== pos.lon) setTyped({ ...pos, latText: String(pos.lat), lonText: String(pos.lon) });
  const set = <K extends keyof PlaceFields>(k: K, v: PlaceFields[K]) => setF((x) => ({ ...x, [k]: v }));
  const typePos = (latText: string, lonText: string) => {
    const lat = Number(latText), lon = Number(lonText);
    const ok = latText.trim() !== "" && lonText.trim() !== "" && isLat(lat) && isLon(lon);
    setTyped({ lat: ok ? lat : pos.lat, lon: ok ? lon : pos.lon, latText, lonText });
    if (ok) onPos({ lat, lon });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!f.nameFa.trim() && !f.nameEn.trim()) { setBad(T.oneName[lang]); return; }
    if (Number(typed.latText) !== pos.lat || Number(typed.lonText) !== pos.lon) { setBad(T.badPos[lang]); return; }
    setBad("");
    onSave({ ...f, lat: pos.lat, lon: pos.lon });
  };
  return (
    <form className="sm-form" onSubmit={submit} noValidate aria-label={title}>
      <h3>{title}</h3>
      <Field label={T.nameFa[lang]} value={f.nameFa} onChange={(v) => set("nameFa", v)} max={MAP_LIMITS.name} lang="fa" disabled={busy} autoFocus />
      <Field label={T.nameEn[lang]} value={f.nameEn} onChange={(v) => set("nameEn", v)} max={MAP_LIMITS.name} lang="en" disabled={busy} />
      <div className="field">
        <label className="label" htmlFor={`${uid}-c`}>{T.cat[lang]}</label>
        <select id={`${uid}-c`} className="select" value={f.cat} disabled={busy} aria-describedby={`${uid}-h`} onChange={(e) => set("cat", e.target.value as PlaceCat)}>
          {(Object.keys(PLACE_CATS) as PlaceCat[]).map((c) => <option key={c} value={c}>{PLACE_CATS[c][lang]}</option>)}
        </select>
        <p id={`${uid}-h`} className="field-hint">{T.areaHint[lang]}</p>
      </div>
      <div className="field">
        <label className="label" htmlFor={`${uid}-s`}>{T.status[lang]}</label>
        <select id={`${uid}-s`} className="select" value={f.status} disabled={busy} onChange={(e) => set("status", e.target.value as PlaceStatus)}>
          {(Object.keys(PLACE_STATUS) as PlaceStatus[]).map((s) => <option key={s} value={s}>{PLACE_STATUS[s][lang]}</option>)}
        </select>
      </div>
      <Field label={T.noteFa[lang]} value={f.noteFa} onChange={(v) => set("noteFa", v)} max={MAP_LIMITS.note} lang="fa" disabled={busy} area />
      <Field label={T.noteEn[lang]} value={f.noteEn} onChange={(v) => set("noteEn", v)} max={MAP_LIMITS.note} lang="en" disabled={busy} area />
      <div className="sm-pair">
        <Field label={T.lat[lang]} value={typed.latText} onChange={(v) => typePos(v, typed.lonText)} lang="en" disabled={busy} />
        <Field label={T.lon[lang]} value={typed.lonText} onChange={(v) => typePos(typed.latText, v)} lang="en" disabled={busy} />
      </div>
      <Buttons lang={lang} busy={busy} error={bad || error} onCancel={onCancel} />
    </form>
  );
}

export type RoadNames = { nameFa: string; nameEn: string; noteFa: string; noteEn: string };
export function RoadForm({ lang, busy, error, onCancel, title, initial, onSave }: Common & { title: string; initial: RoadNames; onSave: (f: RoadNames) => void }) {
  const [f, setF] = useState(initial);
  const [bad, setBad] = useState(false);
  const set = (k: keyof RoadNames) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const none = !f.nameFa.trim() && !f.nameEn.trim();
    setBad(none);
    if (!none) onSave(f);
  };
  return (
    <form className="sm-form" onSubmit={submit} noValidate aria-label={title}>
      <h3>{title}</h3>
      <Field label={T.nameFa[lang]} value={f.nameFa} onChange={set("nameFa")} max={MAP_LIMITS.name} lang="fa" disabled={busy} autoFocus />
      <Field label={T.nameEn[lang]} value={f.nameEn} onChange={set("nameEn")} max={MAP_LIMITS.name} lang="en" disabled={busy} />
      <Field label={T.noteFa[lang]} value={f.noteFa} onChange={set("noteFa")} max={MAP_LIMITS.note} lang="fa" disabled={busy} area />
      <Field label={T.noteEn[lang]} value={f.noteEn} onChange={set("noteEn")} max={MAP_LIMITS.note} lang="en" disabled={busy} area />
      <Buttons lang={lang} busy={busy} error={bad ? T.oneName[lang] : error} onCancel={onCancel} />
    </form>
  );
}
