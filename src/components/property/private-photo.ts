import { authToken, getSession } from "@/lib/auth";
import type { Locale } from "@/lib/i18n";
import { PhotoError, processImage } from "@/lib/image-resize";
import { propertyError } from "@/lib/my-property";
import { propertyApi } from "./property-api";

// Authenticated bytes only. Each consumer owns its object URLs and revokes them on cleanup.
async function transfer(userId: string, body: FormData | string, signal: AbortSignal) {
  const token = await authToken(userId);
  if (!token) throw new Error("unauthorized");
  const headers = new Headers({ Authorization: `Bearer ${token}` });
  if (typeof body === "string") headers.set("Content-Type", "application/json");
  const response = await fetch(propertyApi, { method: "POST", headers, body, signal, cache: "no-store" });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error || "network");
  }
  return response;
}

export async function readPhoto(userId: string, id: string, name: string, signal: AbortSignal) {
  const response = await transfer(userId, JSON.stringify({ action: "image", id, name }), signal);
  const blob = await response.blob();
  if (getSession(0)?.user.id !== userId) throw new Error("unauthorized");
  if (!["image/webp", "image/jpeg"].includes(blob.type)) throw new PhotoError("unreadable");
  return blob;
}

export async function uploadPhoto(userId: string, id: string, file: File, signal: AbortSignal) {
  const { full, previewUrl } = await processImage(file);
  URL.revokeObjectURL(previewUrl);
  const form = new FormData();
  form.append("action", "upload");
  form.append("id", id);
  form.append("file", full);
  const response = await transfer(userId, form, signal);
  const saved = await response.json().catch(() => null);
  if (saved?.ok !== true || typeof saved.name !== "string") throw new Error("upload_failed");
  if (getSession(0)?.user.id !== userId) throw new Error("unauthorized");
}

export function photoError(error: unknown, lang: Locale) {
  if (error instanceof PhotoError) return propertyError(error.code, lang);
  return propertyError(error instanceof Error && !(error instanceof TypeError) ? error.message : "network", lang);
}
