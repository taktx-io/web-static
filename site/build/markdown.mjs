// Markdown → HTML for one document, with the site's conventions:
//   - internal links are written as virtual paths ("/expertise/software-architecture.md") and become
//     language-specific URLs with data-vpath; unknown targets fail the build;
//   - the first paragraph after the h1 is the lead;
//   - fenced blocks `commands`, `routes` and `status` render clickable terminal rows;
//   - HTML in content is limited to <span class="hl"> for highlighted headline words.

import { Marked } from 'marked';
import { vpathToUrl, dirOf } from '../lib/routes.mjs';
import { commandTarget } from '../lib/links.mjs';

export const escapeHtml = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const slugify = (s) => s.toLowerCase()
  .normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/<[^>]+>/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const ALLOWED_HTML = /^<\/?span( class="hl")?>$/;

/**
 * @param {string} body markdown
 * @param {{ vpath: string, lang: string, vfs: import('../lib/vfs.mjs').Vfs, strings: object }} ctx
 * @returns {{ html: string, text: string, links: string[] }}
 */
export function renderMarkdown(body, ctx) {
  const { vfs, lang, strings } = ctx;
  const errors = [];
  const internal = (href) => {
    const hit = vfs.lookup(href, '');
    if (hit.kind === 'missing') { errors.push(`broken internal link ${href}`); return { url: href, vpath: href }; }
    const vpath = hit.kind === 'dir' ? hit.vpath + 'README.md' : hit.vpath;
    return { url: vpathToUrl(hit.vpath, lang), vpath };
  };

  const rows = (text) => text.trim().split('\n').map((line) => line.split('|').map((c) => c.trim()));

  const blocks = {
    commands(text) {
      const items = rows(text).map(([cmd, desc]) => {
        const target = commandTarget(cmd, vfs, dirOf(ctx.vpath));
        if (!target) { errors.push(`command tile "${cmd}" does not resolve`); return ''; }
        return `<a class="command-tile" href="${target.url}" data-cmd="${escapeHtml(cmd)}" data-vpath="${target.vpath}">`
          + `<code>${escapeHtml(cmd)}</code><span class="desc">${escapeHtml(desc)}</span><span class="enter" aria-hidden="true">↵</span></a>`;
      });
      return `<div class="commands">${items.join('')}</div>\n`;
    },
    routes(text) {
      const items = rows(text).map(([href, title, desc]) => {
        const t = internal(href);
        return `<a class="route" href="${t.url}" data-vpath="${t.vpath}"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(desc)}</span></a>`;
      });
      return `<div class="routes">${items.join('')}</div>\n`;
    },
    status(text) {
      const items = rows(text).map(([status, name, desc, href]) => {
        const t = internal(href);
        const label = strings.statusLabels[status];
        if (!label) errors.push(`unknown status ${status}`);
        return `<li><span class="status status-${status}">${escapeHtml(label ?? status)}</span>`
          + `<a href="${t.url}" data-vpath="${t.vpath}">${escapeHtml(name)}</a><span class="desc">${escapeHtml(desc)}</span></li>`;
      });
      return `<ul class="status-list">${items.join('')}</ul>\n`;
    },
  };

  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens);
        return `<h${depth} id="${slugify(inner)}">${inner}</h${depth}>\n`;
      },
      link({ href, tokens }) {
        const inner = this.parser.parseInline(tokens);
        if (href.startsWith('/') && href.endsWith('.md')) {
          const t = internal(href);
          return `<a href="${t.url}" data-vpath="${t.vpath}">${inner}</a>`;
        }
        if (/^(https?:|mailto:)/.test(href)) return `<a href="${escapeHtml(href)}" rel="noopener">${inner}</a>`;
        if (href.startsWith('/')) return `<a href="${escapeHtml(href)}">${inner}</a>`;
        errors.push(`relative link "${href}" — write internal links as /path/file.md`);
        return inner;
      },
      code({ text, lang: info }) {
        if (blocks[info]) return blocks[info](text);
        return `<pre class="code"><code>${escapeHtml(text)}</code></pre>\n`;
      },
      html({ text }) {
        if (!ALLOWED_HTML.test(text.trim())) errors.push(`raw HTML not allowed in content: ${text.trim().slice(0, 40)}`);
        return text;
      },
      table({ header, rows: bodyRows }) {
        const cell = (c, tag) => `<${tag}>${this.parser.parseInline(c.tokens)}</${tag}>`;
        const head = header.every((c) => !c.text) ? '' : `<thead><tr>${header.map((c) => cell(c, 'th')).join('')}</tr></thead>`;
        return `<div class="table-wrap"><table class="table">${head}<tbody>${bodyRows.map((r) => `<tr>${r.map((c) => cell(c, 'td')).join('')}</tr>`).join('')}</tbody></table></div>\n`;
      },
    },
  });

  let html = marked.parse(body);
  html = html.replace(/(<\/h1>\n)<p>/, '$1<p class="lead">');
  if (errors.length) throw new Error(`${ctx.vpath} (${lang}): ${errors.join('; ')}`);

  const text = html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  return { html, text };
}
