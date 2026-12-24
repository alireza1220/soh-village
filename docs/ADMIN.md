# Admin area: how it works and how to use it

An admin is a normal account that you have marked as "admin" in Supabase. Admins get an extra area on the site where they can take down (reject or remove) or restore ads, see all users, and write news, blog posts and events for the main page. Nobody can make themselves an admin from the website.

## 1. Run migration 006 (once)

1. Open Supabase, your project, then **SQL Editor**.
2. Open the file `database/migrations/006-admin-posts.sql`, copy everything, paste it into the editor, and press **Run**.
3. It is safe to run again later. It adds a `role` column to `profiles` (everyone starts as `user`), creates the `posts` table for news / blog / events, and creates the public view that shows only published posts.

## 2. Make someone an admin

The person must first sign up on the site and fill in their profile (name and phone). Then, in Supabase:

**With the mouse**
1. **Table Editor**, table **profiles**.
2. Find their row (look at the names and phone).
3. Change the **role** cell from `user` to `admin`, and save.

**With SQL** (SQL Editor). The `user_id` is the "UID" shown for the person under **Authentication > Users**:

```sql
update public.profiles set role = 'admin' where user_id = 'PASTE-THE-USER-ID-HERE';
```

It works at once. The person does not need to log in again; the next time they open the site they see the admin item.

## 3. Remove an admin

Same place, the other way round: set **role** back to `user`, or run

```sql
update public.profiles set role = 'user' where user_id = 'PASTE-THE-USER-ID-HERE';
```

From that moment the person is refused by every admin function.

## 4. What an admin can do

- **Listings:** see live ads (the default), archived ones, or all ads, search them, filter by section, see who posted each one (name and phone, which the public never sees). Ads are NOT reviewed before they go live; you moderate afterwards. Reject or remove an ad that breaks the rules, or set it back to approved (the first approval sets 30 days; a longer or still-running expiry is never reset). Archived ads are ones the owner hid; you can see and filter them. Remove (the photos are deleted too). Fix typos in an ad. Photos are not edited from here.
- **News, blog and events:** write, edit, publish, unpublish and delete. A post can be a draft first. Events have a date, time and place. Persian and English text are separate; one language is enough.
- **Users:** see everybody who has a profile, with phone, home address, role, verified status and how many ads they have. Search by name or phone, filter verified or not, and switch **Verified seller** on or off per person (section 12). Roles are read only.
- **Overview:** counts of ads by status, users, admins and posts.

## 5. What is NOT possible from the site

- Making someone an admin, or removing an admin. Only you, in Supabase.
- Changing anyone's role in any way, even by sending a tricky request. No part of the site writes the role.
- Seeing passwords or email addresses (those stay inside Supabase Authentication).

## 6. Security model in 8 lines

1. The role lives only in the database column `profiles.role`; the browser is never trusted to say who is an admin.
2. Every admin call checks the login token, then reads the role from the database, every time (a removed admin is locked out immediately).
3. A logged-in person who is not an admin gets "403 forbidden" and no data; no profile at all is also 403.
4. The site's profile routes never write `role`; an extra `role` field in a save request is ignored.
5. The database only accepts `user` or `admin` in that column.
6. The `posts` table is closed to the public (no policies); only the server, using the secret service key, can read or write it.
7. The public sees posts only through the view `public_posts`: published rows, fixed columns, no drafts, no author.
8. Admin calls are rate limited per person and per IP, and the author and publish date of a post are set by the server, never by the browser.

## 7. Writing posts in Markdown

Post text (news, blog, events) is written in Markdown. Cheat sheet:

```
# Big heading        ## Smaller heading
**bold**             *italic*
[link text](https://example.com)
- a bullet           1. a numbered item
> a quote
`code`               a blank line starts a new paragraph
```

NOT allowed: raw HTML (it is shown as plain text, never run) and pictures from other websites. Pictures you upload yourself work inside the text (see section 13) and the post also has its cover (see below). Only `http`, `https`, `mailto` and `tel` links work. Persian and English texts are written separately; one language is enough.

## 8. Priority: urgent vs featured

Any post (news, blog or event) has a priority, each with its own icon:

- **Normal:** only in the news list.
- **Featured** (star icon): second priority. Shown lower on the home page as a highlighted band (Black Friday or Nowruz offers, a blog post worth reading).
- **Urgent** (warning-triangle icon): main news. Shown as a banner at the very top of the home page (a flood, an emergency). Use it rarely and switch it back to Normal when it is over.

Only published posts show on the site. Drafts never do, whatever their priority.

## 9. Cover image

Each post can have one cover image. The editor resizes it in the browser (1280 px and a 400 px thumbnail, webp or jpeg, at most 600 KB / 150 KB) and uploads it to the public bucket `post-images` with a signed link that only admins can get. Saving the post then attaches it. Replacing or removing the cover, or deleting the post, deletes the old files too. Only admins can upload there.

## 10. Run migration 007 (once)

Same steps as migration 006, with `database/migrations/007-post-priority-cover.sql`, AFTER 006 and BEFORE deploying this version. It adds `posts.priority` and `posts.cover`, creates the `post-images` bucket (public, 600 KB, webp/jpeg only) and adds both columns to the `public_posts` view. Safe to run again.

## 11. Checking it works

`node scripts/test-admin.mjs` runs the whole admin area against a fake Supabase (takes 1-2 minutes, starts its own servers on ports 3224 and 54397). The mock lives in `scripts/mock-supabase.mjs`.

## 12. Verified sellers, addresses and phone numbers (migration 008)

**Run `database/migrations/008-address-verified-contact.sql` once** (Supabase, SQL Editor), AFTER 007 and BEFORE deploying this version. Safe to run again. It adds `profiles.address`, `profiles.verified` and `profiles.verified_at`, makes the public view stop carrying phone numbers, and adds `poster_verified` to it.

**Rules the site now follows**
- Posting needs a complete profile: first name, family name, **phone and home address**. Nobody can post without them.
- The **address is never shown to the public**. It is stored only in `profiles`, never copied to an ad, and only the admin Users tab returns it. Use it to drive by and check the person is real.
- The **phone is not on the ad**. A visitor taps "Show phone" and the site fetches the poster's current profile phone (changing the phone in the profile changes it for every ad). No phone, no way to contact: that is why it is mandatory.
- Email addresses are not shown anywhere.

**How to verify a seller**
1. Visit the person, check them.
2. Open the admin page, **Users** tab, find them (search by name or phone, or filter on not verified), and switch **Verified seller** on.
3. Their ads now show a "Verified seller" badge, even if they hide their name. Switch it off the same way. The date is kept in `verified_at`.
Only admins can change `verified` (the profile routes never write it, and an extra `verified` field in a request is ignored). The owner can also set it in Supabase, Table Editor, `profiles.verified`.

**Existing users:** profiles made before migration 008 have no address. They keep their login, can read their profile and delete ads, but cannot post, edit or renew an ad until they add an address on the profile page (the site sends them there). Their existing ads stay public.

**Limit to know:** "Show phone" limits copying (one tap per ad, a per-IP rate limit of 300 per hour), but it cannot fully prevent it: anyone who taps can write the number down, and a determined person with many IP addresses can collect numbers slowly.

## 13. Pictures and captions (migration 010)

**Run `database/migrations/010-post-images-playground.sql` once** (Supabase, SQL Editor), AFTER 009 and BEFORE deploying this version. Safe to run again. It adds the cover caption columns, the playground tables and the private bucket `playground-images`.

- **Cover caption:** when a post has a cover, two small boxes (Persian, English) appear under it in the editor. The caption shows under the cover on the news page.
- **Pictures inside the text:** save the post once, then press **Add image** under the text box. The picture is shrunk in the browser (1280 px, under 600 KB, location data removed) and uploaded. Pick it, write a **caption** (shown under the picture, in that text's language; it may stay empty) and press **Put in text**. In the text it looks like `![caption](img:abc123def456.webp)`; you can move or delete that line like any other. Each language has its own text, so each has its own captions. Up to 40 pictures per post. Pictures no longer mentioned in either text are removed automatically about a day after the text is saved.

## 14. Playground (admin-only draft pages)

The **Playground** tab is for writing a whole page that is only for review. Nothing is published, and nobody but admins can see it (the tables are server-only and the pictures sit in a private bucket that only gives admins short-lived links).

1. **New page:** give it a title and the text language (Persian = right-to-left), press **Create page**.
2. **Edit:** write in Markdown, add pictures with captions exactly as in posts (up to 40 per page), press **Save**.
3. **Review:** the rendered page next to the comments. Any admin can write a comment, optionally **quoting** a part of the page (select it, then press "Quote the selected text"), mark a comment **resolved** and delete it. **Refresh** loads comments other admins just wrote.
4. Deleting a page deletes its comments and pictures.

The same actions are available with the API key (see `docs/ADMIN-API.md`); comments made that way are named "API".

## 15. Photos on ads

In the **Ads** tab every ad (except removed ones) has **Add photos** and a × on each photo. Admins can add photos to any poster's ad, or remove one that should not be there. Photos are shrunk in the browser like everywhere else, up to 10 per ad; removing a photo deletes its files. No migration is needed.

## 16. Site photos: fill the "photo needed" boxes, add extra photos, gallery (migration 011)

**Run `database/migrations/011-site-photos.sql` once** (Supabase, SQL Editor), AFTER 010 and BEFORE deploying this version. Safe to run again. It creates `site_photos`, the public view `public_site_photos` and the public bucket `site-photos` (600 KB, webp/jpeg).

When you are logged in as an admin, every section page (for example Tourism) shows upload forms in its Photos band:
- **A "photo needed" box** has "Upload a photo for this box (admin)". After the upload the box turns into the photo (up to 20 photos per box), with its caption and credit.
- **"Add another photo (admin)"** at the end adds an extra photo to the section (up to 600 per section).
- Fill in the photographer or owner (required, remembered for next time), the licence ("Used with permission" by default), optional Persian and English captions, and tick that you may publish the photo (only photos Al or the family own or have permission to publish; ask before showing people, especially children).
- Each uploaded photo has **Edit caption and credit** (captions, photographer, licence) and **Remove photo** for admins (removing deletes the photo and its file; to change the picture itself, remove it and upload again).
- Uploaded photos also appear in the **gallery** (/photos) under their section, with a lightbox, and the box leaves the "photos we need" list.
- Visitors see the same photos with the credit line. The photos written in the code (`src/lib/photos.ts`) keep working unchanged.
- API: `POST /api/admin/site-photos` with `sign`, `create`, `update`, `delete` (see `src/lib/site-photos.ts`).

## 17. Removing a profile picture (moderation)

In the **Users** tab, a person who has a profile picture shows it next to their name with **Remove profile picture**. It clears the picture from their profile and from their ads and deletes the files; nothing else on the profile changes, and they can upload a new one. Admins cannot upload a picture for someone else. API: `{"action":"remove_avatar","userId":"<uuid>"}` on `/api/admin/users`. No migration is needed.

## 18. Longer captions for site photos (migration 012)

**Run `database/migrations/012-site-photo-captions.sql` once** (Supabase, SQL Editor), AFTER 011 and BEFORE deploying this version. Safe to run again.

Captions of photos uploaded from section pages (the "photo needed" boxes and extra photos) are now text boxes: several lines, up to 20,000 characters, with **Markdown** (`**bold**`, `*italic*`, `- list`, `[link](https://...)`; no raw HTML). They show formatted on the section page, in the gallery and in the enlarged photo. The photos written in the code and the cover / in-text captions of posts are unchanged.

## 19. Several photos for one event (migration 013) and list markers

**Run `database/migrations/013-site-photo-sets.sql` once** (Supabase, SQL Editor), AFTER 012 and BEFORE deploying this version. Safe to run again. It adds `site_photos.group_id` and exposes it in the public view.

- In the upload form you can now **choose several photos at once** (different angles of the same event). They become one **set**: one card on the section page with one caption and credit, shown as a slider (section 25) to move between the angles. In the **gallery** each photo is still its own tile (with the same caption).
- Under a card, **"Add more photos of this event (admin)"** adds angles later; the new photos take the set's caption, credit and licence. **"Edit caption and credit"** changes the whole set. **"Remove this photo"** removes only the photo being shown; the others stay together.
- Limits are unchanged: 20 photos per box and 600 per section (each angle counts).
- Markdown lists now show their markers everywhere on the site (bullets for `-` lists, numbers for `1.` lists; Persian digits on Persian pages). Before, the base styles hid them.

## 20. Photos and notes on every place card, new places, Food and fruits (migration 014)

**Run `database/migrations/014-site-places.sql` once** (Supabase, SQL Editor), AFTER 013 and BEFORE deploying this version. Safe to run again. It adds `site_photos.place_key`, the table `site_places` and the public views.

Logged in as an admin, on every section page (Tourism, History, Traditions, Food and fruits, ...):
- **Every place card** (the cards written in the code, such as "Imamzadeh Yusuf") has **"Add photos with an explanation (admin)"** at its bottom. Choose one or several photos (angles), write the caption in each language (several lines, Markdown), the credit and licence. The photos show inside that card as one set (a slider); each photo is also a separate tile in the gallery.
- **"Add a place (admin)"** at the end of the page creates a new card: Persian and English name, description (several lines, Markdown), a label (reported / unverified / from family) and a source. It looks like the other cards. Each added place has **Edit** and **Delete this place** (delete also removes its photos), and its own "Add photos with an explanation".
- The new section **Food and fruits** (غذا و میوه‌ها, under Explore) works the same way: add each dish or fruit as a place with photos. It starts with the existing "Local foods and games" card.
- Limits: 20 photos per card, 600 photos and 100 added places per section.
- Photos attached to a card are shown in that card, not in the page's Photos band; they appear in the gallery.
- Only admins add and change these; visitors see the result. (A way for the public to send material for review is a separate feature.)

## 21. Contact us and the Requests tab (migration 015)

**Run `database/migrations/015-contact-requests.sql` once** (Supabase, SQL Editor), AFTER 014 and BEFORE deploying this version. Safe to run again. It creates the private table `contact_requests`.

- Visitors write to you from **Contact us** (Explore > Guide menu and the footer, `/fa/contact`). They choose a topic, give a name, an email or a phone number (at least one) and a message of up to 2000 characters. If they are logged in, their name and email are filled in.
- Every request is **saved** and shows in the **Requests** tab (new ones first; the Overview tab also counts the new ones with a button). For each request you can mark it **New / Read / Done**, write a private **note**, **delete** it, and search.
- An **email** is also sent to the address(es) in `CONTACT_NOTIFY_EMAIL`, through the same SMTP account the login emails use (set up in `docs/ENV-VARIABLES.md` section 7). The visitor's email is the Reply-To, so you can answer from your mail app. Email is optional: until the mail settings exist in Vercel nothing about email is shown and requests only appear in the Requests tab. If the settings exist but sending failed (wrong password, the mail service was down), the request says so and has **"Send the email again"**.
- Spam: a hidden field that bots fill (those requests are dropped), and at most 10 requests an hour from one network address (6 per logged-in user).
- The messages are private: only admins can read them, and the table cannot be read with the public key. Delete requests you no longer need.

## 22. Instagram: three pages behind one icon

The Instagram icon (header bar, mobile menu and footer) opens a small menu of three pages: @soh_village, @soh_nature and @nature_soh. Facebook and Telegram stay plain links. The list is in `src/lib/social.ts` (`accounts`); add or remove a page there.

## 23. The Forum (migration 016)

**Run `database/migrations/016-forum.sql` once** (Supabase, SQL Editor), AFTER 015 and BEFORE deploying this version. Safe to run again. It creates the forum tables (private, server only) and two public views.

- **Everyone** can read the forum (`/fa/forum`, `/en/forum`; Explore menu). **Only members** (anyone logged in; no phone or address needed) can **start a conversation**, **comment** and **like / dislike** (pressing the same button again takes the vote back; changing it replaces it). Visitors see the counts and, where they press, are sent to log in and then come back.
- A conversation has a topic (question, discussion, suggestion, about the village, other), a title (150 characters) and a Markdown text (50,000); comments are up to 2000. No pictures and no HTML. Every conversation has its own link (`/fa/forum#t=<id>`).
- **Names:** the author's first name is shown, unless they chose to hide their name on ads (profile setting); then it says "A member". Admins see the full name in the Forum tab. The author's own comments and conversations have a "delete my ..." link (it hides them; you can restore).
- **Limits** (against spam): 10 new conversations per member per day, 20 posts per member per hour, votes are generous.
- **Moderation, in the Forum tab:** search all conversations (removed ones too); **Remove / Restore** (hidden from everyone but you), **Pin** (stays at the top), **Lock comments** (votes still work), **Delete for good** (with comments and votes), and per comment Remove / Restore / Delete. There is no reporting button for members yet: you find things by reading the forum.
- Not in this version: editing a post after sending, replies to a comment (comments are one flat list), notifications.

## 24. Longer texts, 20 photos, one photo at a time

**Run `database/migrations/017-bigger-limits.sql` once** (Supabase > SQL Editor). Until then, texts and ad photos over the old limits are refused by the database.

| What | Limit |
|---|---|
| Photos per card, per box, per ad | 20 |
| Photo caption | 20,000 |
| News / blog / event text (per language) | 100,000 |
| Added place text (per language) | 50,000 |
| Forum conversation / comment | 50,000 / 10,000 |
| Playground page / comment | 200,000 / 10,000 |
| Contact message, ad details | 10,000 |

- **Removing one photo** ("Remove only this photo") removes just that photo. "Delete the whole card" is a separate, marked area under an added place.
- **Editing a photo's caption** changes only that photo. Tick "Apply the same to all photos of this event" to change them all.
- **Images in a post's text:** "Put in text" and "Remove only this image" also do the same in the other language's text (untick to change one only).
- A caption or place text written in one language shows on both the Farsi and the English page. Long ones start folded with "Show more".

## 25. One photo frame, the slider, and any photo size

No migration is needed. Stored files are **never cropped**.

- **One frame everywhere:** every uploaded photo is shown in the same 4:3 frame with the whole photo visible; a blurred copy of the same photo fills the empty sides (no extra download). This covers section and place cards, the gallery and its enlarged view, market cards and ads, home previews, news covers and thumbnails, pictures in post and playground texts, and the previews in the forms. Avatars, page banners, the home slideshow and home tiles are unchanged. The zoomed view of an ad photo shows the whole photo on a dark screen. News covers and pictures in texts have the same kind of **Enlarge** button, so a tall poster or screenshot can still be read.
- **Slider:** several photos of one event or one ad swipe like Instagram, with arrows (mouse and keyboard), dots and a "2 / 5" counter. The caption, the edit form and **Remove only this photo** always belong to the photo on screen; after removing one, its neighbour shows.
- **Pictures in a row in a text** (with no words between them) become one slider. Put a sentence between two pictures to keep them apart.
- **Sizes:** any shape uploads; large photos are shrunk (long edge 1280 px) keeping their shape, small ones are never enlarged. Limits: 100 MB and about 270 megapixels per original. A file that cannot be opened is named in the error and the other photos still upload. iPhone HEIC photos open in Safari; other browsers usually cannot open them (save as JPG).
