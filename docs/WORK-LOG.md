# Work log

## 1 January 2027

### People and dictionary
- Added 145 people to the People section (`database/migrations/026-people.sql`, run in Supabase). The per-section limit went from 100 to 500. Descriptions come from online research and were only partly checked against their sources.
- Added the Sohi dictionary (`024-sohi-dictionary.sql`) and four more words (`027-sohi-words.sql`). Removed the "unverified" label from 14 practice entries in the database (the 024 file still contains it).

### Being found by search engines and AI (built by Codex, reviewed by Claude)
- `sitemap.xml`, `robots.txt`, server-rendered public pages, and a page for every dictionary entry in Persian and English.
- A public, read-only MCP server at `/api/mcp` with four search tools, plus the page `/fa/connect` and `/en/connect`. See `docs/mcp.md`.
- README section about AI assistants.

### Connected and submitted
- Connector added and tested in Claude Code and on claude.ai.
- Google Search Console: site verified, sitemap accepted (1,196 pages). The code is in Vercel as `GOOGLE_SITE_VERIFICATION`.
- Bing Webmaster Tools: imported from Google, sitemap accepted.

### Still open
- Member and admin add/edit screens were not tried after the large change.
- Indexing takes days to weeks; check the Pages report in Search Console around mid-January.
- Vercel asks for two-factor sign-in by 20 January 2027.
- The MCP rate limit is per server instance; watch free-plan usage.
- Sharing a property with a second account is untested.

### AI page and ribbon
- `/connect` renamed to «هوش مصنوعی و اتصال به هوش مصنوعی», with steps for Claude, ChatGPT, Grok, Le Chat, Perplexity and Gemini, what to do in DeepSeek and Copilot (they cannot connect; ask with web search), and developer commands. App facts were checked on 1 January 2027 and will change.
- A narrow ribbon at the top of every page links to it. Closing it lasts until the site is opened again.
