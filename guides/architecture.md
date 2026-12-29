# Architecture

## Components

```
pi (skill: up-google-researcher-mcp)
  |
  +-- MCP stdio server (src/server.mjs)
        |
        +-- gemini.mjs   -> dedicated Chrome (headless, CDP :9333) -> Gemini web UI
        +-- search.mjs   -> same Chrome -> google.com search / any page
        +-- usage.mjs    -> local counter + limit events
        |
        +-- chrome-manager.mjs -> probe / start / stop / setup / verify
```

The MCP server is a thin stdio process. It owns no browser state itself: every operation
connects over CDP to the dedicated Chrome instance, does its work, and detaches. Chrome
stays resident 24/7; the server restarts never touch it.

## The dedicated Chrome

- System Chrome stable, own profile dir, CDP port 9333 bound to localhost.
- Resident: probe before every operation, auto-start if down, never auto-stopped.
- Headless by default (`--headless=new`, UA override,
  `--disable-blink-features=AutomationControlled`) so it never interrupts the desktop.
- One persistent work tab per target. The profile is dedicated, so any other tab in it is
  an orphan from a killed run and gets swept on connect.
- Chrome version + timestamp appended to `chrome-version.log` on every attach, so
  update-related breakage can be confirmed or ruled out from history.

## Extraction layers (gemini_ask)

The Gemini app DOM is Angular-based and changes. Extraction degrades gracefully through
three layers instead of failing:

1. **Structured**: `div.markdown`, `message-content`, `.model-response-text`,
   `.response-content`, gated on `.response-footer.complete`. Works for normal markdown
   answers.
2. **Geometry**: visible text nodes lying between the user bubble's bottom edge and the
   composer's top edge. Plain-text answers skip the markdown wrapper, and text search is
   ambiguous here because the prompt text appears in several visible spots (user bubble,
   composer echo, offscreen Quill clipboard copy). Geometry sidesteps all of it.
3. **Vision**: a screenshot returned as an image block for the model to read. The safety
   net that makes selector rot a non-event; failures also save `last-failure.png`.

Completion detection: structured path uses the `.complete` footer class; the geometry path
uses stability of the region text across two 4-second polls (streaming changes it).

## Timeouts and deadlines

| Stage | Bound |
| --- | --- |
| CDP connect | 15s |
| Page navigation | 60s |
| Composer find | ~20s with onboarding re-dismiss retries |
| Send confirmation | 15s x2, then structured `send-failed` |
| Response wait | 180s whole-operation hard deadline (150s per wait) |
| pi MCP per-request | 300s (raised from the 60s default in mcp.json) |

Any thrown error is caught and returned as `{ ok: false, reason }` with a best-effort
screenshot. No path hangs forever.

## Fallback chain and provenance

UI -> agy -> built-in search, each step recorded (`record_fallback`) and reported. Every
payload carries `source` and `extraction` so the transcript, the usage counter, and the
human-readable summary all agree on where an answer came from.

## Why custom MCP instead of playwright-mcp or an extension

- **Ownership**: the selector/scraping logic is ours; nothing third-party decides when it
  breaks.
- **Token economy**: one purpose-built tool call per query instead of a generic browser
  toolchain forcing accessibility snapshots into context.
- **Control**: pacing, deadlines, tab sweeping, and provenance live in one place.

playwright-core remains only as a low-level CDP driver library.