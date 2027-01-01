import type { PropertyRecord } from "@/lib/my-property";

export type Format = "print" | "json" | "geojson";

export function prepareExport(properties: PropertyRecord[] | undefined, format: Format) {
  // The last property may have been deleted in another tab since the list loaded.
  if (!Array.isArray(properties) || !properties.length) return { kind: "empty" } as const;
  if (format === "print") return { kind: "paper", properties } as const;
  const rows = properties.map(({ id, title, specification, details, lat, lon, images }) =>
    ({ id, title, specification, details, lat, lon, photoCount: images.length }));
  if (format === "json") return { kind: "file", type: "application/json", data: { properties: rows } } as const;
  const features = rows.flatMap(({ id, lat, lon, ...fields }) => lat === null || lon === null ? [] : [{
    type: "Feature", id, geometry: { type: "Point", coordinates: [lon, lat] }, properties: fields,
  }]);
  if (!features.length) return { kind: "no-pins" } as const;
  return { kind: "file", type: "application/geo+json", data: { type: "FeatureCollection", features } } as const;
}

// Count the requested photos whose current blob has actually loaded. Repeated
// load events and stale URLs from a previous render must not enable printing.
export function printProgress(rows: PropertyRecord[], urls: Record<string, string>, loaded: ReadonlySet<string>, error: string) {
  const photos = rows.flatMap(({ id, images }) => images.map((name) => urls[`${id}/${name}`]));
  const done = photos.filter((url) => url && loaded.has(url)).length;
  return { done, total: photos.length, ready: !!rows.length && !error && done === photos.length };
}
