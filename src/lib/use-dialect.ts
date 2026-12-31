"use client";
// Browser helpers for the dialect words and sentences. Reading: the public view with the anon key (no login). Writing: POST /api/dialect with the member's token.
import { postJson } from "@/components/listing-api";
import { authToken, getSession } from "@/lib/auth";
import { DIALECT_COLUMNS, dialectFromRow, type DialectEntry } from "@/lib/dialect";
import { keyHeaders, publicSupabase } from "@/lib/supabase";

export type DialectList = { status: "ready"; items: DialectEntry[] } | { status: "off" } | { status: "error" };

const CHUNK = 1000; // one request returns at most this many rows

/** Every visible entry, newest first, read in as many requests as needed. "off" = no database, or the table is not created yet. */
export async function fetchDialect(): Promise<DialectList> {
  const sb = publicSupabase();
  if (!sb) return { status: "off" };
  const byId = new Map<string, DialectEntry>(); // an entry added while we page would otherwise appear twice
  try {
    let offset = 0;
    for (;;) {
      const r = await fetch(`${sb.url}/rest/v1/public_dialect_entries?select=${DIALECT_COLUMNS}&order=created_at.desc,id.desc&limit=${CHUNK}&offset=${offset}`, {
        headers: { ...keyHeaders(sb.anon), Prefer: "count=exact" },
        cache: "no-store",
      });
      if (r.status === 404) return { status: "off" };
      if (!r.ok) return { status: "error" };
      const rows: unknown = await r.json();
      if (!Array.isArray(rows)) return { status: "error" };
      for (const row of rows as Record<string, unknown>[]) {
        const e = dialectFromRow(row);
        byId.set(e.id, e);
      }
      offset += rows.length;
      // The total comes back as "0-999/2345". Without it, keep asking until a page comes back empty.
      const total = Number(r.headers.get("content-range")?.split("/")[1] ?? NaN);
      if (rows.length === 0 || (Number.isFinite(total) && offset >= total)) break;
    }
  } catch {
    return { status: "error" };
  }
  return { status: "ready", items: [...byId.values()] };
}

export type DialectReply = { ok: true; data: Record<string, unknown> } | { ok: false; error: string };
export async function dialectPost(body: Record<string, unknown>, user: string): Promise<DialectReply> {
  const token = await authToken();
  if (!token || getSession()?.user.id !== user) return { ok: false, error: "unauthorized" };
  const r = await postJson("/api/dialect", body, token);
  if (r.ok) return { ok: true, data: r.data };
  return { ok: false, error: typeof r.data.error === "string" ? r.data.error : "store_failed" };
}

/** Ids of the logged-in member's own entries, so the page can offer edit and delete. null = the lookup failed (not "you have none"). */
export async function myDialectIds(user: string): Promise<string[] | null> {
  const r = await dialectPost({ action: "mine" }, user);
  return r.ok && Array.isArray(r.data.ids) ? (r.data.ids as string[]) : null;
}

/** For search: Arabic and Persian letter variants are the same, and half-spaces, spaces and vowel marks do not matter. */
export const foldText = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u06d6-\u06ed\u0640\u200c-\u200f\s]/g, "")
    .replace(/[\u064a\u0649]/g, "\u06cc") // Arabic yeh -> Persian yeh
    .replace(/\u0643/g, "\u06a9") // Arabic kaf -> Persian keheh
    .replace(/[\u0629\u06d5]/g, "\u0647")
    .toLowerCase();
