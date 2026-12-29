# Usage

## The skill

`/skill:up-google-researcher-mcp` is hard-gated: hidden from the model, invoked manually. It
has two modes:

- **ui-first** (default): try the Gemini web UI first, fall back to agy, then to built-in
  search. Every fallback is reported, never silent.
- **agy-only**: the old behavior - run the Antigravity CLI directly, with its quota gate
  (ask the user before spending quota when remaining is under 10%).

## The MCP tools

| Tool | Input | Output |
| --- | --- | --- |
| `gemini_ask` | `prompt`, optional `target` (`gemini` or `aistudio`) | `{ source, extraction, limited, answer, reason }`, or an image block when DOM extraction failed |
| `web_search` | `query` | `{ source, text }` markdown results, or image on challenge |
| `fetch_page` | `url`, optional `screenshot` | `{ source, text }` or image block |
| `record_fallback` | `source` (`agy` / `built-in-search`), optional `status` | confirmation; logs into the usage counter |
| `report_usage` | - | per-hour/day counts for UI queries and each fallback, limit events |

Every payload carries provenance:

- `source`: `gemini-app`, `aistudio`, `google-chrome-search`, `chrome-page`
- `extraction`: `dom` (structured or geometry text) or `vision` (image returned for the
  model to read)

The skill requires the final research reply to state the source, for example:

> source: gemini-app (dom)

or, when a fallback answered:

> source: agy fallback (quota 88%)

## Fallback chain

1. **Gemini UI** via `gemini_ask`.
2. **agy CLI** - only with reporting: the skill runs `agy usage`, respects the sub-10%
   confirmation gate, and calls `record_fallback({source: "agy"})`.
3. **Built-in web search** - also recorded via `record_fallback({source: "built-in-search"})`.

Silent fallbacks to agy were rejected on purpose: the whole project exists to stop
quietly burning expensive quota.

## Limit and error handling

- The UI reports `limited: true` when a limit banner is detected in the page text. The
  skill surfaces it and moves down the chain.
- Operation-level failures return `{ ok: false, reason }` with a reason such as
  `composer-not-found`, `send-failed`, `extraction-failed`, or `error: <message>`, plus a
  screenshot saved to `last-failure.png` in the state dir.
- Hard deadline: a whole `gemini_ask` operation never runs past 180 seconds, no matter
  what Google does.

## Pacing

Queries are strictly serialized and spaced by at least 3 seconds after each completed
query. There is no hard daily cap; the limit-error detector plus the fallback chain are
the safety valves. If Google ever pushes back, it shows up as a `limited` report rather
than silent failure.

## Tips

- Keep prompts specific; the skill's contract is a short structured summary, not prose.
- For follow-ups, refine the query instead of asking for verbose output.
- `target: "aistudio"` is available but the Gemini app is the default and the one that is
  actively maintained against DOM changes.