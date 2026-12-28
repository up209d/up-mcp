# up-google-researcher

Own-code research pipeline: asks Google's Gemini web UI through a dedicated,
logged-in Chrome (headless, background), with the agy CLI and built-in search
as reported fallbacks. Built to avoid burning paid API quota for research.

## Pieces

- `src/chrome-manager.mjs` - dedicated Chrome lifecycle: probe, auto-start
  (headless), one-time headed login setup, verify, restart, stop.
- `src/gemini.mjs` - `geminiAsk`: one persistent work tab, fresh conversation
  per query, layered extraction (structured selectors -> geometry-based region
  read -> screenshot for vision fallback), limit-banner detection, +3s pacing.
- `src/search.mjs` - `webSearch` / `fetchPage` through the same real Chrome.
- `src/usage.mjs` - local query counter + limit-event log.
- `src/server.mjs` - MCP server (stdio) exposing gemini_ask, web_search,
  fetch_page, report_usage with direct exposure.

State lives outside the repo: `~/.pi/agent/up-google-researcher-state/`
(Chrome profile with Google cookies, usage.json, chrome-version.log,
last-failure.png). Never commit it.

## Commands

```bash
node src/chrome-manager.mjs status     # is the dedicated Chrome up?
node src/chrome-manager.mjs start      # start headless if down
node src/chrome-manager.mjs setup      # ONE TIME: headed window for Google login
node src/chrome-manager.mjs verify     # check login cookies
node src/chrome-manager.mjs restart    # stop + start headless (after setup login)
node src/chrome-manager.mjs stop
```

The resident instance runs headless (`--headless=new`, UA override,
AutomationControlled disabled) so it never interrupts the desktop. Only
`setup` shows a window, for the one-time manual login.

## Setup on a new machine

1. `git clone` this repo, then `npm install`.
2. Register the MCP server with that machine's node path:
   `pi mcp add up-google-researcher -- <node-bin> <repo>/src/server.mjs`
   and set `"exposure": "direct"` on the entry in `~/.pi/agent/mcp.json`.
3. Chrome detection: macOS/Windows use fixed install paths, Linux uses PATH
   (`google-chrome`); override with `UGR_CHROME_BIN=/path/to/chrome`.
4. `node src/chrome-manager.mjs setup` - log into Google in the headed window
   (the profile is NOT portable between machines; log in fresh here), then
   `verify`, then `restart` to go headless.
5. Copy the skill: `~/.pi/agent/skills/up-google-researcher/SKILL.md`.

## Extraction notes

The Gemini app DOM is Angular-based and changes. Extraction order:
1. Structured: `div.markdown`, `message-content`, `.model-response-text`,
   `.response-content` when `.response-footer.complete` is present.
2. Geometry: visible text between the user bubble bottom and composer top
   (plain-text answers skip the markdown wrapper; text search is ambiguous
   because the prompt text appears in several visible spots).
3. Vision: screenshot returned as an image block for the model to read.
Failure screenshots are saved to the state dir as `last-failure.png`.