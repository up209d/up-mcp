# up-google-researcher-mcp

Research without burning paid API quota: asks Google's Gemini web UI through a dedicated,
logged-in, **headless** Chrome - owned code end to end. agy CLI and built-in search exist
only as reported fallbacks.

**Docs site**: `docs/` is a self-contained static site (plain HTML, no Jekyll, no build
step on GitHub's side). Markdown sources live in `guides/`; regenerate the site with
`node scripts/build-docs.mjs` after editing them. Enable with Settings -> Pages ->
Deploy from a branch -> `main` / `/docs`.

| Guide (source) | Site page | Contents |
| --- | --- | --- |
| [guides/index.md](guides/index.md) | [docs/index.html](docs/index.html) | Overview, tool table, quick start, publishing |
| [guides/getting-started.md](guides/getting-started.md) | [docs/getting-started.html](docs/getting-started.html) | Setup, login, new machines, state layout |
| [guides/usage.md](guides/usage.md) | [docs/usage.html](docs/usage.html) | Skill modes, tools, fallback chain, source attribution |
| [guides/architecture.md](guides/architecture.md) | [docs/architecture.html](docs/architecture.html) | Components, extraction layers, timeouts, pacing |
| [guides/troubleshooting.md](guides/troubleshooting.md) | [docs/troubleshooting.html](docs/troubleshooting.html) | Symptoms, causes, fixes |
| [guides/design-decisions.md](guides/design-decisions.md) | [docs/design-decisions.html](docs/design-decisions.html) | The audit trail of every choice |

## Quick start

```bash
npm install
pi mcp add up-google-researcher-mcp -- $(which node) "$PWD/src/server.mjs"
# in ~/.pi/agent/mcp.json add: "exposure": "direct", "timeout": 300
node src/chrome-manager.mjs setup    # one-time headed Google login
node src/chrome-manager.mjs verify
node src/chrome-manager.mjs restart  # headless background from here on
```

Then `/skill:up-google-researcher-mcp` in pi.

## Pieces

- `src/chrome-manager.mjs` - dedicated Chrome lifecycle: probe, headless auto-start,
  headed one-time login, verify, restart, stop
- `src/gemini.mjs` - `geminiAsk`: one work tab, fresh chat per query, layered extraction
  (structured -> geometry -> vision), limit detection, +3s pacing, 180s hard deadline
- `src/search.mjs` - `webSearch` / `fetchPage` through the same real Chrome
- `src/usage.mjs` - local counter + limit-event log, fallback breakdown
- `src/server.mjs` - MCP stdio server: gemini_ask, web_search, fetch_page,
  record_fallback, report_usage (direct exposure)

## State (never committed)

`~/.pi/agent/up-google-researcher-mcp-state/`: Chrome profile (Google cookies), usage.json,
chrome-version.log, last-failure.png, last-gemini-done.

## Maintenance notes

- The Gemini app DOM changes; extraction degrades to the vision layer instead of failing.
  Update `RESPONSE_CONTAINERS` in `src/gemini.mjs` when vision fallbacks get frequent.
- Chrome auto-updates are absorbed by probe-and-relaunch; version history lives in
  `chrome-version.log`.
- pi sessions need `/reload` after MCP config or server changes.