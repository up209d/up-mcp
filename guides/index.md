# up-google-researcher-mcp

Research without burning paid API quota.

`up-google-researcher-mcp` asks Google's **Gemini web UI** the way a human does - through a
dedicated, logged-in Chrome instance running headless in the background - and scrapes the
answer back as structured text. The agy CLI and built-in search exist only as **reported
fallbacks**, never as silent replacements.

Every line of the pipeline is owned code in this repo. No third-party research service,
no API keys, no per-query billing.

## Why

Paid research APIs and CLI quota drain fast: a handful of questions can eat a meaningful
slice of a weekly limit. The Gemini web app, used interactively through a real browser,
is effectively free under an existing subscription. This project turns that surface into
a proper research tool:

- real Chrome binary, real profile, real session - the normality cover story
- headless by default - never interrupts the desktop
- layered extraction - structured DOM, then geometry, then vision as safety net
- hard deadlines everywhere - a hung Google never stalls the pipeline
- full provenance - every answer carries the source that produced it

## What it does

| Tool | Source | What it returns |
| --- | --- | --- |
| `gemini_ask` | `gemini-app` or `aistudio` | Answer text, `source`, `extraction` (`dom`/`vision`), limit flag |
| `web_search` | `google-chrome-search` | Top results as markdown (title, URL, snippet) |
| `fetch_page` | `chrome-page` | Rendered page text or screenshot |
| `record_fallback` | - | Logs agy / built-in-search use into the local counter |
| `report_usage` | - | Query + fallback counts per hour/day, limit events |

## Quick start

```bash
git clone <this repo> && cd up-google-researcher-mcp
npm install
pi mcp add up-google-researcher-mcp -- $(which node) "$PWD/src/server.mjs"
# set "exposure": "direct" and "timeout": 300 on the entry in ~/.pi/agent/mcp.json
node src/chrome-manager.mjs setup    # one-time: headed window, log into Google
node src/chrome-manager.mjs verify   # confirm login cookies
node src/chrome-manager.mjs restart  # switch to headless background mode
```

Then in pi: `/skill:up-google-researcher-mcp` and ask a question.

## Documentation

- [Getting started](getting-started.md) - setup, login, new machines
- [Usage](usage.md) - skill modes, tools, fallback chain, source attribution
- [Architecture](architecture.md) - components, extraction layers, timeouts, pacing
- [Troubleshooting](troubleshooting.md) - symptoms, causes, fixes
- [Design decisions](design-decisions.md) - why each choice was made

## Publishing this site

The site in `docs/` is plain static HTML - no Jekyll, no build step on GitHub's side:

1. Edit the markdown sources in `guides/`.
2. Regenerate: `node scripts/build-docs.mjs` (writes `docs/*.html` + `style.css`).
3. Commit both. GitHub Pages then just serves the folder.

Enable it once: Settings -> Pages -> Source: **Deploy from a branch**, Branch: `main`,
folder: `/docs`. The site appears at `https://<user>.github.io/<repo>/` within a minute
or two. Any other static host works too, since the folder is self-contained HTML.