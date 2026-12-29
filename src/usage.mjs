import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { STATE_DIR } from './chrome-manager.mjs';

const USAGE_FILE = join(STATE_DIR, 'usage.json');
const MAX_EVENTS = 500;

function load() {
  if (!existsSync(USAGE_FILE)) return { events: [] };
  try {
    return JSON.parse(readFileSync(USAGE_FILE, 'utf8'));
  } catch {
    return { events: [] };
  }
}

function save(data) {
  data.events = data.events.slice(-MAX_EVENTS);
  writeFileSync(USAGE_FILE, JSON.stringify(data, null, 2));
}

export function record(tool, status) {
  const data = load();
  data.events.push({ ts: Date.now(), tool, status });
  save(data);
}

export function report() {
  const now = Date.now();
  const hourAgo = now - 3600_000;
  const dayAgo = now - 86_400_000;
  const events = load().events;
  const inWindow = (from) => events.filter((e) => e.ts >= from);
  const count = (list, tool) => list.filter((e) => e.tool === tool).length;
  const limits = events.filter((e) => e.status === 'limit');
  const fallbacks = (list) =>
    list.filter((e) => e.tool.startsWith('fallback:'))
      .reduce((acc, e) => { acc[e.tool.slice('fallback:'.length)] = (acc[e.tool.slice('fallback:'.length)] ?? 0) + 1; return acc; }, {});
  return {
    lastHour: { gemini_ask: count(inWindow(hourAgo), 'gemini_ask'), total: inWindow(hourAgo).length, fallbacks: fallbacks(inWindow(hourAgo)) },
    lastDay: { gemini_ask: count(inWindow(dayAgo), 'gemini_ask'), total: inWindow(dayAgo).length, fallbacks: fallbacks(inWindow(dayAgo)) },
    limitEvents: limits.length,
    lastLimitAt: limits.length ? new Date(limits[limits.length - 1].ts).toISOString() : null,
  };
}