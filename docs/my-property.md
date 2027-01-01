# My Property · ملک من

The account menu opens `/{lang}/my-property`. A static, noindex shell loads only
the signed-in user's data in memory. Keep it separate from ads, public map
features, search, site photos and admin tools. Reuse the village Leaflet map
and pin, browser photo resizing and full-image PhotoFrame.

- One optional, permanent username per Auth user in a separate private table.
  Claim it on the profile or when sharing, without requiring an ad profile.
  Store lowercase Latin letters, digits and underscores, 3–24 characters,
  starting with a letter. Only exact, rate-limited share attempts look up
  another username. Grants refer to user IDs. No directory or contact fields.
- Authenticated POSTs verify the bearer token and use uncached service-role
  requests. Scope writes and exports to the verified owner. Read a recipient's
  records through current grants. The inbox lists titles, owner usernames,
  photo counts and whether there is a pin. Opening a shared record fetches
  its details, coordinates and image names in a separate grant-checked POST.
  Recipients can only view and leave. Return
  the same missing response for absent and inaccessible records. No admin bypass.
  Each edit or deletion must match the revision the owner saw. A conflict keeps
  the draft open. Partial edits preserve omitted fields and update pin coordinates
  together. Signing out or switching users invalidates pending client responses.
  Retrying the same committed username claim succeeds. If a share response
  is interrupted, refresh the actual grants before showing the owner the result.
- Up to 20 properties per owner, 10 photos and 20 recipients per property,
  and 100 incoming shares per user. The title, specifications and details
  accept 100, 500 and 4,000 characters respectively. A pin is optional. The
  existing map services receive requests for the tiles in view. Only the
  browser draws the pin and label. Allow 12 share attempts per user per hour,
  with separate budgets for username claims (8), uploads (60), other writes
  (120) and revocation or leaving (120). The service-only `property_attempt`
  function reserves the IP and user budgets together in the existing rate log.
- Proxy one resized JPEG/WebP (600 KiB maximum) per request to private storage.
  Check access and photo membership before fetching and again before sending bytes.
  Revocation applies to the next request. Already delivered content cannot be
  recalled. Open shared details refresh on focus and every 15 seconds while
  visible. Failed grant checks clear the open record. The list refreshes
  every 45 seconds when it contains shared items.
  No reusable read links. Revoke browser blob URLs on cleanup. Cascade account
  and property deletion, queue file removal transactionally and retry via the
  existing daily keepalive. Remove files immediately on normal app deletes.
  An upload reserves its path in `property_cleanup` before Storage receives
  any bytes. Only attach a file after Storage confirms its exact path.
  Attaching the image cancels that reservation in the database
  transaction. Cleanup waits 15 minutes, past the 10-minute attachment window.
- Owners can print one or all records with photos and coordinates, save PDF
  through the print dialog and download JSON or GeoJSON. JSON includes photo
  counts. GeoJSON includes only pinned properties. Print the selected records
  only after every image loads. Keep private values
  out of URLs, public caches and prerendered output.

## Installation and checks

1. On the existing site database (PostgreSQL 15+, including `public.rate_events`),
   check that row level security is enabled on `storage.objects`. The migration
   rolls back if it is disabled. Run all of `database/migrations/025-my-property.sql`
   in Supabase SQL Editor using the project database administrator role.
   Re-run it if an earlier draft was installed. Before installation the feature
   reports that it is unavailable.
2. Confirm `property-images` is private in Storage. Keep the existing daily
   `/api/keepalive` cron and `CRON_SECRET` enabled. Auth deletion removes rows
   and grants immediately and queues the files for that job.
3. With two test accounts, set usernames on My profile. Add a property, photo
   and pin. Share with the second account, check Shared with me, then revoke
   and refresh the second account. Check print, JSON and GeoJSON as the owner.

Run `node scripts/test-property.mjs` for the route tests against the mock.
`test-property-client.mjs`, `test-property-forms.mjs` and `test-property-export.mjs`
cover client behavior. For optional database and browser checks, see the setup
comments in `scripts/check-property-migration.mjs` and `scripts/check-property-browser.mjs`.
They use temporary packages outside this project. Run the browser check on a
fresh instance of `scripts/dev-mock.mjs` with its sample data.
