#!/usr/bin/env node
// Build the static version documentation website from the Markdown sources.
//
// Sources:
//   docs/versions/README.md  -> web/docs/index.html
//   docs/versions/vX.Y.md    -> web/docs/vX.Y.html
//   CHANGELOG.md             -> web/docs/changelog.html
//   README.md                -> web/docs/readme.html
//   versions/README.md       -> web/docs/compilers.html
//
// Only a small Markdown subset is needed: headings, paragraphs, fenced code,
// tables, lists (including nested lists), bold, italic, inline code, and links.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT_DIR = 'web/docs';

const VERSIONS = ['1.0', '1.1', '1.2', '1.3', '1.4', '1.5', '1.6', '1.7', '1.8', '1.9', '1.10', '1.11', '1.12', '1.13', '1.14', '1.15', '1.16', '1.17', '1.18'];
const CURRENT_VERSION = '1.18';

const TARGETS = new Map([
  ['docs/versions/README.md', 'web/docs/index.html'],
  ['docs/language.md', 'web/docs.html'],
  ['docs/builtins.md', 'web/docs/builtins.html'],
  ['CHANGELOG.md', 'web/docs/changelog.html'],
  ['README.md', 'web/docs/readme.html'],
  ['versions/README.md', 'web/docs/compilers.html'],
]);
for (const version of VERSIONS) {
  TARGETS.set(`docs/versions/v${version}.md`, `web/docs/v${version}.html`);
}

// Anchors in docs/language.md that differ from web/docs.html section ids.
const CURRENT_DOC_ANCHORS = {
  '13-debug-logging': '13-debug-logging',
  '10-matrices-and-vectors': 'matrices',
  '11-grid-control': 'grid',
  '12-ticker-loops-and-live-variables': 'tickers',
  '10-grid-control': 'grid',
  '11-ticker-loops-and-live-variables': 'tickers',
  '10-ticker-loops-and-live-variables': 'tickers',
  'plot-styles-and-colors': 'plots',
  '9-plots': 'plots',
  '8-sums-and-products': 'sums',
  'versions': 'programs',
};

const PAGES = [
  {
    src: 'docs/versions/README.md',
    out: 'web/docs/index.html',
    eyebrow: 'Documentation versions',
    heroTitle: 'Desmoscript version docs',
    description: 'Reference pages for every Desmoscript language version, with links to the saved compilers.',
    version: null,
  },
  ...VERSIONS.map((version) => ({
    src: `docs/versions/v${version}.md`,
    out: `web/docs/v${version}.html`,
    eyebrow: `Language reference · v${version}`,
    heroTitle: null,
    description: `Reference for Desmoscript v${version}: what the saved v${version} compiler supports.`,
    version,
  })),
  {
    src: 'docs/builtins.md',
    out: 'web/docs/builtins.html',
    eyebrow: 'Reference',
    heroTitle: 'Built-in functions and constants',
    description: 'Docstrings and summaries for every Desmoscript built-in function, special form, color helper, and constant.',
    version: null,
  },
  {
    src: 'CHANGELOG.md',
    out: 'web/docs/changelog.html',
    eyebrow: 'History',
    heroTitle: 'Changelog',
    description: 'Language history for Desmoscript: what each version adds.',
    version: null,
  },
  {
    src: 'README.md',
    out: 'web/docs/readme.html',
    eyebrow: 'Overview',
    heroTitle: 'Desmoscript',
    description: 'Desmoscript overview, quick start, language tour, and project layout.',
    version: null,
  },
  {
    src: 'versions/README.md',
    out: 'web/docs/compilers.html',
    eyebrow: 'Saved compilers',
    heroTitle: 'Saved compiler versions',
    description: 'How the saved Desmoscript compiler snapshots are organised and how to load old programs.',
    version: null,
  },
];

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[`*_]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function stripMarkdown(text) {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1');
}

function rewriteUrl(url, srcRel) {
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url)) return url;

  const hashIndex = url.indexOf('#');
  const rawPath = hashIndex === -1 ? url : url.slice(0, hashIndex);
  const hash = hashIndex === -1 ? '' : url.slice(hashIndex + 1);
  const target = posix.normalize(posix.join(posix.dirname(srcRel), rawPath));

  let mapped = TARGETS.get(target);
  if (!mapped) {
    mapped = target; // Static asset, such as docs/playground.png.
  }

  let rel = posix.relative(OUT_DIR, mapped);
  if (!rel) rel = '.';

  if (hash) {
    if (mapped === 'web/docs.html') {
      const anchor = CURRENT_DOC_ANCHORS[hash];
      if (anchor) rel += `#${anchor}`;
    } else if (mapped.startsWith('web/docs/')) {
      rel += `#${hash}`;
    }
  }
  return rel;
}

function renderInline(text, ctx) {
  const tokens = [];
  const keep = (html) => {
    const token = `\u0000${tokens.length}\u0000`;
    tokens.push(html);
    return token;
  };

  let work = String(text);

  // Inline code spans first, so their contents are never parsed as Markdown.
  work = work.replace(/`([^`]+)`/g, (_, code) => keep(`<code>${escapeHtml(code)}</code>`));

  // Images and links.
  work = work.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, url) =>
    keep(`<img src="${escapeHtml(rewriteUrl(url, ctx.src))}" alt="${escapeHtml(alt)}" />`),
  );
  work = work.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
    const href = escapeHtml(rewriteUrl(url, ctx.src));
    return keep(`<a href="${href}">${formatEmphasis(escapeHtml(label))}</a>`);
  });

  work = formatEmphasis(escapeHtml(work));

  return work.replace(/\u0000(\d+)\u0000/g, (_, index) => tokens[Number(index)]);
}

function formatEmphasis(escaped) {
  return escaped
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?=[^*\w]|$)/g, '$1<em>$2</em>');
}

function splitTableRow(line) {
  let text = line.trim();
  if (text.startsWith('|')) text = text.slice(1);
  if (text.endsWith('|') && text[text.length - 2] !== '\\') text = text.slice(0, -1);

  const cells = [];
  let current = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\' && text[i + 1] === '|') {
      current += '|';
      i++;
      continue;
    }
    if (ch === '|') {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function renderCodeBlock(code, lang) {
  const isDesmos = lang === 'desmos';
  return `<pre class="docs-code${isDesmos ? '' : ' is-output'}"><code>${escapeHtml(code)}</code></pre>`;
}

function parseList(lines, start, ctx) {
  const first = lines[start].match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
  const baseIndent = first[1].length;
  const tag = /^\d+\./.test(first[2]) ? 'ol' : 'ul';
  let html = `<${tag} class="docs-list">\n`;
  let item = null;
  let i = start;

  const finishItem = () => {
    if (!item) return;
    html += `<li>${renderInline(item.text.join(' '), ctx)}${item.extra}</li>\n`;
    item = null;
  };

  while (i < lines.length) {
    const line = lines[i];
    const match = line.match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
    const indent = line.match(/^(\s*)/)[1].length;

    if (!line.trim()) {
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      if (j >= lines.length) {
        i = j;
        break;
      }
      const next = lines[j];
      const nextIndent = next.match(/^(\s*)/)[1].length;
      const nextIsItem = /^\s*([-*]|\d+\.)\s+/.test(next);
      if (nextIndent > baseIndent && (nextIsItem || /^\s*```/.test(next))) {
        i = j;
        continue;
      }
      if (nextIsItem && nextIndent === baseIndent) {
        i = j;
        continue;
      }
      break;
    }

    if (match && match[1].length === baseIndent) {
      finishItem();
      item = { text: [match[3]], extra: '' };
      i++;
      continue;
    }

    if (match && match[1].length > baseIndent) {
      const nested = parseList(lines, i, ctx);
      if (item) item.extra += `\n${nested.html}`;
      else html += nested.html;
      i = nested.next;
      continue;
    }

    if (/^\s*```/.test(line) && indent > baseIndent) {
      const fenceIndent = indent;
      const lang = line.trim().replace(/^```/, '').trim();
      const codeLines = [];
      i++;
      while (i < lines.length) {
        const currentLine = lines[i];
        if (/^\s*```\s*$/.test(currentLine)) {
          i++;
          break;
        }
        const leading = currentLine.match(/^(\s*)/)[1].length;
        codeLines.push(currentLine.slice(Math.min(fenceIndent, leading)));
        i++;
      }
      const block = renderCodeBlock(codeLines.join('\n'), lang);
      if (item) item.extra += `\n${block}`;
      else html += `${block}\n`;
      continue;
    }

    if (indent > baseIndent) {
      if (item) item.text.push(line.trim());
      i++;
      continue;
    }

    break;
  }

  finishItem();
  html += `</${tag}>\n`;
  return { html, next: i };
}

function renderMarkdown(markdown, ctx) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let title = null;
  let html = '';
  let sectionOpen = false;
  const toc = [];
  const usedSlugs = new Map();

  const uniqueSlug = (text) => {
    const base = slugify(stripMarkdown(text)) || 'section';
    const count = usedSlugs.get(base) || 0;
    usedSlugs.set(base, count + 1);
    return count === 0 ? base : `${base}-${count + 1}`;
  };

  const openSection = (id) => {
    if (sectionOpen) html += '</section>\n';
    html += `<section class="docs-section"${id ? ` id="${id}"` : ''}>\n`;
    sectionOpen = true;
  };
  const closeSection = () => {
    if (sectionOpen) {
      html += '</section>\n';
      sectionOpen = false;
    }
  };

  openSection(null);
  let i = 0;

  const blockStart = (line) =>
    /^\s*(#{1,4}\s|```)/.test(line) ||
    /^\s*\|/.test(line) ||
    /^(\s*)([-*]|\d+\.)\s+/.test(line);

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code block.
    if (/^\s*```/.test(line)) {
      const lang = line.trim().replace(/^```/, '').trim();
      const codeLines = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      html += `${renderCodeBlock(codeLines.join('\n'), lang)}\n`;
      continue;
    }

    // Heading.
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2].trim();
      i++;
      if (level === 1 && title === null) {
        title = stripMarkdown(text);
        continue;
      }
      if (level === 2) {
        const id = uniqueSlug(text);
        toc.push({ id, label: stripMarkdown(text) });
        openSection(id);
        html += `<h2>${renderInline(text, ctx)}</h2>\n`;
        continue;
      }
      const id = uniqueSlug(text);
      if (level === 3) {
        html += `<h3 id="${id}">${renderInline(text, ctx)}</h3>\n`;
      } else {
        html += `<h4 id="${id}">${renderInline(text, ctx)}</h4>\n`;
      }
      continue;
    }

    // Table.
    if (/^\s*\|/.test(line)) {
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        rows.push(lines[i]);
        i++;
      }
      if (rows.length >= 2) {
        const header = splitTableRow(rows[0]);
        const bodyRows = rows.slice(2).map(splitTableRow);
        html += '<div class="docs-table-wrap">\n<table class="docs-table">\n<thead>\n<tr>';
        html += header.map((cell) => `<th>${renderInline(cell, ctx)}</th>`).join('');
        html += '</tr>\n</thead>\n<tbody>\n';
        for (const row of bodyRows) {
          html += `<tr>${row.map((cell) => `<td>${renderInline(cell, ctx)}</td>`).join('')}</tr>\n`;
        }
        html += '</tbody>\n</table>\n</div>\n';
      }
      continue;
    }

    // List.
    if (/^(\s*)([-*]|\d+\.)\s+/.test(line)) {
      const list = parseList(lines, i, ctx);
      html += list.html;
      i = list.next;
      continue;
    }

    // Paragraph.
    const paragraph = [];
    while (i < lines.length && lines[i].trim() && !blockStart(lines[i])) {
      paragraph.push(lines[i].trim());
      i++;
    }
    if (paragraph.length > 0) {
      html += `<p>${renderInline(paragraph.join(' '), ctx)}</p>\n`;
    }
  }

  closeSection();
  return { title, toc, html };
}

function versionNav(activeVersion) {
  const links = VERSIONS.map((version) => {
    const active = version === activeVersion;
    return `<a href="v${version}.html"${active ? ' class="active" aria-current="page"' : ''}>v${version}</a>`;
  }).join('\n            ');
  return links;
}

function renderPage(page, markdown) {
  const ctx = { src: page.src };
  const rendered = renderMarkdown(markdown, ctx);
  const title = page.heroTitle || rendered.title || 'Desmoscript documentation';
  const versionLabel = page.version || CURRENT_VERSION;

  const tocHtml = rendered.toc
    .map((entry) => `<a href="#${entry.id}">${escapeHtml(entry.label)}</a>`)
    .join('\n            ');

  const actions = [
    `<a class="btn btn-primary" href="../index.html">Open the playground</a>`,
  ];
  if (page.out !== 'web/docs/index.html') {
    actions.push(`<a class="btn btn-outline" href="index.html">All version docs</a>`);
  }
  if (page.out !== 'web/docs.html') {
    actions.push(`<a class="btn btn-outline" href="../docs.html">Current reference (v${CURRENT_VERSION})</a>`);
  }

  const footerVersion = page.version ? `Desmoscript v${page.version}` : `Desmoscript v${CURRENT_VERSION}`;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="description" content="${escapeHtml(page.description)}" />
    <title>${escapeHtml(rendered.title || title)} · Desmoscript</title>
    <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%230e1c17'/%3E%3Cpath d='M10 44c8-22 16-28 22-18s14 8 22-12' fill='none' stroke='%235eead4' stroke-width='6' stroke-linecap='round'/%3E%3C/svg%3E" />
    <link rel="stylesheet" href="../style.css" />
    <link rel="stylesheet" href="../docs.css" />
  </head>
  <body class="docs-page">
    <header class="topbar">
      <a class="brand" href="../index.html" aria-label="Desmoscript playground">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 36 36" width="32" height="32" fill="none">
            <rect width="36" height="36" rx="9" fill="#0e1c17" />
            <path d="M5 25c4.5-12.5 9-16 12.5-10.5S24 19 31 7.5" stroke="#5eead4" stroke-width="3.2" stroke-linecap="round" />
            <circle cx="11" cy="25" r="2.2" fill="#f4b860" />
          </svg>
        </span>
        <span class="brand-text">
          <span class="brand-name">Desmoscript</span>
          <span class="brand-tag">write math · get Desmos</span>
        </span>
      </a>
      <nav class="topnav" aria-label="Main">
        <a class="btn btn-ghost" href="../index.html">
          <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15.5 10 4l6 11.5M6.4 11.5h7.2"/></svg>
          Playground
        </a>
        <a class="btn btn-dark" href="https://www.desmos.com/calculator" target="_blank" rel="noopener">
          Open Desmos
          <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 13 13 7M8 7h5v5"/></svg>
        </a>
      </nav>
    </header>

    <div class="docs-layout">
      <aside class="docs-sidebar" aria-label="On this page">
        <div class="docs-side-card">
          <span class="docs-side-title">Versions</span>
          <nav class="docs-toc docs-version-nav" aria-label="Documentation versions">
            ${versionNav(page.version)}
          </nav>
          <span class="docs-side-title docs-side-title-sep">On this page</span>
          <nav class="docs-toc" id="docsToc" aria-label="Documentation sections">
            ${tocHtml}
          </nav>
          <div class="docs-side-foot">
            <span>Desmoscript v${versionLabel}</span>
            <a href="index.html">All version docs</a>
            <a href="../docs.html">Current reference (v${CURRENT_VERSION})</a>
            <a href="../index.html">Playground</a>
          </div>
        </div>
      </aside>

      <main class="docs-main">
        <header class="docs-hero">
          <span class="eyebrow">${escapeHtml(page.eyebrow)}</span>
          <h1>${escapeHtml(title)}</h1>
          <div class="docs-hero-actions">
            ${actions.join('\n            ')}
          </div>
        </header>

        ${rendered.html}
        <footer class="docs-footer">
          <span>${footerVersion} · MIT License</span>
          <span><a href="../index.html">← Back to the playground</a> · <a href="index.html">All version docs</a></span>
        </footer>
      </main>
    </div>

    <script type="module" src="../docs.js"></script>
  </body>
</html>
`;
}

async function build() {
  await mkdir(join(ROOT, OUT_DIR), { recursive: true });
  for (const page of PAGES) {
    const markdown = await readFile(join(ROOT, page.src), 'utf8');
    const html = renderPage(page, markdown);
    const outPath = join(ROOT, page.out);
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, html, 'utf8');
    console.log(`built ${page.out}`);
  }
}

build().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
