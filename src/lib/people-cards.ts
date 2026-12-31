import type { codeCards } from "./site-layout";
import type { SitePlace } from "./site-places";

// These site_places rows override the original cards. Photos and layout always
// use the original keys, even when the saved English names change.
const people = [
  ["people/seyed-ali-safavi-sohi", "f0af9637-d6cb-4181-a88f-488a19fef0c6"],
  ["people/mirza-bahram-safavi", "a396f4a1-9834-4e47-a9e9-b86dfe068420"],
  ["people/the-safavi-sohi-family-group", "f86e9477-7d19-497a-9c82-8ecbf4e0b21c"],
  ["people/abolqasem-esfahani", "ce8b89db-86df-4ff5-97ae-d8a4239e6172"],
] as const;

export function personId(key: string): string | undefined {
  return people.find(([original]) => original === key)?.[1];
}

/** Shared by the editor and the first save, so a partial edit preserves the rest of the biography. */
export function originalPerson({ key, card }: ReturnType<typeof codeCards>[number]): SitePlace | undefined {
  const id = personId(key);
  if (!id) return;
  const title = card.label ?? card.title;
  return {
    id, section: "people", titleFa: title.fa, titleEn: title.en, textFa: card.text.fa, textEn: card.text.en,
    source: card.source ?? null, status: null, createdAt: "",
  };
}

export function personKey(id: string): string | undefined {
  const uuid = id.toLowerCase();
  return people.find(([, reserved]) => reserved === uuid)?.[0];
}

export function isPersonAlias(key: string): boolean {
  return key.startsWith("p:") && !!personKey(key.slice(2));
}
