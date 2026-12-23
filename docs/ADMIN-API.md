# Admin API (static key)

Scripts and scheduled jobs can call every `/api/admin/*` endpoint with one static key instead of a login.
The key is the environment variable `ADMIN_API_KEY` (24+ characters). Whoever holds it is an admin: keep it private.

## Set it up
1. Make a key: `openssl rand -base64 32`
2. Vercel > the project > Settings > Environment Variables > add `ADMIN_API_KEY` (Production, Sensitive), then redeploy.
3. Put the same value in the place that calls the API (never in the repo, never in chat).

To change or revoke it: set a new value in Vercel and redeploy. Without the variable (or shorter than 24 characters) the key does nothing.

## Calling
Every endpoint is `POST`, JSON body, header `Authorization: Bearer <ADMIN_API_KEY>`.

```bash
curl -s https://www.soh-village.site/api/admin/overview -X POST \
  -H "Authorization: Bearer $ADMIN_API_KEY" -H "Content-Type: application/json" -d '{}'
```

| Endpoint | Body | Does |
|---|---|---|
| `/api/admin/overview` | `{}` | counts of ads per status, users, admins, posts, drafts |
| `/api/admin/posts` | `{"action":"list","kind":"blog","published":false}` | list news / blog / events (drafts too) |
| | `{"action":"create","fields":{...}}` | create a post (draft unless `published: true`); `authorId` stays empty for key calls |
| | `{"action":"update","id":"<uuid>","fields":{...}}` | edit, publish (`published: true`), set `priority` |
| | `{"action":"delete","id":"<uuid>"}` | delete a post and its cover |
| | `{"action":"cover_sign","id":"<uuid>","ext":"webp"}` | signed upload URLs for a cover image, then `update` with `fields.cover` |
| | `{"action":"image_sign","id":"<uuid>","ext":"webp"}` | one signed upload URL for a picture inside the text (max 40 per post); put `![caption](img:<name>)` in `bodyFa` / `bodyEn` |
| | `{"action":"image_list","id":"<uuid>"}` | file names of the pictures stored for the post's text |
| `/api/admin/listings` | `{"action":"list","status":"approved","q":"text"}` | list ads (status: pending, approved, archived, rejected, removed, all) |
| | `{"action":"set_status","id":"<uuid>","status":"removed"}` | take an ad down (or restore it) |
| | `{"action":"update","id":"<uuid>","fields":{...}}` | fix an ad's text; `fields.images` (ordered photo names) adds or removes photos |
| | `{"action":"image_sign","id":"<uuid>","items":[{"ext":"webp"}]}` | signed upload URLs (full + thumb) for new photos of any ad that is not removed (max 20 per ad) |
| `/api/admin/playground` | `{"action":"list"}` | admin-only draft pages with comment counts |
| | `{"action":"get","id":"<uuid>"}` | one page, its comments and signed (1 hour) picture addresses |
| | `{"action":"create","fields":{"title":"..","body":"..","lang":"fa"}}` | new page (`lang` is `fa` or `en`) |
| | `{"action":"update","id":"<uuid>","fields":{...}}` | edit title, body or lang |
| | `{"action":"delete","id":"<uuid>"}` | delete a page with its comments and pictures |
| | `{"action":"image_sign","id":"<uuid>","ext":"webp"}` | signed upload URL for a picture (max 40 per page) |
| | `{"action":"comment_add","id":"<uuid>","body":"..","quote":".."}` | comment (named "API" when the key is used) |
| | `{"action":"comment_resolve","commentId":"<uuid>","resolved":true}` / `{"action":"comment_delete","commentId":"<uuid>"}` | resolve or delete a comment |
| `/api/admin/site-photos` | `{"action":"sign","section":"tourism","ext":"webp"}` | signed upload URL for a section photo (`section` is `village` or a section slug) |
| | `{"action":"create","section":"tourism","shotId":"golileh","fields":{"file":"<name>","width":1280,"height":720,"credit":"..","captionFa":"..","captionEn":"..","license":".."}}` | publish the uploaded file; `shotId` (optional) fills a "photo needed" box |
| | `{"action":"update","id":"<uuid>","fields":{...}}` / `{"action":"delete","id":"<uuid>"}` | edit captions, credit, licence / remove photo and file |
| | `{"action":"create","section":"tourism","placeKey":"tourism/imamzadeh-yusuf",...}` | put the photo on a place card: `placeKey` is `<section>/<title slug>` for cards in the code or `p:<place id>` for added places (instead of `shotId`) |
| `/api/admin/site-places` | `{"action":"create","section":"food","fields":{"titleFa":"..","titleEn":"..","textFa":"..","textEn":"..","status":"reported","source":".."}}` | add a place (card) to a section; texts are Markdown |
| | `{"action":"update","id":"<uuid>","fields":{...}}` / `{"action":"delete","id":"<uuid>"}` | edit / delete a place (delete also removes its photos) |
| `/api/admin/requests` | `{"action":"list","status":"new","q":"text"}` | the Contact us requests (status `new` / `read` / `done` / `all`) |
| | `{"action":"set_status","id":"<uuid>","status":"read"}` / `{"action":"set_note","id":"<uuid>","note":".."}` | mark a request, write your note |
| | `{"action":"resend","id":"<uuid>"}` / `{"action":"delete","id":"<uuid>"}` | try the notification email again / delete the request |
| `/api/admin/forum` | `{"action":"list","status":"all","q":"text"}` | forum conversations with author names and comment counts (removed ones too) |
| | `{"action":"set_thread","id":"<uuid>","fields":{"status":"removed","pinned":true,"locked":true}}` | remove / restore, pin, lock a conversation |
| | `{"action":"list_comments","threadId":"<uuid>"}` / `{"action":"set_comment","id":"<uuid>","status":"removed"}` | all comments of a conversation / remove or restore one |
| | `{"action":"delete_thread","id":"<uuid>"}` / `{"action":"delete_comment","id":"<uuid>"}` | delete for good (with comments and votes) |
| `/api/admin/users` | `{"action":"list","q":"name","verified":false}` | list users (with private address) |
| | `{"action":"remove_avatar","userId":"<uuid>"}` | remove a profile picture (moderation) |
| | `{"action":"set_verified","userId":"<uuid>","verified":true}` | verified-seller badge on / off |

Post `fields`: `kind` (`news` | `blog` | `event`), `titleFa`, `titleEn`, `bodyFa`, `bodyEn` (Markdown), `priority` (`normal` | `featured` | `urgent`),
`published`, `coverCaptionFa` / `coverCaptionEn` (up to 1000 characters), and for events `eventAt` (ISO date), `placeFa`, `placeEn`.
Pictures: `image_sign` returns `{ name, upload: { url, method: "PUT" } }`; send the file as a multipart PUT (field `""`, plus `cacheControl`), webp or jpeg, at most 600 KB. Full contract: `src/lib/admin-types.ts`.

Roles (making someone an admin) are still changed only in Supabase.
