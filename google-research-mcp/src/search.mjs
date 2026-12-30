import { chromium } from 'playwright-core';
import { CDP_URL } from './chrome-manager.mjs';

async function withPage(fn) {
  const browser = await chromium.connectOverCDP(CDP_URL, { timeout: 15_000 });
  try {
    const ctx = browser.contexts()[0] ?? (await browser.newContext());
    // Dedicated profile: sweep orphan tabs from killed runs before opening one.
    for (const p of ctx.pages()) await p.close().catch(() => {});
    const page = await ctx.newPage();
    try {
      return await fn(page);
    } finally {
      await page.close().catch(() => {});
    }
  } finally {
    await browser.close().catch(() => {});
  }
}

export async function webSearch(query) {
  return withPage(async (page) => {
    await page.goto(`https://www.google.com/search?q=${encodeURIComponent(query)}&hl=en&gl=us`, {
      waitUntil: 'domcontentloaded',
      timeout: 60_000,
    });
    await page.waitForTimeout(2000);
    const results = await page.$$eval('a h3', (h3s) =>
      h3s.slice(0, 8).map((h3) => {
        const a = h3.closest('a');
        const holder = a?.closest('div.g, div[data-sokoban-container]') ?? a?.parentElement;
        const snippet = holder?.innerText?.replace(h3.innerText, '').trim().slice(0, 200) ?? '';
        return { title: h3.innerText.trim(), url: a?.href ?? '', snippet };
      }).filter((r) => r.url.startsWith('http'))
    );
    if (!results.length) {
      return { ok: false, source: 'google-chrome-search', reason: 'no-results-possible-challenge', screenshot: await page.screenshot() };
    }
    const text = results.map((r) => `- [${r.title}](${r.url})\n  ${r.snippet}`).join('\n');
    return { ok: true, source: 'google-chrome-search', text };
  });
}

export async function fetchPage(url, screenshot = false) {
  return withPage(async (page) => {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.waitForTimeout(2000);
    if (screenshot) return { ok: true, source: 'chrome-page', screenshot: await page.screenshot() };
    const text = (await page.locator('body').innerText().catch(() => ''))?.slice(0, 20_000);
    return { ok: true, source: 'chrome-page', text };
  });
}