import { existsSync, readFileSync, writeFileSync } from 'node:fs';
// Fallback screenshots are also saved for post-mortem debugging.
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { CDP_URL, STATE_DIR } from './chrome-manager.mjs';

const PACING_FILE = join(STATE_DIR, 'last-gemini-done');
const MIN_GAP_MS = 3000; // +3s after each completed query, per spec
const HARD_DEADLINE_MS = 180_000; // whole operation never hangs past 3 minutes
const WAIT_MS = 150_000; // max per response wait

const LIMIT_RE = /(reached your (limit|capacity)|try again later|you've hit|quota|rate.?limit|too many requests)/i;

// Verified against the live Gemini app DOM (Angular, 2026): response lives in
// div.markdown inside MESSAGE-CONTENT; response-footer gets .complete when done.
const RESPONSE_CONTAINERS = [
  'div.markdown',
  'message-content',
  '.model-response-text',
  '.response-content',
];
const COMPLETE_SEL = '.response-footer.complete';
// Real composer is the Quill editor labelled for prompts; the other contenteditable
// is an offscreen clipboard hack. aria-label first, then retry loop below.
const COMPOSERS = [
  'div[contenteditable="true"][aria-label*="prompt" i]',
  'div[contenteditable="true"].ql-editor',
  'div[contenteditable="true"]',
  'textarea',
];

// One persistent work tab per target; the profile is dedicated, so anything
// else open in it is an orphan from a killed run and gets swept.
async function getWorkTab(ctx, target) {
  const host = target === 'aistudio' ? 'aistudio.google.com' : 'gemini.google.com';
  let work = null;
  for (const p of ctx.pages()) {
    if (p.url().startsWith(`https://${host}`)) {
      if (work) await p.close().catch(() => {});
      else work = p;
    } else {
      await p.close().catch(() => {});
    }
  }
  return work ?? (await ctx.newPage());
}

async function visibleFirst(page, sel) {
  const loc = page.locator(sel);
  const n = await loc.count().catch(() => 0);
  for (let i = 0; i < n; i++) {
    const l = loc.nth(i);
    if (await l.isVisible().catch(() => false)) return l;
  }
  return null;
}

async function findComposer(page) {
  for (let attempt = 0; attempt < 10; attempt++) {
    for (const sel of COMPOSERS) {
      const loc = await visibleFirst(page, sel);
      if (loc) return loc;
    }
    // Onboarding screen can lag; dismiss it again and wait.
    const start = await visibleFirst(page, 'button:has-text("Let\'s get started")');
    if (start) await start.click().catch(() => {});
    await page.waitForTimeout(2000);
  }
  return null;
}

async function extractResponse(page) {
  for (const sel of RESPONSE_CONTAINERS) {
    const loc = page.locator(sel).last();
    if (await loc.count().catch(() => 0)) {
      const text = (await loc.innerText().catch(() => ''))?.trim();
      if (text && text.length > 20) return text;
    }
  }
  return null;
}

async function isComplete(page) {
  return (await page.locator(COMPLETE_SEL).count().catch(() => 0)) > 0;
}

// DOM-independent fallback: body text between the user bubble and the static
// footer line. Works regardless of how Gemini wraps the response.
// Geometry-based extraction: visible text living between the user bubble's
// bottom edge and the composer's top edge is the response region. Text search
// is ambiguous here because the prompt text appears in several visible spots.
async function bodySlice(page, prompt) {
  return page.evaluate(() => {
    const uqs = document.querySelectorAll('.user-query-container');
    const uq = uqs[uqs.length - 1];
    if (!uq) return null;
    const uqRect = uq.getBoundingClientRect();
    const comp = document.querySelector('div[contenteditable="true"][aria-label*="prompt" i]');
    const compTop = comp ? comp.getBoundingClientRect().top : Infinity;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let out = '';
    while (walker.nextNode()) {
      const n = walker.currentNode;
      const el = n.parentElement;
      if (!el) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.top >= uqRect.bottom - 5 && r.bottom <= compTop + 5) out += n.textContent;
    }
    // Strip the screen-reader label that renders next to the response.
    return out.replace(/^Gemini said\s*:?\s*/, '').trim() || null;
  });
}

// Done when structured extraction finds a complete-marked response, or when the
// body slice is non-empty and stable across two polls (streaming changes it).
async function waitForResponse(page, prompt, deadline) {
  const end = deadline ?? Date.now() + WAIT_MS;
  let prev = null;
  let stableSince = 0;
  while (Date.now() < end) {
    await page.waitForTimeout(4000);
    const structured = (await isComplete(page)) ? await extractResponse(page) : null;
    if (structured) return structured;
    const slice = await bodySlice(page);
    if (slice) {
      if (slice === prev && Date.now() - stableSince >= 4000) return slice;
      prev = slice;
      stableSince = Date.now();
    } else {
      prev = null;
    }
  }
  return (await extractResponse(page)) ?? (await bodySlice(page, prompt));
}

// The user query bubble appearing proves the message was submitted.
async function waitForSent(page, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await page.waitForTimeout(2000);
    if (await page.locator('.user-query-container').count().catch(() => 0)) return true;
  }
  return false;
}

async function enforcePacing() {
  if (!existsSync(PACING_FILE)) return;
  const last = Number(readFileSync(PACING_FILE, 'utf8'));
  const wait = last + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}

export async function geminiAsk(prompt, target = 'gemini') {
  await enforcePacing();
  const source = target === 'aistudio' ? 'aistudio' : 'gemini-app';
  const url = target === 'aistudio'
    ? 'https://aistudio.google.com/prompts/new_chat'
    : 'https://gemini.google.com/app';

  const deadline = Date.now() + HARD_DEADLINE_MS;
  const browser = await chromium.connectOverCDP(CDP_URL, { timeout: 15_000 });
  try {
    const ctx = browser.contexts()[0] ?? (await browser.newContext());
    const page = await getWorkTab(ctx, target);
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await page.waitForTimeout(2000);
      // Fresh profile lands on an onboarding screen; dismiss it first.
      const start = await visibleFirst(page, 'button:has-text("Let\'s get started")');
      if (start) await start.click().catch(() => {});
      await page.waitForTimeout(1500);
      // Fresh conversation per query when the sidebar offers it.
      const newChat = await visibleFirst(page, 'button:has-text("New chat"), a:has-text("New chat"), [aria-label*="new chat" i]');
      if (newChat) await newChat.click().catch(() => {});
      await page.waitForTimeout(1000);

      const composer = await findComposer(page);
      if (!composer) {
        return { ok: false, source, extraction: 'none', reason: 'composer-not-found', screenshot: await page.screenshot() };
      }
      await composer.click();
      await page.keyboard.type(prompt, { delay: 15 });
      await page.keyboard.press('Enter');

      // Fail fast if the send did not land, instead of burning the full wait.
      const sent = await waitForSent(page, 15_000);
      if (!sent) {
        const send = await visibleFirst(page, 'button[aria-label*="send" i], button[type="submit"]');
        if (send) await send.click().catch(() => {});
        const sent2 = await waitForSent(page, 15_000);
        if (!sent2) {
          const shot = await page.screenshot();
          writeFileSync(join(STATE_DIR, 'last-failure.png'), shot);
          return { ok: false, source, extraction: 'none', reason: 'send-failed', screenshot: shot };
        }
      }

      let text = await waitForResponse(page, prompt, deadline);

      const pageText = text ?? (await page.locator('body').innerText().catch(() => ''));
      const limited = LIMIT_RE.test(pageText);
      writeFileSync(PACING_FILE, String(Date.now()));

      if (text) return { ok: true, source, extraction: 'dom', limited, text };
      const shot = await page.screenshot();
      writeFileSync(join(STATE_DIR, 'last-failure.png'), shot);
      return { ok: false, source, extraction: 'vision', limited, reason: 'extraction-failed', screenshot: shot };
    } catch (e) {
      // Google hanging or any page error becomes a structured failure, not a hang.
      const shot = await page.screenshot().catch(() => null);
      if (shot) writeFileSync(join(STATE_DIR, 'last-failure.png'), shot);
      return { ok: false, source, extraction: 'none', limited: false, reason: `error: ${e.message}`, screenshot: shot ?? undefined };
    } finally {
      // Work tab stays open on purpose: one tab total, reused by every query.
    }
  } finally {
    await browser.close().catch(() => {}); // detach CDP, keep Chrome alive
  }
}