# Soh village website

Village of Soh (سه), Murcheh Khvort Rural District, Shahin Shahr and Meymeh County, Isfahan, Iran. Persian (default, RTL) and English.

- `src/lib/site.ts`: all page text in Persian + English, by section (history, tourism, traditions, stay, shop, words, resources, banks, property, needs, careers), plus the contribute page and map data.
- `src/lib/photos.ts` + `public/photos/`: photos with caption, author, licence and source link. `soh-caravanserai.jpg` and `soh-panorama.jpg` (credit Soh_Village) show Soh; only photos of Soh are kept. Credits page: `/{fa,en}/credits`. Add Soh's own photos here with `scope: "soh"`.
- `content/content.json` + `scripts/build-artifact.mjs`: English research base and the private Claude Artifact (`node scripts/build-artifact.mjs`). Update `site.ts` when `content.json` changes (and vice versa).
- Routes: `/fa`, `/en`, `/{fa,en}/{credits,history,tourism,traditions,market,stay,shop,words,resources,banks,property,needs,careers,map,photos,contribute}` plus the account routes `/{fa,en}/{login,reset-password,profile,my,my-property}` (`/{fa,en}/manage` redirects to `my`).
- Run: `npm run dev` (port 3000) / `npm run build`. Deploy: import the GitHub repo in Vercel.

Rules: name the source of a fact where there is one (the site shows no status labels); no listings, prices, names, phone numbers or photos of people in the repo unless the owner sent them (the people on the mock server are fake); nothing deployed without Al's go.

## AI assistants and MCP

There are two ways an AI assistant can learn about Soh.

**1. Web search (no setup for the visitor).** The public pages are server-rendered, every dictionary entry has its own page in Persian and English, and `/sitemap.xml` and `/robots.txt` tell search engines where to look. Submitting the site to Google and Bing is described in [docs/search-setup.md](docs/search-setup.md). Indexing takes time, and no assistant is guaranteed to cite the site.

**2. The MCP connector (added once).** A public, read-only MCP server runs inside the app:

```
https://www.soh-village.site/api/mcp
```

It needs no login or token and cannot change anything. It has four tools: `search_sohi` (words and sentences), `search_people`, `search_places` and `search_posts`.

- **Claude (web and desktop):** add a custom connector with the address above.
- **Claude Code:** `claude mcp add --transport http soh https://www.soh-village.site/api/mcp`
- **Codex:** `codex mcp add soh --url https://www.soh-village.site/api/mcp`
- **ChatGPT:** add a custom MCP server with no authentication. Availability depends on the plan.

Visitors get the same steps at `/fa/connect` and `/en/connect`. See [docs/mcp.md](docs/mcp.md) for inputs, limits, security and tests. `node scripts/test-mcp-client.mjs` connects a real SDK client to a local copy of the app with mock data.

## Four boards, one table
`market` (بازارچه), `careers` (فرصت‌های شغلی), `needs` (نیازمندی‌ها) and `property` (خرید و فروش ملک) are the four **boards**. Each page shows the live approved ads of its board (read from the public view `public_listings`, filter `board=eq.<board>`) above the static text from `site.ts`, plus a posting form. Everything lives in ONE `listings` table with a `board` column; what each board calls its types, categories and fields is data in `src/lib/boards.ts` (the forms, validation, lists and detail view all read it). Careers keeps its work arrangement as a code in `quantity`; property keeps size in `quantity` and the deed type in `available`.

Research: `research/all-links.md` is the master list of every URL found (relevant or not); `research/urls.md` has statuses and notes; `research/photo-links.md` has every photo link; `research/2026-11-23-deep-search.md` is the findings log.

## Village market (بازارچه), no payments
- Boards: `src/lib/boards.ts` (config), `src/lib/market.ts` (types and static helpers), `src/components/market-board.tsx` and friends (lists, filters, detail), `src/components/listing-form.tsx` (one config-driven posting form for all four boards).
- **Ads go live at once (migration 009):** nobody approves an ad first. A new ad is stored `approved` with a 30-day expiry (set by the server on insert); editing keeps it live. Public ads show a ribbon "Not verified by admin" unless the poster is a verified seller. You moderate afterwards: look at the admin area (or Table Editor > `listings`) for legal goods and services only, no upfront fees for jobs, no child labour, nothing offensive, and set `status` to `rejected` or `removed` to take an ad down. Owners can also `archive` their own ads (hidden, photos kept) and restore them; an archived ad that has expired uses a renewal to come back.
- **Money:** the site takes no payment and no commission. Buyer and seller agree and pay outside the site. Do not add checkout without legal advice (US sanctions rules on Iran; Iranian gateways need an Iranian business, e-Namad and usually Iranian hosting).
- `database/supabase-listings.sql`: the complete fresh-install schema (listings, profiles, rate limits, public view, buckets, grants). `database/migrations/`: the upgrade steps in order (002 manage codes and login, 003 photos, 004 service-role grants, **005 accounts, profiles, avatars, boards; retires manage codes**). All safe to run again.

## Soh dialect words and sentences (migration 018)
Visitors read Sohi words and sentences with their meaning (Persian, English or both); logged-in members add, change and delete their own (no profile needed, 100 a day). An entry is live at once; admins can remove it. **Run `database/migrations/018-dialect.sql` in Supabase > SQL Editor (after 017) BEFORE deploying this version of the site.** Contract: `src/lib/dialect.ts`; routes `POST /api/dialect` (members) and `POST /api/admin/dialect` (admins); test with `node scripts/test-dialect.mjs`.

Use `/fa/words` or `/en/words`. **Words** sorts the entire collection by Persian spelling before pagination. The index groups آ with ا and ignores vowel marks for sorting while keeping the original spelling on screen. **Sentences** stays newest first. Append `#dictionary` to open the full-screen word reader with search, letter navigation and adjustable text.

The links `#add-word` and `#add-sentence` open the contribution editor. When a guest chooses to sign in to publish, the editor keeps their draft in that tab’s session storage for up to an hour and restores it on return. They still need to publish it themselves. Check sorting and sign-in returns with `node scripts/test-dialect-alphabet.mjs` and `node scripts/test-dialect-return.mjs`.

## One photo in several places (migration 021)
In the admin's "Edit this photo" box, **Show this picture in** has one checkbox per place: the home page (highlights, «برگزیده‌ها»), the gallery and every section page. There is one row and one file per picture (`site_photos.also_in` / `hidden_in`); the rule is `showsIn()` in `src/lib/site-photos.ts`. Unticking hides it from that page only; "delete" removes it everywhere. Admins can see a hidden photo on its original page in edit mode. **Run `database/migrations/021-photo-placements.sql` in Supabase > SQL Editor (after 020).** Until then photos show as before and saving places answers "not set up yet". After that, do not run 011, 013 or 014 again (they fail with "cannot drop columns from view"). Unticking only takes a photo off pages; the row and file stay publicly reachable, so delete a photo to take it offline. Only photos uploaded from the site have these checkboxes (not the built-in pictures, news cover images or images inside Markdown). Test: `node scripts/test-placements.mjs`.

## Hide, share and move on the pages (migration 021, second part)
Admins select **Edit this page** on a section or the home page to reveal the controls. Saved changes apply to all visitors. The site stores only differences from the original layout (`site_placements`, `site_orders`; contract `src/lib/site-layout.ts`, route `POST /api/admin/layout`).
- **Hide / Show again** on every card (also admin places) and page block. Reading mode omits the card, its photos, its "on this page" entry and its search result. Edit mode shows the card dimmed. Nothing is deleted. The urgent news banner cannot be hidden.
- **Show this card in** (like photos): other section pages and the home highlights, from the one source. **Share** (everyone): the device's share sheet or copy link; the link opens the page at that card.
- **Move up / Move down**: cards, blocks and headed groups, photo sets (page band and inside a card), and the photo band above or below the text. A card written in the code stays in its group; admin places and cards borrowed from another page can move between groups. New items appear after the saved order.
- A block is remembered by its title or first words (`sectionUnits`): rewording those in `site.ts` resets that block; renaming a card's English title resets that card.
- **Run `021-photo-placements.sql` again** if you ran an earlier copy of it (safe to run twice). Without these tables the pages show as written and saving answers "not set up yet". Pages read a cached copy that is expired on every save (and refreshed every minute).
- Test: `node scripts/test-layout.mjs`.

## Editing People cards

On `/fa/people` or `/en/people`, sign in as an admin and select **Edit this page** (ویرایش این صفحه). The same control opens editing on the home page and other sections. **Dashboard** opens the separate administration area.

On each People card, **Edit name and biography** opens the Persian and English names, Markdown descriptions and source. **Add photos and captions** attaches pictures to that card. Use **Hide this card** or **Manage card** for visibility, ordering, placements and existing photo controls. **Add a person** creates a new card. Hiding is a display setting. Only upload photos you have permission to publish.

Save each change before selecting **Done editing**. The button waits for saves and uploads to finish. If you still have unsaved changes, choose **Cancel** to keep editing or **Discard changes** to return to reading.

The four original cards start with the text in `src/lib/site.ts`. Saving a biography writes an override in `site_places` under its reserved ID in `src/lib/people-cards.ts`. Keep the original English keys and IDs stable. Renaming through the editor preserves links, photos, placements and order. The originals can be hidden and restored. Additional profiles can also be deleted.

The editor saves only changed fields. If another admin changed the same field, copy your draft before choosing **Discard changes** to review the latest version. This uses existing migrations 014 (cards), 017 (up to 50,000 characters per description) and 021 (layout). No new SQL or environment variables are needed.

Run `node scripts/test-people-search.mjs`, `node scripts/test-placements.mjs` and `node scripts/test-layout.mjs` for search, editing, photo and layout coverage.

## Photos under categories
The categories are the headed groups already on the section pages (tourism: Landmarks, Religious sites, Nature and walks; resources: its three link groups), `categoriesOf()` in `src/lib/site-layout.ts`. An admin ticks one or several in **Show this picture in** (under each page's name, also of other pages) or under **Category** when uploading. A picture with a category shows under that heading, no longer in that page's top photo band, and on a page it was not on before. A card's photo with a category moves from inside the card to the heading. Unticking a page hides the picture there but keeps its categories. Under the heading admins move it earlier / later or remove it from the category. Pictures without a category stay where they were.
- **Stored** as the `site_orders` list `photos|<block key>`: the photo sets' ids, in order. No new SQL (migration 021 is enough); one row and one file per picture, never copies. A category holds a whole set (all angles of one event).
- Changes are made by the server on the stored list as it is then, and written only if nobody else wrote in between (`POST /api/admin/layout`, actions `category` and `category-move`), so an old open page cannot drop other photos.
- A deleted photo's id stays in the list and matches nothing. Rewording a group's title in `site.ts` empties that category (its photos go back to the top band).
- Hiding still applies: a photo hidden from the page, a hidden card's photo or a hidden block is for admins only. The gallery and home page are not affected. The built-in pictures in `public/photos/` cannot be put in a category.

## My Property · ملک من (migration 025)

Run [025-my-property.sql](database/migrations/025-my-property.sql) in Supabase SQL Editor (PostgreSQL 15+ with RLS enabled on `storage.objects`). The script creates the private `property-images` bucket and server-only tables. No new environment variables are needed. Keep the existing daily `/api/keepalive` cron and `CRON_SECRET` enabled to remove files after account deletion and retry interrupted uploads or deletes.

Sign in and open **My property** from the account menu. Save a property, then add photos. Choose a permanent username on **My profile** or when sharing. Enter the recipient’s exact username to give view-only access. Recipients can leave from **Shared with me**. Owners can print or download one property or their whole collection.

Run `node scripts/test-property.mjs` for the permission and cleanup tests. For a local preview run `node scripts/dev-mock.mjs` and visit `http://localhost:3333/fa/my-property` or `/en/my-property`. Maryam’s sample property is shared with Reza. See [the design note](docs/my-property.md) for limits and access rules.

## Village map (migration 019)
The places shipped in `src/lib/map-places.ts` show without any database. Admins move, rename, hide and add places and roads (`map_features`), and logged-in members keep private places of their own (`user_places`, up to 100). **Run `database/migrations/019-map.sql` in Supabase > SQL Editor (after 018).** Until then the public map shows the shipped places, and saving answers "not available yet". Contracts: `src/lib/map-features.ts`, `src/lib/my-places.ts`; routes `POST /api/admin/map` (admins) and `POST /api/my/places` (members); test with `node scripts/test-map.mjs`.

## Connecting Supabase (free plan, no charges)
Until these steps are done the boards show only the built-in text and the log-in and post forms say "not available yet". Nothing breaks.
1. Create a free project at supabase.com. Choose the region closest to your visitors.
2. SQL Editor: new project: run `database/supabase-listings.sql` once. Existing project: run the missing migrations in order (`002`, `003`, `004`, then **`005-accounts-boards.sql`**). **Run migration 005 BEFORE deploying this version of the site**: it adds the profiles table, the `avatars` bucket, boards and the new view, and drops `manage_hash` / `poster_name` for good. Later migrations (`006` to `009`) are also run in order; **run `009-ads-live-archive.sql` BEFORE deploying the live-ads / archive version** (it allows the `archived` status and turns old `pending` rows into live ads).
3. Project Settings > API: copy the Project URL, the publishable (anon) key and the secret (service_role) key.
4. Vercel > Project > Settings > Environment Variables: add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (secret, server only), `IP_HASH_SALT` (32+ random characters) and `CRON_SECRET`. `MANAGE_CODE_SALT` is retired: delete it if it is still there. See `.env.example`. For local runs copy it to `.env.local`.
5. Supabase > Authentication: set up email + password and the email link, minimum password length 8, the exact redirect URLs and (strongly recommended) custom SMTP: see `docs/LOGIN-SETUP.md`.
6. Redeploy. Posts go live at once; take one down in the admin area or Table Editor > `listings` (`status = removed`).
7. `vercel.json` runs `/api/keepalive` daily so the free project is not paused for inactivity.

Never commit or paste the `service_role` key.

## Accounts, profile, avatar
- **Reading is public; every write needs a login.** Creating, editing, renewing and deleting an ad, signing photo uploads, and every profile change go through our API, which verifies the Supabase access token itself and answers `401 unauthorized` without one (the page only mirrors this with a friendly "log in to post" card and returns the visitor to where they wanted to go).
- **Login** at `/{fa,en}/login`: email + password (log in, forgot password), or an email link. An account is created by email link too: "Create account" asks only for the email. `/{fa,en}/reset-password` is where the reset mail lands. A password is set later on `/{fa,en}/profile`. Passwords go only to Supabase Auth over HTTPS; this site never stores or logs them.
- **Profile** at `/{fa,en}/profile` (table `public.profiles`, one row per user, server-only access): first name, family name, mobile (`09XXXXXXXXX`; Persian digits, `+98`, `0098`, spaces and dashes accepted; **format-checked only, not verified by SMS**), optional tiny picture, and "show my first name and picture on my ads" (default on). Until the profile exists nobody can post (`403 profile_required`).
- **Avatar:** cropped square and shrunk to 96x96 WebP/JPEG (at most 12 KB) in the browser, uploaded through a server-signed URL to the public bucket `avatars` (`<user id>/<random>.<webp|jpg>`, 20 KB limit, no storage policies). One avatar per user: a new one deletes the old object.
- **Privacy:** the phone is not on any ad: a visitor taps "Show phone" (`POST /api/listings/contact`, per-IP rate limit) and gets the poster's current profile phone. The home address is mandatory to post but never public (only admins see it, to verify sellers). Admins can mark a user as "Verified seller" (badge on their ads). The family name is never public. The first name and avatar appear on public ads only if `show_on_ads`. The browser reads only the explicit columns of the `public_listings` view.
- **My ads** at `/{fa,en}/my` (`/manage` redirects there): the logged-in user's own ads on every board, with edit, photos, renew (near expiry, up to 4 times) and delete. Manage codes are **retired**: nothing issues or accepts them, and ownership is the verified user id (`owner_id`, required on new rows).
- Limits: per IP (generous: carrier NAT in Iran) and per user (6 new ads per hour, 60 manage calls, 12 photo signings, 30 profile calls, 10 avatar signings), `src/lib/limits.ts`.
- Setup guides: `docs/SECRETS.md` (secrets), `docs/ENV-VARIABLES.md` (every variable and dashboard setting), `docs/LOGIN-SETUP.md` (Auth, redirect URLs, why Confirm email stays ON, custom SMTP, email templates, privacy note).

## API summary
All routes are `POST`, JSON, header `Authorization: Bearer <Supabase access token>`; errors are `{error: <code>}` (codes and friendly texts in `src/lib/api-errors.ts`; shapes in `src/lib/api-types.ts`).
- `POST /api/listings`: create (needs a complete profile). Body `{board, type, category, title, quantity?, price?, area?, available?, details?}`. Contact fields sent by clients are ignored (the profile phone is used). Answer `{ok:true, id}`.
- `POST /api/listings/contact`: public, `{id}` -> `{ok:true, contact:{kind:"phone", value}}` for a live (approved, unexpired, not archived) ad (404 otherwise), rate limited per IP.
- `POST /api/my/listings`: `{action:"list"}`; `{action:"update", id, fields}`; `{action:"renew", id}`; `{action:"archive", id}` (live -> archived, hidden, photos kept); `{action:"unarchive", id}` (archived -> live; an expired one needs a renewal slot, else 409 `cannot_renew`); `{action:"delete", id}`. Create (`POST /api/listings`) publishes at once.
- `POST /api/listings/images`: `{listingId, items:[{ext:"webp"|"jpg"}]}` returns one-time signed upload URLs.
- `POST /api/profile`: `{action:"get"}`; `{action:"save", fields}`; `{action:"avatar_sign", ext}`.
- `GET /api/keepalive`: cron only (`CRON_SECRET`).
Gate order in every write route: configured (503) > Bearer present (401) > per-IP limit (429) > token valid (401) > per-user limit (429) > JSON (400) > profile (403) > logic. Code: `src/lib/server-guard.ts`.

## Photos
- Up to **20 photos per listing**, stored in one public Supabase Storage bucket `listing-images` (created by the SQL file or migration 003: public, 600 KB per file, webp/jpeg only, no policies on `storage.objects`, so the public cannot write, delete or list). No new environment variable.
- Per photo two files: `<listing id>/<id>.<webp|jpg>` (long edge at most 1280 px) and `<listing id>/<id>-t.<webp|jpg>` (thumbnail, 400 px). The browser resizes and re-encodes (this also strips EXIF/GPS) until each file is under 600 KB. The ordered names live in `listings.images`; the first is the cover. Contract: `src/lib/listing-images.ts`.
- Upload flow: create the listing (`POST /api/listings`), ask `POST /api/listings/images` for signed upload URLs (login, own listing), upload straight to Supabase (Vercel Hobby limits request bodies to 4.5 MB), then save the names with the `update` action of `/api/my/listings` (`fields.images`). The server checks names, the 10 limit and that both files exist. Errors: `too_many_images`, `bad_images`, `upload_failed`, `rate_limited`, `not_found`, `not_editable`.
- **Checking photos after the fact:** photos are live as soon as they are saved. In Supabase > Storage > `listing-images` > folder named by the listing `id`, open the files; or open `{SUPABASE_URL}/storage/v1/object/public/listing-images/<listing id>/<file name>` (names are in the row's `images` column). Reject or remove the listing if a photo is not acceptable.
- **Cleanup:** deleting a listing removes its photos; replacing or dropping a photo removes the old files. The daily `/api/keepalive` also removes photos of listings that are removed or rejected, or expired more than 14 days ago (at most 20 listings per run).
- **Free-plan numbers:** Storage 1 GB total, 5 GB egress per month. At about 200 KB per full photo plus 40 KB per thumbnail, 10 photos are roughly 2.4 MB per listing, so about 400 full listings fit. Thumbnails keep the board light for visitors on slow phones.
- **Local visual checks without Supabase:** `node scripts/dev-mock.mjs` runs the app on http://localhost:3333 against an in-memory mock Supabase (port 54398) seeded with fake people, profiles (one with a picture, one hiding their name) and sample ads with photos on all four boards. Demo logins: `maryam.demo@example.com`, `reza.demo@example.com`, `sara.demo@example.com`, password `demo-pass-1234` (fake, mock only); sign up with any new address too (no mail is sent: open `http://localhost:54398/__admin/link?email=<address>` and add the returned `hash` to `http://localhost:3333/en/login`). `http://localhost:54398/__admin/set-confirm?on=1` switches the mock to "Confirm email ON"; `/__admin/dump` lists the mails Supabase would have sent. Separate port and a throwaway copy of the project, so your own dev server keeps running. Stop it with `pkill -f scripts/dev-mock.mjs`.
- **Admin area:** admins are made only by editing `profiles.role` in Supabase (after running migration 006); they can reject / remove (or restore) ads after they went live, see users and write news, blog posts and events in Markdown, with one cover image and a priority (urgent = top banner on the home page, featured = lower band); run migration `007-post-priority-cover.sql` for that. See `docs/ADMIN.md`; test with `node scripts/test-admin.mjs`.
- **Tests:** `node scripts/test-market.mjs` (accounts, profile, avatar, boards, privacy, rate limits, SQL checks; starts its own servers) and `node scripts/test-photos.mjs` (photo helpers).

## Photos: things to know

- Photos are cached for a year (`cacheControl` 31536000 in `src/lib/photo-upload.ts`). Deleting a photo does not purge the CDN copy on the free plan, so a removed photo can stay reachable at its old (unguessable) URL for a while. Do not rely on deletion for a privacy takedown; if that matters, lower the cache time (for example 86400).
- After the secrets are set, upload one photo end to end against the real project. If Supabase answers 401 to the signed upload, add the public anon key as an `apikey` header in `putOnce`.
- Cleanup: saving a photo list deletes files the list no longer uses; the nightly keepalive job removes leftovers of abandoned uploads (older than a day), photos of removed/rejected/long-expired listings, and files uploaded late through an old signed link.
