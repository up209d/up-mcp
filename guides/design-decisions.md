# Design decisions

Recorded decisions with the reasoning and the rejected alternatives. This is the
audit trail for "why is it like this".

## 1. Own the code: custom MCP server

**Chosen**: thin custom MCP server; playwright-core only as a CDP driver library.
**Rejected**: raw playwright-mcp (generic toolchain, snapshot-heavy context, third-party
decides breakage), pi extension (most plumbing for same automation value).
**Why**: the owner wants to maintain it, not depend on a third party. One purpose-built
tool call per query keeps context small; pacing, deadlines, tab sweeping and provenance
live in one owned place.

## 2. Dedicated Chrome instance, resident, headless

**Chosen**: own profile dir + CDP port 9333, runs 24/7, auto-start if down, never
auto-stopped, headless in background.
**Rejected**: daily Chrome (automation touches real tabs/sessions), per-query launch
(cold-start every query, repeated fresh launches look less human), idle-timeout shutdown
(extra moving part for no real gain).
**Why**: isolation from the daily browser; resident means warm session and instant
attach; headless means the desktop is never interrupted. Login survives updates because
cookies live in the profile.

## 3. Chrome stable, not Chromium/Canary

**Why**: the goal is maximum normality, not anonymity. Stable Chrome + real profile +
human pacing looks like a heavy user. Chromium carries an anomaly signal; Canary buys
instability for zero benefit once the profile is isolated. Auto-updates stay on: a stale
version is itself a bot signal. Updates are absorbed by probe-and-relaunch.

## 4. Layered extraction, vision as safety net

**Chosen**: structured selectors -> geometry region read -> screenshot for the model.
**Rejected**: vision-only (token tax on every query, accuracy risk on long text),
selectors-only (dies on every Google redesign).
**Why**: the DOM is Angular-based and owned by someone else. Vision-only was rejected as
the primary path but accepted as the fallback that makes selector rot survivable.

## 5. Fallback chain with mandatory reporting

**Chosen**: UI -> agy -> built-in search, every step recorded and reported.
**Rejected**: silent agy fallback (defeats the project's purpose), stop-and-ask-only
(too fragile for unattended research).
**Why**: continuity without hidden cost. The owner sees quota spend the moment it happens.

## 6. Pacing: serialized + 3s gap, no hard cap

**Chosen**: one query at a time, +3s after each completed query.
**Rejected**: 20-30s artificial throttle and a 100/day hard cap.
**Why**: the natural round-trip (generate, render, extract) is already the throttle;
over-throttling wastes time without adding safety. The limit detector plus fallback chain
are the safety valves instead.

## 7. Quota reporting: error detection + local counter

**Why**: the Gemini UIs expose no numeric remaining-quota. Limit errors are the honest
signal; a local counter replaces the trend view the paid API used to give.

## 8. Hard deadlines everywhere

**Chosen**: 180s operation deadline, 150s per wait, 15s CDP connect, 300s pi request
timeout.
**Why**: a hung Google must never stall a session. Worst case is a structured failure
with a screenshot, never silence. The pi-side 60s default was identified as a trap: it
would cut off legitimate long queries.

## 9. Provenance in every payload

**Chosen**: `source` + `extraction` on every tool result; `record_fallback` for
out-of-band paths; skill must state the source in the final reply.
**Why**: the transcript, the usage counter, and the human summary must agree on where an
answer came from. Nothing implicit.

## 10. One skill, two modes; old skill retired

**Chosen**: single `up-google-researcher-mcp` skill (ui-first default, agy-only mode);
`gemini-researcher` removed after the new path was verified.
**Why**: one entry point, one contract; agy survives as an internal fallback and as an
explicit mode, not as a parallel skill.