# Getting started

## Requirements

- Node.js 20 or newer
- Google Chrome (stable) installed
- A Google account with access to the Gemini web app
- pi (for the MCP server and the skill), or any MCP client

## First-time setup

1. **Install dependencies**

   ```bash
   git clone <this repo> && cd up-google-researcher-mcp
   npm install
   ```

2. **Register the MCP server**

   ```bash
   pi mcp add up-google-researcher-mcp -- $(which node) "$PWD/src/server.mjs"
   ```

   Then edit `~/.pi/agent/mcp.json` and add two fields to the new entry:

   ```json
   "exposure": "direct",
   "timeout": 300
   ```

   `direct` makes the tools callable like built-in tools. `timeout: 300` matters: pi's
   default per-request timeout is 60s, which would cut off legitimate 2-3 minute
   research queries.

3. **Log into Google (the only headed moment)**

   ```bash
   node src/chrome-manager.mjs setup
   ```

   This opens a visible Chrome window with `gemini.google.com` and
   `aistudio.google.com`. Log into Google in that window - in *that* window, not your
   daily browser. The dedicated instance uses its own profile directory, so your daily
   sessions are untouched.

4. **Verify and go headless**

   ```bash
   node src/chrome-manager.mjs verify    # expect loggedIn: true
   node src/chrome-manager.mjs restart   # stop headed, start headless in background
   ```

   From now on the instance always runs headless (`--headless=new`, UA override,
   AutomationControlled disabled). No window, no focus stealing, ever again - unless you
   run `setup` again.

5. **Install the skill**

   Copy `SKILL.md` from this repo (or the copy under `~/.pi/agent/skills/`) into your
   skills directory so `/skill:up-google-researcher-mcp` works.

## Day-to-day commands

| Command | Purpose |
| --- | --- |
| `node src/chrome-manager.mjs status` | Is the dedicated Chrome up? |
| `node src/chrome-manager.mjs start` | Start headless if down |
| `node src/chrome-manager.mjs verify` | Check Google login cookies |
| `node src/chrome-manager.mjs restart` | Stop + start headless |
| `node src/chrome-manager.mjs stop` | Stop the instance |
| `node src/chrome-manager.mjs setup` | One-time headed login window |

## Setting up on another machine

1. Clone + `npm install`.
2. `pi mcp add` with **that machine's** node path; add `exposure` and `timeout` as above.
3. Chrome detection: macOS and Windows use fixed install paths, Linux resolves
   `google-chrome` from PATH. Override with `UGR_CHROME_BIN=/path/to/chrome`.
4. Run `setup` and log in fresh on that machine.

The Chrome profile is **not portable between machines** on purpose: Google cookies
should not be cloned across devices, and a fresh login per machine keeps account risk
low. Everything else (code, docs, skill) travels with the repo.

## State layout

State lives outside the repo, in `~/.pi/agent/up-google-researcher-mcp-state/`:

| File | Contents |
| --- | --- |
| `chrome-profile/` | Dedicated Chrome profile, including Google cookies. Never commit. |
| `usage.json` | Query and fallback counter, limit events |
| `chrome-version.log` | Chrome version + timestamp on every attach (update-drift history) |
| `last-failure.png` | Screenshot of the most recent failed extraction, for post-mortems |
| `last-gemini-done` | Timestamp enforcing the +3s pacing gap |

The repo holds code only. `.gitignore` excludes `node_modules/` and logs.