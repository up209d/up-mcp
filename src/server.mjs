import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { ensureRunning } from './chrome-manager.mjs';
import { geminiAsk } from './gemini.mjs';
import { webSearch, fetchPage } from './search.mjs';
import { record, report } from './usage.mjs';

// Serialize gemini queries; the pacing gap is enforced inside geminiAsk.
let geminiQueue = Promise.resolve();

function textResult(obj) {
  return { content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }] };
}

function imageResult(note, buffer) {
  return {
    content: [
      { type: 'text', text: note },
      { type: 'image', data: buffer.toString('base64'), mimeType: 'image/png' },
    ],
  };
}

const server = new McpServer({ name: 'up-google-researcher-mcp', version: '0.1.0' });

server.registerTool('gemini_ask', {
  description: 'Ask the Gemini web UI (real logged-in Chrome) a research question and get the answer text. Falls back to a screenshot for the model to read if DOM extraction fails.',
  inputSchema: {
    prompt: z.string().describe('The question or research request'),
    target: z.enum(['gemini', 'aistudio']).optional().describe('Which Google UI to use, default gemini app'),
  },
}, async ({ prompt, target }) => {
  await ensureRunning();
  const run = () => geminiAsk(prompt, target ?? 'gemini');
  const result = await (geminiQueue = geminiQueue.then(run, run));
  if (result.screenshot) {
    record('gemini_ask', result.limited ? 'limit' : result.ok ? 'vision-fallback' : 'failed');
    return imageResult(
      JSON.stringify({
        source: result.source,
        extraction: 'vision',
        limited: result.limited,
        reason: result.reason ?? null,
        note: 'DOM extraction failed; read the screenshot below',
      }),
      result.screenshot,
    );
  }
  record('gemini_ask', result.limited ? 'limit' : 'ok');
  return textResult({
    source: result.source,
    extraction: result.extraction ?? 'dom',
    limited: result.limited,
    answer: result.text ?? null,
    reason: result.reason ?? null,
  });
});

server.registerTool('web_search', {
  description: 'Search Google with the real Chrome and return top result titles, URLs and snippets as markdown.',
  inputSchema: { query: z.string() },
}, async ({ query }) => {
  await ensureRunning();
  const r = await webSearch(query);
  record('web_search', r.ok ? 'ok' : 'failed');
  return r.screenshot ? imageResult(`web_search("${query}"): no results parsed, possible challenge page.`, r.screenshot) : textResult(r);
});

server.registerTool('fetch_page', {
  description: 'Fetch a URL with the real Chrome and return rendered page text (or a screenshot when screenshot=true).',
  inputSchema: { url: z.string(), screenshot: z.boolean().optional() },
}, async ({ url, screenshot }) => {
  await ensureRunning();
  const r = await fetchPage(url, screenshot);
  record('fetch_page', r.ok ? 'ok' : 'failed');
  return r.screenshot ? imageResult(`fetch_page(${url}) screenshot:`, r.screenshot) : textResult(r);
});

server.registerTool('record_fallback', {
  description: 'Record a research fallback use (agy CLI or built-in web search) in the local usage counter, so fallback consumption shows up alongside UI queries.',
  inputSchema: {
    source: z.enum(['agy', 'built-in-search']).describe('Which fallback path produced the answer'),
    status: z.enum(['ok', 'failed', 'limit']).optional(),
  },
}, async ({ source, status }) => {
  record(`fallback:${source}`, status ?? 'ok');
  return textResult({ recorded: `fallback:${source}` });
});

server.registerTool('report_usage', {
  description: 'Local usage counter: gemini_ask calls in the last hour/day, limit events, last limit time.',
  inputSchema: {},
}, async () => {
  return textResult(report());
});

const transport = new StdioServerTransport();
await server.connect(transport);