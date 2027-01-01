import { publicRows } from "@/lib/public-rows";
import { cardBlocks, cardPhotoAllowed, categorisedSets, isOnPage, LAYOUT_TAG } from "@/lib/site-layout";
import { getSiteSnapshot } from "@/lib/site-layout-server";
import { groupKey, showsIn, showsOnCard, sitePhotoFromRow } from "@/lib/site-photos";
import { sections } from "@/lib/site";
import { pageReadSignal } from "@/lib/supabase";

/** Only send the page's own public photos for the first render. The browser
 * still refreshes the full collection for edits and the home slideshow. */
export async function getPageSnapshot(page: string, categories: string[] = []) {
  const [{ layout, places }, rows] = await Promise.all([
    getSiteSnapshot(),
    // The public view also works before the photo placement columns were added.
    publicRows("public_site_photos?select=*&order=created_at.asc,id.asc", {
      next: { tags: [LAYOUT_TAG], revalidate: 60 }, signal: pageReadSignal(),
    }).catch(() => []),
  ]);
  const blocks = cardBlocks(sections);
  const grouped = categorisedSets(layout, categories);
  const uploaded = rows.map(sitePhotoFromRow).filter((p) => {
    if (p.hiddenIn.includes(page)) return false;
    if (p.placeKey && !cardPhotoAllowed(layout, p.placeKey, p.section, page, blocks[p.placeKey])) return false;
    return showsIn(p, page) || grouped.has(groupKey(p)) ||
      (p.placeKey && isOnPage(layout, p.placeKey, p.section, page) && showsOnCard(p, page));
  });
  return { layout, places, blocks, uploaded };
}
