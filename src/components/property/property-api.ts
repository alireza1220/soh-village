import { postJson, type ApiResult } from "@/components/listing-api";
import { authToken, getSession } from "@/lib/auth";

export const propertyApi = "/api/my/property";

export async function propertyCall(userId: string, body: { action: string; [key: string]: unknown }): Promise<ApiResult> {
  // A stalled grant check must finish before the next 15-second poll supersedes it.
  const signal = AbortSignal.timeout?.(body.action === "shared" ? 12000 : 35000);
  const token = await authToken(userId);
  const unauthorized = { ok: false, status: 401, data: { error: "unauthorized" } };
  if (!token) return unauthorized;
  const result = await postJson(propertyApi, body, token, signal);
  // The 30-second refresh margin is for starting requests, not rejecting successful saves.
  if (getSession(0)?.user.id !== userId) return unauthorized;
  const { data, status } = result;
  // A proxy error page or an interrupted JSON response must not close a draft.
  if (result.ok && data.ok === true) {
    switch (body.action) {
      case "list": if (Array.isArray(data.mine) && Array.isArray(data.shared)) return result; break;
      case "shared": {
        const item = data.property;
        if (item && typeof item === "object" && "id" in item && item.id === body.id &&
            "images" in item && Array.isArray(item.images)) return result;
        break;
      }
      case "export": if (Array.isArray(data.properties)) return result; break;
      case "create": if (typeof data.id === "string") return result; break;
      case "username": if (data.username === null || typeof data.username === "string") return result; break;
      case "claim": if (typeof data.username === "string") return result; break;
      default: return result;
    }
  }
  // Only our own not_found confirms that a grant or record is gone. A proxy's
  // 404 must never be mistaken for a successful revocation or deletion.
  if (status === 404 && data.error !== "not_found") return { ok: false, status: 502, data: { error: "network" } };
  if (!result.ok && typeof data.error === "string" && data.error !== "store_failed") return result;
  const reading = ["list", "shared", "export", "username"].includes(body.action);
  return { ok: false, status, data: { error: reading ? "load_failed" : "store_failed" } };
}
