# Support Soh

**Disabled by default.** No bank is connected. The application has no ZarinPal integration or Merchant ID setting. Keep bank details, credentials and identity documents out of the project. Do not enable real collection or send messages until the recipient, permissions, data handling, hosting and applicable legal requirements have been reviewed. [Persian gateway eligibility and onboarding guide](ZARINPAL-FA.md).

## Keep donations paused on Vercel

No new settings or database migrations are required. For an explicit off setting, use the project's [Settings → Environment Variables](https://vercel.com/docs/environment-variables/managing-environment-variables) for both Preview and Production. Check any branch overrides as well.

```dotenv
SOH_DONATIONS_ENABLED=0
SOH_SMS_ENABLED=0
```

Only the exact value `1` enables a switch. The server checks the donations flag before rendering links, search results, pages or the notification bell and before accepting API requests or starting SMS work. A coordinator ID, demo mode or SMS settings alone cannot enable donations. While disabled, the four pages under each of `/fa/donate` and `/en/donate` (the main page, `manage`, `report` and `notifications`) and all five donation POST endpoints return 404.

[Vercel environment changes apply to new deployments](https://vercel.com/docs/environment-variables). Rebuild and redeploy after any switch change, since the navigation and pages are prerendered. An older deployment retains its configuration. If pausing a previously enabled installation, also stop any external scheduler and restrict access to older enabled deployments. A pause preserves records and queued alerts. Before restarting, review outstanding deliveries and skip any obsolete queued alerts. A message already accepted by a provider cannot be recalled by the flag.

## Try it without live data

The normal mock starts with donations off. To opt in for one local session, run `SOH_DONATIONS_ENABLED=1 node scripts/dev-mock.mjs` and open [همیاری با سُه](http://127.0.0.1:3333/fa/donate) or [Support Soh](http://127.0.0.1:3333/en/donate). The script uses loopback servers and throwaway data. Use only fictional numbers. Stop it with Ctrl+C to discard the data.

1. In one browser session, sign in as `reza.demo@example.com`. The password for all mock users is `demo-pass-1234`. On Notifications, request SMS reminders with a fictional Iranian mobile number. Enter the code shown on the page in demo mode. No message leaves the computer.
2. Pledge an amount in whole tomans to a family or village cause. Check the summary and save the reference. Guests may pledge, but only an account signed in at submission receives the private receipt and subsequent updates.
3. In a separate browser profile, log in as `maryam.demo@example.com`. The mock designates this account as coordinator. Go to [review pledges](http://127.0.0.1:3333/en/donate/manage). Check the cause, reference and amount. In the demo, simulate confirming receipt in full, or close a pledge without counting it.
4. Use **Record a distribution** to record spending for that cause. Try exceeding its available balance. Check that the entry is refused. For a successful entry, choose an amount within the balance and confirm once.
5. Open [transparency](http://127.0.0.1:3333/en/donate/report) as any signed-in member. Refresh to see both balances and the monthly breakdown. Check the donor's bell. The notifications page shows receipts and cause updates. A third account, `sara.demo@example.com`, can see the report without seeing either other account’s inbox.

## What is recorded

- A pledge is a request for a phone call to arrange an in-person gift. The phone field accepts Iranian mobile formats. Country eligibility is checked again on the server for submissions, coordinator actions and SMS enrollment. A network location and self-declaration cannot prove physical presence or citizenship. Confirm the handoff locally. No family identity, banking details or payment proof is requested.
- The designated coordinator is a single authenticated user, independent of the site's general admin role. Check the account carefully. It can read private pledge contact information and record completed events. A confirmed receipt or closure is final. There is no self-service correction or reversal. Define a reviewed correction process and phone retention policy before real use.
- Each receipt and each completed distribution affects only the chosen cause. The SQL function serializes distributions, refuses overspending, and treats retries with the same ID and details as one entry. The report groups by Gregorian month in Tehran time, using the dates entries were recorded. A month with one entry can have a total equal to that individual amount. The report provides no names, phone numbers or transaction references. It reflects the coordinator's records and cannot independently verify delivery to a family, bank settlement or use of funds.
- A new pledge creates a coordinator notification. A full receipt creates a private donor confirmation. A distribution produces one notice per signed-in donor who previously contributed to that cause and still follows spending. This describes pooled spending, without attributing an individual donor's funds to a particular family. A receipt is an acknowledgement in the app, with no tax status implied.
- Notifications show the latest 50 events, refresh on focus and poll about every 90 seconds while visible. SMS is optional and uses a separately verified number. The pledge or profile number never creates consent. Opting out removes the SMS destination and skips queued texts. Web updates remain available. Neither web nor SMS implies push delivery from a closed browser.

## Configuration after approval

Use the following list for a future launch review. Keep Preview off. Only the two existing `NEXT_PUBLIC_` values belong in browser code. Keep service keys and random secrets in Vercel's sensitive environment variables.

| Setting | Where to get it and when it applies |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Existing Supabase project URL and publishable or anon key for login. |
| `SUPABASE_SERVICE_ROLE_KEY`, `IP_HASH_SALT` | Existing server key and random salt of at least 32 characters for private writes and rate limits. See [environment setup](ENV-VARIABLES.md). |
| `SOH_DONATION_COORDINATOR_ID` | In Supabase → Authentication → Users, verify the designated local account and copy its user UUID. This grants access to pledge contacts and receipt and spending controls. |
| `SOH_DONATIONS_ENABLED` | Set to `1` only after the checks below to enable the pledge workflow, reports and web notifications. This does not connect a payment gateway. |
| `SOH_SMS_ENABLED` | Keep at `0` until separately approved. SMS also requires donations to be enabled and the Vercel production environment. |
| `SOH_SMS_CODE_SECRET` | For SMS only, generate a separate random secret of at least 32 characters, for example with `openssl rand -base64 32`. |
| `KAVENEGAR_API_KEY`, `KAVENEGAR_CODE_TEMPLATE`, `KAVENEGAR_ALERT_TEMPLATE` | For SMS only, use the provider key and the two approved template names. |
| `CRON_SECRET` | The site's existing keep-alive secret. Only needed by donations for an optional extra dispatch job, which requires at least 32 characters. |

Vercel supplies [system variables](https://vercel.com/docs/environment-variables/system-environment-variables) including `VERCEL=1` and, in production, `VERCEL_ENV=production`. Verify these are exposed by the platform. Never set them manually to simulate a hosted environment. `SOH_DONATION_DEMO` is exclusive to the local mock launcher.

### Launch checks

1. Use the existing Supabase setup through migration 021. Review and test [022](../database/migrations/022-donations.sql) followed by [023](../database/migrations/023-donation-notifications.sql) in staging. Both are required. All tables and ledger functions are server-only. The service key must stay private.
2. Verify the coordinator account, the three Supabase settings and the IP salt before enabling the server flag. The application expects [Vercel's request country header](https://vercel.com/docs/headers/request-headers#x-vercel-ip-country) on Vercel, with IR required for giving and management. Missing or non-Iranian location cannot submit. All signed-in members may read the report or their own inbox and turn off notifications. Other hosting needs a separately reviewed trusted location source. Never supply a client-controlled country field.
3. For optional SMS, use an approved [Kavenegar template service](https://kavenegar.com/rest.html). Keep `SOH_SMS_ENABLED=0` during setup. Two templates each require one token. Suggested Persian text for the verification template is «کد تأیید پیامک همیاری سُه %token است. این کد را به کسی ندهید.» For the alert template use «همیاری سُه، اعلان تازه (%token). برای جزئیات وارد حساب خود شوید.» Alert tokens are پیشنهاد, دریافت and گزارش. Never include names, amounts, account information or links in SMS.
4. Check the SMS settings in the table and confirm the opt-in flow with test data. A five-minute code is single-use with a five-attempt cap. Enrollment requires a confirmed Iranian number and consent.
5. Set `SOH_SMS_ENABLED=1` only after authorization. Successful actions schedule a batch of up to 12 pending reminders after the response. For additional batches, configure a trusted server scheduler to POST to `/api/donations/dispatch` with the existing `CRON_SECRET` as bearer token (at least 32 characters). No external scheduler has been set up. Read notices and those over 24 hours old are skipped. A sent status means provider acceptance. Review failed or interrupted deliveries against provider records before any manual retry, since a timeout can mask an accepted message.

## Verification

Run `node scripts/test-donation-navigation.mjs`, `node scripts/test-donations.mjs`, `node scripts/test-donation-sms.mjs` and `npm run build`. The scripts use mock services. The real bank, SMS gateway, deployed network headers and live Supabase are separate launch checks.
