# Troubleshooting

Symptoms ordered by how often they actually happen. Each entry lists the cause and the
fix.

## `reason: "composer-not-found"`

**Cause**: fresh profiles land on an onboarding screen ("Try your new agent" -> "Let's get
started"), or the composer is still mounting. The finder retries for ~20s and re-dismisses
onboarding before giving up.

**Fix**: rerun once - it is usually transient. If persistent, check
`last-failure.png` in the state dir; if it shows a consent or sign-in page instead of the
chat UI, run `chrome-manager.mjs verify` and re-`setup` if the session expired.

## `reason: "extraction-failed"` (with a screenshot)

**Cause**: the answer rendered in a shape none of the extraction layers recognize - most
commonly a plain-text answer that skips the markdown wrapper, or a Google UI redesign.

**Fix**: nothing to do for this query - the screenshot goes to the vision layer and the
model reads the answer from it. If it happens often, check whether
`div.markdown` / `message-content` still exist in the page; update `RESPONSE_CONTAINERS`
in `src/gemini.mjs`.

## `reason: "send-failed"`

**Cause**: Enter did not submit and no send button was found - usually a changed composer
or a modal blocking input.

**Fix**: look at `last-failure.png`. A modal means dismiss-or-relogin territory; a changed
composer means the `COMPOSERS` selector list needs an update.

## `limited: true` in a payload

**Cause**: a limit banner was detected in the page text (quota reached, rate limit,
"try again later").

**Fix**: expected behavior, not a bug. The skill moves to the agy fallback with reporting.
Check `report_usage` for the limit-event history. If limits arrive quickly and repeatedly,
pacing may need tightening (the `MIN_GAP_MS` constant in `src/gemini.mjs`).

## Chrome will not start / CDP probe fails

**Cause**: port 9333 occupied by a stale instance, profile lock from a killed run, or the
Chrome binary moved.

**Fix**:

```bash
node src/chrome-manager.mjs stop     # pkill by debug-port match
node src/chrome-manager.mjs start
```

If a profile lock persists, remove `SingletonLock` inside
`~/.pi/agent/up-google-researcher-mcp-state/chrome-profile/`.

## Queries feel slow

**Cause**: usually legitimate - generation time for long answers, plus the serialized
3s pacing gap.

**Check**: `chrome-version.log` for a recent Chrome update (update-related slowness is
rare but real), and `report_usage` for how many queries ran in the window.

## Search returns a screenshot instead of results

**Cause**: Google served a challenge or CAPTCHA page to the search scrape.

**Fix**: the vision layer reports what it sees. If it is a real CAPTCHA, the account may
need a manual visit in the headed instance (`setup` mode) to clear it. Consider the
engine fallback chain (not yet implemented) if this becomes routine.

## pi cuts off queries at ~60 seconds

**Cause**: the MCP entry in `~/.pi/agent/mcp.json` is missing `"timeout": 300`.

**Fix**: add it, then `/reload` in pi.

## New MCP tools do not appear in a session

**Fix**: `/reload` or restart pi. Tool declarations refresh on session reload, not
mid-session.