# Environment variables and settings: where each lives and how to get it

Written 24 Nov 2026 for the repo `alireza1220/soh-village` (Next.js 16 on Vercel, Supabase for the database). It covers the site's environment variables and the settings in Supabase, GitHub and the domain registrar. Each row says exactly where to click, so a person or an automated agent can follow it without guessing.

Rules that apply to every row:
- A value is **public** only if it starts with `NEXT_PUBLIC_`. Those are copied into the website's browser code. Everything else is **secret**, server-only.
- Never paste a secret into chat, an issue, a commit, a screenshot or a file inside the repo. `.env.local` is ignored by git (`.gitignore` has `.env*` and `!.env.example`).
- Dashboard labels change over time. Where a label may read differently, both are given. The project address (`<REF>`) method for the URL works even if the labels move.

---

## 1. At a glance: which variable goes where

| Variable | Public or secret | Vercel (Production + Preview) | Local `.env.local` | GitHub | Supabase | Needed for |
|---|---|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | public | **Yes** | Optional | No | It is Supabase's own value | The four boards, login, profile pictures |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public (the publishable key) | **Yes** | Optional | No | It is Supabase's own value | Reading approved listings, login (password and email link) |
| `SUPABASE_SERVICE_ROLE_KEY` | **secret** (the secret key) | **Yes, Sensitive** | Only if you test against the real database | No | It is Supabase's own value | Saving, editing and deleting listings, profiles and avatars (server only) |
| `IP_HASH_SALT` | **secret** | **Yes, Sensitive** | Optional (dev default exists) | No | No | Spam limits (hashed IPs) |
| `MANAGE_CODE_SALT` | *retired* | Not needed: **delete it** | Not needed | No | No | Nothing (manage codes no longer exist) |
| `CRON_SECRET` | **secret** | **Yes, Sensitive, Production** | Only to test the keep-alive route by hand | No | No | The daily keep-alive job that stops Supabase pausing |
| `ADMIN_API_KEY` | **secret** | Optional, Sensitive, Production | Only when calling the API by hand | No | No | Static key that lets scripts call `/api/admin/*` as an admin (see docs/ADMIN-API.md) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` | private | Optional, Production | No | No | No | The SAME email account the login emails use in Supabase, used for the Contact us notification (section 7) |
| `SMTP_PASS` | **secret** | Optional, Sensitive, Production | No | No | No | That account's SMTP password or key (section 7) |
| `RESEND_API_KEY` | **secret** | Optional, Sensitive, Production | No | No | No | Alternative to SMTP: Resend's API (section 7). Not needed if SMTP is set |
| `CONTACT_NOTIFY_EMAIL` | private (not public) | Optional, Production | No | No | No | The address(es) that get that email; comma separated (section 7) |
| `CONTACT_FROM_EMAIL` | private | Optional | No | No | No | The "from" of that email; default `Soh Village <onboarding@resend.dev>` (section 7) |

### Optional donations

Donations are paused. **No new values are required.** In Preview and Production, leave `SOH_DONATIONS_ENABLED` and `SOH_SMS_ENABLED` unset or set both to `0`. Rebuild and redeploy after changes. The [donation guide](DONATIONS.md#configuration-after-approval) lists future requirements for `SOH_DONATION_COORDINATOR_ID`, `SOH_SMS_CODE_SECRET`, `KAVENEGAR_API_KEY`, `KAVENEGAR_CODE_TEMPLATE` and `KAVENEGAR_ALERT_TEMPLATE`. Keep `SOH_DONATION_DEMO` local. No bank or ZarinPal settings are used.

### Other settings

Sections 4 to 6 cover the following settings outside environment variables.

| Setting | Where | Needed for |
|---|---|---|
| Site URL and redirect URLs (four exact addresses) | Supabase → Authentication → URL Configuration | Login, sign-up confirmation, password reset |
| Email provider on, minimum password length 8, Confirm email on/off, custom SMTP, email templates | Supabase → Authentication | Password and email-link login that actually works and sends mail |
| Database tables (run `database/migrations/005-accounts-boards.sql`, or `database/supabase-listings.sql` on a new project) | Supabase → SQL Editor | Everything that stores listings, profiles and avatars |
| Domain `soh-village.site` and its DNS records | Vercel → Settings → Domains, and your domain registrar | The live address |
| GitHub | Nothing to set (see section 5) | |

---

## 2. Master table: every variable with exact retrieval steps

Use the numbered steps literally. "Click X" means the visible text or icon named X.

| # | Variable | What it does | Secret? | Set it in | How to get the value (exact steps) |
|---|---|---|---|---|---|
| 1 | `NEXT_PUBLIC_SUPABASE_URL` | The web address of your Supabase project. The website calls it for listings and login. | No (public) | Vercel (Production and Preview). Local optional. | 1. Open https://supabase.com/dashboard and sign in.<br>2. Click the project named **soh-village** in the project list.<br>3. Read your browser's address bar. It looks like `https://supabase.com/dashboard/project/abcdefghijklmnopqrst`. The last part (`abcdefghijklmnopqrst`, about 20 lowercase letters) is the **project reference**, written `<REF>` below.<br>4. The value is `https://<REF>.supabase.co`. No trailing slash. Nothing after `.co`.<br>5. Cross-check: click the gear icon **Project Settings** at the bottom of the left sidebar, then **Data API** (older dashboards: **API**). The field **Project URL** (or **API URL**) must show exactly the same address. |
| 2 | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | The browser-safe key. The name says "anon" for historical reasons. In a new project it is the **publishable key**. | No (public by design) | Vercel (Production and Preview). Local optional. | 1. Open https://supabase.com/dashboard and click the **soh-village** project.<br>2. Click the gear icon **Project Settings** in the left sidebar.<br>3. Click **API Keys**.<br>4. On the tab **Publishable and secret API keys**, find the row **Publishable key** (name `default`). Click the copy icon. The value starts with `sb_publishable_`.<br>5. If your dashboard only offers the older keys, click the tab **Legacy anon, service_role API keys** and copy **anon** (public). It starts with `eyJ`. Either kind works; the code handles both.<br>6. Paste into Vercel as the value of `NEXT_PUBLIC_SUPABASE_ANON_KEY`. |
| 3 | `SUPABASE_SERVICE_ROLE_KEY` | The key that can read and write the locked `listings`, `profiles` and `rate_events` tables and the storage buckets. Used only by the server routes (`/api/listings`, `/api/listings/images`, `/api/my/listings`, `/api/profile`, `/api/keepalive`). The name says "service role" for historical reasons. In a new project it is the **secret key**. | **Yes** | Vercel (Production and Preview, **Sensitive**). Local only if you test against the real database. | 1. Open https://supabase.com/dashboard and click the **soh-village** project.<br>2. Gear icon **Project Settings** → **API Keys**.<br>3. On the tab **Publishable and secret API keys**, find the section **Secret keys**, the row named `default`.<br>4. Click the eye (**Reveal**) icon, then the copy icon. The value starts with `sb_secret_`.<br>5. Older dashboards: tab **Legacy anon, service_role API keys** → **service_role** (secret) → **Reveal** → copy (starts with `eyJ`).<br>6. Paste straight into Vercel; never into chat, a file in the repo or a variable starting with `NEXT_PUBLIC_`.<br>7. To rotate it later: **API Keys** → **Secret keys** → create a new key, put it in Vercel, redeploy, then delete the old key. |
| 4 | `IP_HASH_SALT` | Random text mixed into people's IP addresses before the spam limiter stores them, so the stored value cannot be reversed. At least 32 characters in production or every write route answers `503 not_configured`. | **Yes** | Vercel (Production and Preview, **Sensitive**). Local optional (a dev default exists). | You make it yourself; nothing to look up.<br>1. Open **Terminal** on your Mac.<br>2. Run `openssl rand -base64 32 \| pbcopy`. This copies a fresh 44-character random value to the clipboard and prints nothing.<br>3. In Vercel's value field, paste with Cmd+V.<br>4. Save the same value in your password manager under "soh-village IP_HASH_SALT" (Vercel will not show Sensitive values again).<br>5. If you lose it, run step 2 again and replace it: nothing breaks. |
| 5 | `MANAGE_CODE_SALT` | **Retired.** It used to hash the manage codes. Manage codes no longer exist, nothing reads this variable, and a missing or short value no longer causes a 503. | No longer applies | Nowhere | If it is still set in Vercel: Settings → Environment Variables → the row **MANAGE_CODE_SALT** → **⋯** → **Remove**, then redeploy. Nothing breaks if you leave it. |
| 6 | `CRON_SECRET` | Proves that a call to `/api/keepalive` really comes from Vercel's daily cron job (`vercel.json`, 06:00 UTC). The job keeps the free Supabase project from pausing after a week of inactivity. Without it the route answers `401`. | **Yes** | Vercel (**Production**, Sensitive). Local only to test the route by hand. | Same method, a third different value.<br>1. Terminal: `openssl rand -base64 32 \| pbcopy`.<br>2. Paste into Vercel as `CRON_SECRET` (Production ticked).<br>3. Vercel then sends `Authorization: Bearer <CRON_SECRET>` automatically on every scheduled call. You never type it elsewhere.<br>4. Check it works after the next deploy: Vercel → project → **Settings** → **Cron Jobs** → the `/api/keepalive` row → **Run**. Expect a 200 response. |

Variable #5 is kept in the table only so the numbers stay the same and you recognise it in Vercel.

Automatic values you do **not** set: `NODE_ENV` (Next.js sets it: `development` locally, `production` on Vercel including previews) and `MOCK_PORT` / `PORT` / `MOCK_SEED` (only used by the test mock `scripts/mock-supabase.mjs`).

---

## 3. How to put the values where they belong

### 3a. Vercel (the live site)
1. Open https://vercel.com/dashboard and sign in. If you belong to more than one team, choose the right one in the top-left selector.
2. Click the project **soh-village**.
3. Click the **Settings** tab, then **Environment Variables** in the left menu.
4. In the **Create new** form, for each variable in section 2:
   1. **Key**: type the name exactly as written (case-sensitive).
   2. **Value**: paste the value.
   3. **Environments**: tick **Production** and **Preview**. Leave **Development** unticked for secrets (Sensitive values cannot be used in Development). For `CRON_SECRET`, **Production** is enough.
   4. Turn on **Sensitive** for #3, #4 and #6. Leave it off for #1 and #2 (they are public).
   5. Click **Save**.
5. Click the **Deployments** tab, open the **⋯** menu on the latest row and click **Redeploy**, then confirm. The two `NEXT_PUBLIC_` values are baked into the site while it builds, so they only take effect on a new build.
6. Preview deployments (pull requests and branches) also run with `NODE_ENV=production`. That is why `IP_HASH_SALT` must be ticked for **Preview** too, or previews answer `503 not_configured` when you post.

Command-line alternative (needs Node): `npm i -g vercel`, `vercel login`, in the repo folder run `vercel link`, then for each variable `vercel env add NAME production` (and again with `preview`) and paste the value when asked; add `--sensitive` for secrets. Redeploy with `vercel --prod` or from the dashboard.

### 3b. Local (your computer)
Local values are optional. With none set, the boards show only the built-in text and the log-in and post forms say "not available yet"; `node scripts/test-market.mjs` supplies its own fake values, and `node scripts/dev-mock.mjs` runs the whole app against a fake in-memory Supabase with demo accounts.
1. In Terminal: `cd ~/code/alireza1220/soh-village`.
2. `cp .env.example .env.local`.
3. Open it: `open -e .env.local`. Replace each `your-...` placeholder with the real value from section 2. For a safer setup, leave the secrets empty and only set #1 and #2.
4. Restart the dev server (`npm run dev`) so it reloads the file.
5. Never commit `.env.local`. Check with `git status`: it must not appear.
6. `vercel env pull .env.local` can fill the file from Vercel, but Sensitive values are not returned, so it only gives you the public ones.

### 3c. GitHub
Nothing to set. Deployments run through Vercel's GitHub connection, which stores no secrets in GitHub, and the repo has no GitHub Actions workflows (`.github/` does not exist). If you add Actions later, the tests need no real keys (they use fake values). Because the repo is public, GitHub's secret scanning and push protection are on by default and will warn you if a key is ever committed. If that happens, rotate that key at once (section 2, row 3).

---

## 4. Settings in Supabase (not environment variables)

Open https://supabase.com/dashboard → project **soh-village** for all of these.

| Setting | Exact steps | Value |
|---|---|---|
| Database tables | Left sidebar **SQL Editor** → **New query** → paste the whole file `database/migrations/005-accounts-boards.sql` (existing project) or `database/supabase-listings.sql` (new project) → **Run**. Then **Table Editor**: you should see `listings`, `profiles` and `rate_events`; **Storage** shows the public buckets `listing-images` and `avatars`. **Run it BEFORE deploying the new site version** (it drops the old `manage_hash` and `poster_name` columns). | The file contents (safe to run again) |
| Site URL | **Authentication** → **URL Configuration** → **Site URL** → type the address → **Save changes**. | `https://soh-village.site` |
| Redirect URLs | Same page → **Redirect URLs** → **Add URL** for each → **Save**. | `https://soh-village.site/fa/login`, `https://soh-village.site/en/login`, `https://soh-village.site/fa/reset-password` and `https://soh-village.site/en/reset-password`. If you also serve `www`, add the same four with `https://www.`. No query strings. Do not add a bare `*.vercel.app` wildcard. For a preview deployment add its exact address from Vercel, only while you test it. |
| Email sign-in on, password length | **Authentication** → **Sign In / Providers** (older: **Providers**) → **Email** → switch **Enable Email provider** on. Keep **Allow new users to sign up** on. Set **Minimum password length** to `8` (the site's form also requires 8). | On, 8 |
| Confirm email | Same page → **Confirm email**. ON = people must click a mail before their first password login (needs working custom SMTP); OFF = the account works at once. See the trade-off in `docs/LOGIN-SETUP.md`, section 3. | ON once custom SMTP works; OFF until then |
| Real email sending (custom SMTP) | **Authentication** → **Emails** (older: **Settings**) → **SMTP Settings** → switch **Enable Custom SMTP** on → fill **Sender email**, **Sender name**, **Host**, **Port number**, **Username**, **Password** → **Save**. Without this Supabase's built-in sender is rate-limited to a handful of emails an hour and is not meant for real use. | Values come from your mail provider: see the next table |
| Email templates | **Authentication** → **Emails** → **Templates** → **Confirm signup**, **Magic Link** and **Reset Password** → paste the Persian and English text from `docs/LOGIN-SETUP.md` (section 6) → **Save**. | Text from the docs |
| Database password | Only for direct database tools; the website does not use it. It was chosen when you created the project. To reset: **Project Settings** → **Database** → **Reset database password**. Store it in a password manager. | Never in the repo or Vercel |

### Getting the SMTP values (pick one provider)

| Provider | Exact steps | Values for Supabase |
|---|---|---|
| Resend (resend.com) | 1. Sign in at https://resend.com.<br>2. **Domains** → **Add Domain** → `soh-village.site` → add the DNS records Resend shows (SPF and DKIM) at your domain registrar → **Verify**.<br>3. **API Keys** → **Create API Key** → name `supabase-smtp`, permission **Sending access**, domain `soh-village.site` → **Add** → copy the key now (`re_...`); it is shown once.<br>4. In Supabase enter: | Host `smtp.resend.com`, port `465`, username `resend`, password = the API key, sender e.g. `no-reply@soh-village.site`. (Check Resend's SMTP page if any of these have changed.) |
| Brevo (brevo.com) | 1. Sign in at https://app.brevo.com.<br>2. Open your account menu → **SMTP & API** → tab **SMTP** → note the **Login**, then **Generate a new SMTP key** and copy it.<br>3. **Senders, Domains & Dedicated IPs** → add and verify your sender address or domain.<br>4. In Supabase enter: | Host `smtp-relay.brevo.com`, port `587`, username = your Brevo SMTP login, password = the SMTP key, sender = the verified sender. |

---

## 5. Settings at the domain registrar (`soh-village.site`)
1. In Vercel: project → **Settings** → **Domains** → **Add** → `soh-village.site` (and `www.soh-village.site` if you want it).
2. Vercel shows the DNS records it needs. Use exactly what it shows (typically an **A** record for the bare domain pointing to Vercel's IP, and a **CNAME** for `www` pointing to `cname.vercel-dns.com`; newer projects show project-specific values).
3. At your registrar's **DNS** page add those records (remove any old A/CNAME records for the same names).
4. Back in Vercel the domain shows **Valid Configuration** within minutes to a few hours. Choose which of the two names is primary and let the other redirect to it.

---

## 6. Check that everything is connected
1. Vercel → **Deployments**: the latest row says **Ready**.
2. Open `https://soh-village.site/en/market`: you can read everything, and the form asks you to log in first. Create an account (email + password), fill the profile (name, family name, mobile), then post a test ad.
3. Supabase → **Table Editor** → `listings`: one new row with `status = approved`, `approved_at` and `expires_at` set, and your `owner_id`; `profiles`: your row. Nothing readable about a manage code exists any more.
4. Reload the market page: the ad is already there (with the "Not verified by admin" ribbon unless your profile is verified). Its contact is shown only if you ticked permission on that ad.
5. Open `/en/my` (also reachable as `/en/manage`): the ad is listed and edit, renew and delete work.
6. Vercel → **Settings** → **Cron Jobs**: `/api/keepalive` is listed; **Run** returns 200.
7. Email checks: "Forgot password" on `/en/login` sends a mail whose link opens `/en/reset-password`; the email-link login lands on `/en/login` signed in.

### If something fails
| Symptom | Likely cause | Fix |
|---|---|---|
| Sending a listing says it could not send, or the API answers `503 not_configured` | `IP_HASH_SALT` is missing or under 32 characters, or `SUPABASE_SERVICE_ROLE_KEY` is missing, in the environment you are using (Production vs Preview) | Re-check section 2, rows 3 and 4; tick both Production and Preview; redeploy |
| Boards show an error, or posting fails right after a deploy | Migration 005 was not run before the new site went out | Run `database/migrations/005-accounts-boards.sql` in the SQL Editor |
| "Complete your profile first" when posting | The user has no `profiles` row yet | They fill the profile page; nothing to fix |
| Hand-added row in the Table Editor fails | `owner_id` is required on new rows | Fill `owner_id` with any user id |
| Market board is empty and approved rows exist | Publishable key or URL wrong, not redeployed after adding them, or the `public_listings` view is missing | Re-copy rows 1 and 2; redeploy; re-run the SQL file |
| `Invalid API key` in the browser console | A different project's key, or a stray space copied with it | Re-copy from the same project; paste without spaces |
| `/api/keepalive` returns 401 | `CRON_SECRET` not set for Production | Set it (row 6) and redeploy |
| Login, confirmation or reset email never arrives | Built-in sender limit or no custom SMTP | Section 4, custom SMTP |
| Password login says "email not confirmed" | Confirm email is ON and the person never clicked the mail | Fix email delivery, or turn Confirm email OFF until it works |
| A short password is accepted or refused unexpectedly | Supabase's minimum length differs from the site's 8 | Authentication → Email → Minimum password length = 8 |
| Login, confirmation or reset link ends on an error page ("requested path is invalid") | The redirect URL is not in Supabase's list | Section 4, Redirect URLs (all four addresses) |
| Old manage codes do not work | Manage codes are retired on purpose | The owner logs in; ads posted without an account have no owner and can be edited only in the Table Editor |

---

## 7. Contact us: the notification email (optional)

The Contact us page (`/fa/contact`, `/en/contact`) **always saves** what a visitor sends, and admins read it in the admin area under **Requests**. The email is an extra: it tells you straight away. Without the settings below nothing breaks; each request just says "Notification email not sent" and you can send it later with one button.

**How it relates to the login emails.** The sign-up, magic-link and password-reset emails are sent by **Supabase**, through the SMTP account you set in Supabase (Authentication > Emails > SMTP Settings; section 4). Supabase can only send its own login templates, so it cannot carry this message. This site sends the notification itself, but through **the same email account**: you give Vercel the same SMTP values.

1. Get the SMTP values from your email provider's own dashboard (Supabase keeps the saved password hidden; if you do not have it, create a new SMTP key or API key at the provider and, if you like, update Supabase with it too):
   - **Resend**: host `smtp.resend.com`, port `465`, user `resend`, password = an API key (Resend > API Keys).
   - **Brevo**: host `smtp-relay.brevo.com`, port `587`, user = the login Brevo shows under SMTP & API, password = the SMTP key.
   - Any other provider (Gmail app password, etc.): its SMTP host, port, user and password.
2. In Vercel > the project > Settings > Environment Variables add (Production), then redeploy:
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, and `SMTP_PASS` (mark **Sensitive**; never paste it in chat or in the repo).
   - `CONTACT_FROM_EMAIL` = the sender your provider has verified, for example `Soh Village <noreply@soh-village.site>`. Use the same "Sender email" as in Supabase.
   - `CONTACT_NOTIFY_EMAIL` = the address that should get the emails (several: separate with commas).
   - `SMTP_SECURE` is optional: leave it out (port 465 uses TLS automatically, 587 upgrades to TLS by itself).
3. Send a test request from the Contact us page. It shows in Requests with "Notification email sent", and the email arrives with the visitor's address as Reply-To, so replying goes straight to them.

If it does not work, the request in the Requests tab says why (`smtp_EAUTH` = wrong user or password, `smtp_ECONNECTION` / `smtp_ETIMEDOUT` = wrong host or port, `smtp_EENVELOPE` = the provider refused the sender or the recipient, `no_from_address` = set `CONTACT_FROM_EMAIL`). Fix the settings, redeploy, and press **Send the email again**.

**Alternative: Resend's API instead of SMTP.** If `SMTP_HOST` is empty the site uses `RESEND_API_KEY` (a key with "Sending access"). Without `CONTACT_FROM_EMAIL` it sends from `onboarding@resend.dev`, which Resend only allows towards the address you registered with; verify your domain in Resend to use your own sender. `RESEND_API_URL` is for the tests only.

Where the values are used: only on the server (`src/lib/mail.ts`). The tests run both ways: `node scripts/test-admin.mjs` (a fake SMTP server) and `node scripts/test-admin.mjs --resend`.
