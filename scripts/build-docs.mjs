// Build the static docs site: guides/*.md -> docs/*.html. Re-run after editing guides.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, basename } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const GUIDES = join(ROOT, 'guides');
const DOCS = join(ROOT, 'docs');

const PAGES = [
  ['index.html', 'Home'],
  ['getting-started.html', 'Getting started'],
  ['usage.html', 'Usage'],
  ['architecture.html', 'Architecture'],
  ['troubleshooting.html', 'Troubleshooting'],
  ['design-decisions.html', 'Design decisions'],
];

function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function inline(s) {
  let out = esc(s);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
  // internal doc links point at .md in guides/ but .html on the site
  out = out.replace(/href="([^"#?]+)\.md"/g, 'href="$1.html"');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return out;
}

function mdToHtml(md) {
  const lines = md.split('\n');
  const out = [];
  let i = 0;
  let listStack = []; // open list tags for nesting

  const closeLists = (toDepth = 0) => {
    while (listStack.length > toDepth) out.push(`</${listStack.pop()}>`);
  };

  while (i < lines.length) {
    const line = lines[i];

    if (line.startsWith('```')) {
      closeLists();
      const buf = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) buf.push(lines[i++]);
      i++;
      out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`);
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      closeLists();
      const lvl = heading[1].length;
      out.push(`<h${lvl}>${inline(heading[2])}</h${lvl}>`);
      i++;
      continue;
    }

    if (/^\s*---+\s*$/.test(line)) {
      closeLists();
      out.push('<hr>');
      i++;
      continue;
    }

    if (line.startsWith('|')) {
      closeLists();
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
      const cells = rows.map((r) => r.split('|').slice(1, -1).map((c) => c.trim()));
      const body = cells[1] && /^\|?[\s:|-]+\|?$/.test(rows[1]) ? cells.slice(2) : cells;
      let html = '<table><thead><tr>' + body[0].map((c) => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>';
      for (const r of body.slice(1)) html += '<tr>' + r.map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>';
      html += '</tbody></table>';
      out.push(html);
      continue;
    }

    const listItem = line.match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
    if (listItem) {
      const depth = Math.floor(listItem[1].length / 2);
      const tag = /^\d+\./.test(listItem[2]) ? 'ol' : 'ul';
      while (listStack.length > depth + 1) out.push(`</${listStack.pop()}>`);
      if (listStack.length < depth + 1) {
        out.push(`<${tag}>`);
        listStack.push(tag);
      }
      out.push(`<li>${inline(listItem[3])}</li>`);
      i++;
      continue;
    }

    if (line.startsWith('> ')) {
      closeLists();
      const buf = [];
      while (i < lines.length && lines[i].startsWith('> ')) buf.push(lines[i++].slice(2));
      out.push(`<blockquote><p>${inline(buf.join(' '))}</p></blockquote>`);
      continue;
    }

    if (line.trim() === '') {
      closeLists();
      i++;
      continue;
    }

    closeLists();
    const buf = [line];
    i++;
    while (i < lines.length && lines[i].trim() !== '' && !/^(#{1,4}\s|```|\||\s*([-*]|\d+\.)\s|> )/.test(lines[i])) buf.push(lines[i++]);
    out.push(`<p>${inline(buf.join(' '))}</p>`);
  }
  closeLists();
  return out.join('\n');
}

const style = readFileSync(join(ROOT, 'scripts', 'site.css'), 'utf8');
writeFileSync(join(DOCS, 'style.css'), style);

for (const file of readdirSync(GUIDES).filter((f) => f.endsWith('.md'))) {
  const name = basename(file, '.md');
  const target = name === 'index' ? 'index.html' : `${name}.html`;
  const nav = PAGES.map(([href, label]) =>
    `<a href="${href}"${href === target ? ' class="active"' : ''}>${label}</a>`).join('\n      ');
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>up-google-researcher-mcp - ${PAGES.find(([h]) => h === target)?.[1] ?? name}</title>
<link rel="stylesheet" href="style.css">
</head>
<body>
<nav>
  ${nav}
</nav>
<main>
${mdToHtml(readFileSync(join(GUIDES, file), 'utf8'))}
</main>
<footer>Generated from <code>guides/</code> by <code>scripts/build-docs.mjs</code>. Edit the markdown, re-run the script.</footer>
</body>
</html>
`;
  writeFileSync(join(DOCS, target), html);
  console.log('built', target);
}