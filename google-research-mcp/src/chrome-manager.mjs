import { spawn, execSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { join } from 'node:path';

export const STATE_DIR = join(homedir(), '.pi', 'agent', 'up-google-researcher-mcp-state');
export const PROFILE_DIR = join(STATE_DIR, 'chrome-profile');
export const VERSION_LOG = join(STATE_DIR, 'chrome-version.log');
export const CDP_PORT = 9333;
export const CDP_URL = `http://127.0.0.1:${CDP_PORT}`;

mkdirSync(PROFILE_DIR, { recursive: true });

// Cross-machine: macOS/Windows fixed paths, Linux via PATH. Override with UGR_CHROME_BIN.
function detectChromeBin() {
  if (process.env.UGR_CHROME_BIN) return process.env.UGR_CHROME_BIN;
  const p = platform();
  if (p === 'darwin') return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (p === 'win32') return join(process.env['PROGRAMFILES'] ?? 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe');
  return 'google-chrome';
}
export const CHROME_BIN = detectChromeBin();

// Resident instance runs headless so it never interrupts the desktop.
// UA override + AutomationControlled off keep the fingerprint close to normal Chrome.
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const HEADLESS_ARGS = [
  '--headless=new',
  `--user-agent=${UA}`,
  '--disable-blink-features=AutomationControlled',
];

const BASE_ARGS = [
  `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${PROFILE_DIR}`,
  '--remote-allow-origins=*',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-background-mode',
];

export async function probe() {
  try {
    const res = await fetch(`${CDP_URL}/json/version`, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function logVersion(info) {
  if (!info) return;
  appendFileSync(VERSION_LOG, `${new Date().toISOString()}\t${info['Browser']}\t${info['WebKit-Protocol-Version'] ?? '?'}\n`);
}

function spawnChrome(args) {
  const child = spawn(CHROME_BIN, args, { detached: true, stdio: 'ignore' });
  child.unref();
}

export async function ensureRunning() {
  const existing = await probe();
  if (existing) {
    logVersion(existing);
    return { started: false, info: existing };
  }
  spawnChrome([...BASE_ARGS, ...HEADLESS_ARGS]);
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const info = await probe();
    if (info) {
      logVersion(info);
      return { started: true, info };
    }
  }
  throw new Error(`Chrome did not come up on CDP port ${CDP_PORT}`);
}

// One-time, the only headed moment: visible window for manual Google login.
export async function setupLogin() {
  await stop();
  spawnChrome(BASE_ARGS);
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (await probe()) break;
  }
  const { chromium } = await import('playwright-core');
  const browser = await chromium.connectOverCDP(CDP_URL);
  const ctx = browser.contexts()[0] ?? (await browser.newContext());
  await ctx.newPage().then((p) => p.goto('https://gemini.google.com/app', { waitUntil: 'domcontentloaded' }));
  await ctx.newPage().then((p) => p.goto('https://aistudio.google.com/prompts/new_chat', { waitUntil: 'domcontentloaded' }));
  await browser.close();
  console.log('Headed Chrome is up with two tabs. Log into Google, then: node src/chrome-manager.mjs verify');
  console.log('After login, run: node src/chrome-manager.mjs restart  (switches to headless background mode)');
}

export async function verifyLogin() {
  const info = await probe();
  if (!info) return { running: false, loggedIn: false };
  const { chromium } = await import('playwright-core');
  const browser = await chromium.connectOverCDP(CDP_URL);
  const ctx = browser.contexts()[0];
  const cookies = await ctx.cookies(['https://www.google.com', 'https://accounts.google.com']);
  await browser.close();
  const names = cookies.map((c) => c.name);
  const loggedIn = names.includes('SID') || names.includes('SSID') || names.includes('LSID');
  return { running: true, loggedIn, cookieNames: names.slice(0, 10) };
}

export async function stop() {
  try {
    if (platform() === 'win32') {
      execSync(`taskkill /FI "WINDOWTITLE eq *" /IM chrome.exe 2>nul`, { stdio: 'ignore' });
    } else {
      execSync(`pkill -f "remote-debugging-port=${CDP_PORT}" 2>/dev/null || true`, { stdio: 'ignore' });
    }
  } catch {
    // already dead
  }
  await new Promise((r) => setTimeout(r, 1000));
}

const isMain = process.argv[1] && process.argv[1].endsWith('chrome-manager.mjs');
const cmd = isMain ? process.argv[2] : null;
if (cmd === 'status') {
  const info = await probe();
  console.log(info ? `running: ${info['Browser']}` : 'not running');
} else if (cmd === 'start') {
  const r = await ensureRunning();
  console.log(r.started ? `started (headless): ${r.info['Browser']}` : `already running: ${r.info['Browser']}`);
} else if (cmd === 'setup') {
  await setupLogin();
} else if (cmd === 'verify') {
  console.log(JSON.stringify(await verifyLogin(), null, 2));
} else if (cmd === 'restart') {
  await stop();
  const r = await ensureRunning();
  console.log(`restarted (headless): ${r.info['Browser']}`);
} else if (cmd === 'stop') {
  await stop();
  console.log('stopped');
} else if (cmd === null && isMain) {
  console.log('usage: chrome-manager.mjs status|start|setup|verify|restart|stop');
  process.exitCode = 1;
}