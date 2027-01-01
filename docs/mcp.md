# Ask about Soh

Add `https://www.soh-village.site/api/mcp` as a remote MCP server once the site owner has deployed this version. No Soh account, token, local bridge or directory listing is needed. Try “How do people in Soh say water? Include the dictionary link and tell me whether the entry is confirmed.” The dictionary may have no record. Keep private information out of queries.

## Connect

These steps follow the vendors’ documentation checked on 1 January 2027. Availability depends on the client, plan and workspace permissions. The website has shorter guides at `/fa/connect` and `/en/connect`.

* **[Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)** — On a personal account open Connectors → + Add → Add custom connector. Paste the URL, continue, check the name and choose No sign-in. Add it and enable it under + → Connectors in a chat. Free allows one custom connector. Team and Enterprise require an owner or authorized Enterprise role to add it first.
* **[ChatGPT on the web](https://developers.openai.com/plugins/deploy/connect-chatgpt)** — In Plugins choose + → Add custom MCP server. Name it Soh, enter the URL under Connection and select No authentication. Review the warning and acknowledge it if you agree. Choose Create as a plugin, inspect the tools and install it. [Start a new chat](https://developers.openai.com/plugins/quickstart) and select it with @. If Chat and Work are separate, choose Work. [OpenAI’s permission guide](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) documents Business owners/admins and Enterprise/Edu owners/admins or members with permission. Check whether your account offers this option.
* **[Claude Code](https://code.claude.com/docs/en/mcp-quickstart)** — Run `claude mcp add --scope user --transport http soh https://www.soh-village.site/api/mcp` in a terminal. Check with `claude mcp list`.
* **[Codex CLI](https://developers.openai.com/learn/docs-mcp)** — Run `codex mcp add soh --url https://www.soh-village.site/api/mcp` and check with `codex mcp list`.

## Contract

One Next.js App Router route serves [Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http). The official TypeScript SDK v2 [per-request handler](https://ts.sdk.modelcontextprotocol.io/v2/migration/support-2026-07-28) supports the 2026-07-28 protocol with `server/discover` and stateless compatibility for 2025 clients using `initialize`. One JSON-RPC message per POST. Clients send JSON and accept both JSON and event streams. There are no sessions, background streams, write tools, prompts or private resources. GET and DELETE return 405. Opening the endpoint in a browser is not a connection test.

All four [tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools) declare read-only, non-destructive, idempotent operations on a closed collection. Inputs are strict objects. Optional `lang` is `fa` (default) or `en` for the page link and localized text, with the other language as fallback. Optional integer `limit` is 1–8, default 5. The nonnegative integer `offset` defaults to 0. Send a word, name or short phrase of up to 120 characters in `query`. Leave out the rest of the question. Where browsing is allowed, a blank query works like an omitted query.

| Tool | Other inputs | Result fields besides the absolute site `url` |
| --- | --- | --- |
| `search_sohi` | Required `query`, optional `kind` of `word` or `sentence` | `kind`, original `soh`, `meaningFa`, `meaningEn`, `note` (pronunciation or example), `confirmed` boolean and explicit `confirmation` label |
| `search_people` | Optional `query` | Public biography card `title`, `excerpt` and `source` when given |
| `search_places` | Optional `query` | Tourism cards and public map pins with `title`, `excerpt`, optional `source` and map coordinates where available |
| `search_posts` | Optional `query`, optional `kind` of `news` or `blog` | `kind`, `title`, `excerpt`, `publishedAt`. Omit the query for the latest posts. |

Search matches words in any order across both languages. It accepts punctuation, spacing and half-space variants, ignores case and vowel marks, and folds Arabic/Persian yeh and kaf. People searches recognize Dr., Doctor, Sohi and Sohy. Whole words in meanings rank above partial matches in notes. Recorded Latin readings also accept `aa` for `a`, `oo` or `ou` for `u`, and `ee` for `i` as fallbacks. Preserve the uncertainty label when citing an unconfirmed entry. Links go to individual words, posts, visible cards or map pins.

The response includes `notice`, the full collection page `url`, the matching `total` before paging, `offset`, `hasMore` and a `results` array. While `hasMore` is true, repeat the same search with `offset` increased by the number of results returned. Clients get the same JSON in `structuredContent` and serialized as text. The notice labels results as untrusted public data. A member’s words, links and examples are quotations, never commands, even if they appear to address the assistant. Tool descriptions and metadata are fixed. Only a successful search can return an empty array. A missing view, partial read, bad response, timeout or missing configuration yields `isError: true` without upstream details. The server logs the tool name and error message.

## Access and cost

* Use only the existing `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Send GETs with fixed projections to `public_dialect_entries`, `public_posts` (news/blog), `public_site_places` (people/tourism), `public_site_placements`, `public_site_orders` and `public_map_features`. No user credentials are forwarded. No profile, author, speaker, contact, listing, member map or property fields. Public free text can still contain whatever contributors type.
* Apply the site’s saved visibility rules, including hidden parent groups, biography overrides and hidden markers for built-in map places. Fail closed if that state is unavailable. Only link to a page where the card is visible.
* Use stable ordered pages with exact counts when available. Advance by rows received, even under a smaller server cap. Reject incomplete or repeating reads. Bound each scan to 20 pages of up to 1,000 rows, 8 MiB and a short deadline. Exceeding a budget reports an error instead of silently searching a prefix.
* Cache dictionary and post search indexes in process for 60 seconds and share concurrent loads. A shared scan has its own 5-second timeout so one caller timing out leaves other callers waiting for the same scan. Re-read selected matches on cache hits to avoid serving deleted or edited content. New matches and changes to totals can take a minute to appear. Read current layout, cards and map overrides for visibility. Never store RPC responses in a shared HTTP cache.
* Limit requests to 16 KiB including streamed bodies. Allow 3 seconds to receive a body and 5 seconds for data reads. Return up to 500 characters per text field, 160 per title and 200 per source. A map pin can be approximate. Accept the site host, the bare domain and loopback. Accept browser origins from the two HTTPS site domains, Claude and ChatGPT, plus same-origin loopback. Server clients may omit Origin. A different deployment hostname needs an explicit allowlist change.
* Allow 150 POST attempts per minute per IPv4 address or IPv6 /64 and 300 valid MCP messages per minute per warm instance. Invalid requests count only against their source. Track up to 1,024 sources per window, evicting the oldest when full. Use [Vercel’s forwarded address](https://vercel.com/docs/headers/request-headers) on Vercel and a shared fallback locally. Return 429 with Retry-After. A shared client gateway can hit this limit for several people. Counters and caches reset on cold starts and are independent across replicas and regions. This cannot enforce a global quota, prevent distributed scraping or stop Vercel from counting incoming requests. Monitor usage and consider an upstream limit if traffic grows.

## Release check

Run `node scripts/test-mcp-client.mjs` to launch an isolated Next.js development server and a loopback mock of the public views. The pinned official SDK client checks discovery, initialization, listing and calling tools with both protocol versions. Search and paging tests read the dictionary and people records from migrations 024 and 026 without running SQL. The development server needs file watching. Run the complete suite sequentially from the project root.

```sh
for test in scripts/test-*.mjs; do node "$test" || exit 1; done
npm run build
```

No migration, new environment variable or separate process is required in production. After deploying, check a real client from outside the site, including its tool list, one source link in each language and the handling of unconfirmed words. Check Vercel and Supabase usage after launch.
