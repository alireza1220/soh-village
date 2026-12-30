import { failure, json } from "@/lib/server-guard";

// Server-only. Before migration 019 is run the map tables do not exist and PostgREST answers 404: say "not available yet"
// (503 not_configured) instead of "could not save". Every other failed call is the usual 502 store_failed.
export async function mapFailure(stage: string, res: Response): Promise<Response> {
  if (res.status !== 404) return failure(stage, res);
  console.error("map_not_configured", { stage, hint: "run database/migrations/019-map.sql" });
  return json({ error: "not_configured" }, 503);
}
