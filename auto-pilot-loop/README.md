# auto-pilot-loop - pi extension

A single-file pi extension that keeps re-asking your coding agent a question
until a time/iteration budget runs out, with an autonomy directive so the
agent implements instead of asking back. Version 1.2.1, MIT license,
needs Node >= 18 and pi >= 1.x. Note: it is an **extension**, not a skill.

## Install

1. Copy `extension/auto-pilot-loop.ts` into
   `~/.pi/agent/extensions/auto-pilot-loop.ts`
   (create the directory if needed: `mkdir -p ~/.pi/agent/extensions`)
2. Restart pi, or run `/reload` in a running session
3. No settings.json changes required - local extensions in
   `~/.pi/agent/extensions/` load automatically

## Usage

- `/auto-pilot-loop <duration> [loops] <question...>` - start the loop
  - `/auto-pilot-loop 2 hours 30 loops Anything to improve?`
  - `/auto-pilot-loop 90 min fix the render pipeline`
  - `/auto-pilot-loop 30 loops` (time-limited off; question defaults to
    "Anything to improve?")
  - Duration units: s/sec/second(s), min/minute(s), hour(s) (glued forms like
    "2hrs" work); loop units: loop(s)/iteration(s)/x; bare leading numbers
    fall back to positional seconds-then-loops
- `/auto-pilot-stop` - stop the loop

Behavior: each injected turn carries an autonomy directive ("do not ask me
questions... implement it now, verify it, report briefly"). Re-sends happen on
`agent_settled` (the documented final-idle signal; `agent_end` is not final).
A human typing anything stops the loop; the deadline timer aborts a runaway
run. At least one of duration / loops is required.

## Provenance

- Uploaded 2026-12-31 from the shared-configs note
  `machines/pc-hp-omen-3080/auto-pilot-loop/index.md`
- Original source repo: `~/Desktop/Git/auto-pilot-loop` on pc-hp-omen-3080
  (`pi-auto-pilot-loop/` subproject), v1.2.1, MIT
- The original repo also carries richer docs (guide, configuration, faq,
  troubleshooting, usage-examples, sample-session) and an OpenCode variant