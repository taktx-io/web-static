// Markdown → HTML for one document, with the site's conventions:
//   - internal links are written as virtual paths ("/expertise/software-architecture.md") and become
//     language-specific URLs with data-vpath; unknown targets fail the build;
//   - the first paragraph after the h1 is the lead;
//   - fenced blocks `commands`, `routes` and `status` render clickable terminal rows;
//   - fenced blocks `diagram` and `chart` (YAML) render a figure with its data (lib/figures.mjs);
//   - HTML in content is limited to <span class="hl"> for highlighted headline words.

import { Marked } from 'marked';
import { vpathToUrl, dirOf } from '../lib/routes.mjs';
import { execute } from '../web/engine/engine.mjs';
import { COMMANDS } from '../web/engine/commands.mjs';
import { parse as parseYaml } from 'yaml';
import { checkFigure, figureHtml } from '../lib/figures.mjs';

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
        const target = commandTarget(cmd, vfs, dirOf(ctx.vpath), lang);
        if (!target) { errors.push(`command tile "${cmd}" does not resolve`); return ''; }
        return `<a class="command-tile" href="${target.url}" data-cmd="${escapeHtml(cmd)}" data-vpath="${target.vpath}">`
          + `<code>${escapeHtml(cmd)}</code> <span class="desc">${escapeHtml(desc)}</span><span class="enter" aria-hidden="true">↵</span></a>`;
      });
      return `<div class="commands">${items.join('')}</div>\n`;
    },
    routes(text) {
      const items = rows(text).map(([href, title, desc]) => {
        const t = internal(href);
        return `<a class="route" href="${t.url}" data-vpath="${t.vpath}"><strong>${escapeHtml(title)}</strong> <span>${escapeHtml(desc)}</span></a>`;
      });
      return `<div class="routes">${items.join('')}</div>\n`;
    },
    status(text) {
      const items = rows(text).map(([status, name, desc, href]) => {
        const t = internal(href);
        const label = strings.statusLabels[status];
        if (!label) errors.push(`unknown status ${status}`);
        return `<li><span class="status status-${status}">${escapeHtml(label ?? status)}</span> `
          + `<a href="${t.url}" data-vpath="${t.vpath}">${escapeHtml(name)}</a> <span class="desc">${escapeHtml(desc)}</span></li>`;
      });
      return `<ul class="status-list">${items.join('')}</ul>\n`;
    },
    // Primary actions: "Label | command | primary".
    actions(text) {
      const items = rows(text).map(([label, cmd, flag]) => ({ label, cmd, primary: flag === 'primary' }));
      return ctaHtml(items, { vfs, lang, cwd: dirOf(ctx.vpath), aria: strings.actionsAria }, errors);
    },
    // Example questions for the TaktX Assistant, asked with one click (the same as typing them).
    ask(text) {
      // "Question | match" opens the assignment match instead of asking (the one other command allowed).
      const items = text.trim().split('\n').map((q) => q.trim()).filter(Boolean).map((line) => {
        const [q, cmd] = line.split('|').map((x) => x.trim());
        if (cmd && cmd !== 'match') { errors.push(`ask: "${cmd}" is not allowed (only match)`); return ''; }
        const help = vpathToUrl('help.md', lang) + (cmd ? '#cmd-match' : '#cmd-ask');
        return `<a class="ask-example${cmd ? ' ask-match' : ''}" href="${help}" data-cmd="${escapeHtml(cmd ?? `ask ${q}`)}">${escapeHtml(q)}</a>`;
      });
      return `<p class="ask-label">${escapeHtml(strings.askLead)}</p><div class="ask-examples">${items.join('')}</div>\n`;
    },
    // Partner logos, monochrome, from a fixed allowlist (The Future Group: allowed by Eric, 2026-11-29).
    partner(text) {
      const PARTNERS = { 'the-future-group': { href: 'https://the-future-group.com', alt: 'The Future Group', src: '/assets/brand/the-future-group-mono-dark.png', w: 80, h: 102 } };
      return text.trim().split('\n').map((id) => {
        const p = PARTNERS[id.trim()];
        if (!p) { errors.push(`unknown partner ${id}`); return ''; }
        return `<a class="partner-logo" href="${p.href}" rel="noopener"><img src="${p.src}" alt="${escapeHtml(p.alt)}" width="${p.w}" height="${p.h}" loading="lazy"></a>\n`;
      }).join('');
    },
    diagram(text) { return figure('diagram', text); },
    chart(text) { return figure('chart', text); },
    'help-commands'() {
      const soon = lang === 'nl' ? 'binnenkort' : 'coming soon';
      const rows = COMMANDS.map((d) => `<tr><td><a href="#cmd-${d.name}" data-cmd="man ${d.name}"><code>${escapeHtml(d.synopsis)}</code></a></td>`
        + `<td>${escapeHtml(d.summary[lang])}${d.later ? ` <span class="status">${soon}</span>` : ''}</td></tr>`).join('');
      const details = COMMANDS.map((d) => `<dt id="cmd-${d.name}"><code>${escapeHtml(d.synopsis)}</code></dt><dd><p>${escapeHtml(d.description[lang])}</p>`
        + (d.optionHelp?.length ? `<p>${d.optionHelp.map(([f, t]) => `<code>${escapeHtml(f)}</code> ${escapeHtml(t[lang])}`).join(' · ')}</p>` : '')
        + `<p class="examples">${d.examples.map((x) => `<code>${escapeHtml(x)}</code>`).join(' ')}</p></dd>`).join('');
      return `<div class="table-wrap"><table class="table commands-table"><tbody>${rows}</tbody></table></div>\n<dl class="man-list">${details}</dl>\n`;
    },
  };

  const figures = [];
  function figure(kind, text) {
    let spec;
    try { spec = parseYaml(text); } catch (e) { errors.push(`${kind}: YAML: ${e.message.split('\n')[0]}`); return ''; }
    const problems = checkFigure(kind, spec);
    if (problems.length) { errors.push(...problems); return ''; }
    figures.push({ kind, spec });
    return figureHtml(kind, spec, { dataLabel: strings.figureData, sourceLabel: strings.figureSource, lang });
  }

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

  const text = toPlainText(html);
  return { html, text, figures };
}

/** Plain text for cat | grep, wc and the assistant corpus: one line per block, list items as "- ". */
export function toPlainText(html) {
  return html
    .replace(/<svg[\s\S]*?<\/svg>/g, '')
    .replace(/<summary>[\s\S]*?<\/summary>/g, '')
    .replace(/<li[^>]*>/g, '\n- ')
    .replace(/<h([1-6])[^>]*>/g, (_, n) => '\n' + '#'.repeat(Number(n)) + ' ')
    .replace(/<(td|th)(\s[^>]*)?>/g, ' | ')
    // help's command list: "play <game>: Start een van de twee vectorspellen …" on one line, and its
    // examples as typed commands, so a passage read on its own still says which command is which
    .replace(/<\/dt>\s*<dd>\s*<p>/g, ': ')
    .replace(/<p class="examples">/g, '\n$ ')
    .replace(/<\/(p|h[1-6]|li|tr|pre|blockquote|div|ul|ol|table|figure|figcaption|dt|dd|dl)>|<br\s*\/?>/g, '\n')
    .replace(/<a class="(command-tile|route|file)"/g, '\n$&')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim().replace(/^\| /, '')).filter(Boolean).join('\n');
}

/**
 * A row of clickable actions: a human label first, the equivalent terminal command small beside it.
 * Typing the command or clicking the action runs the same code. Without JavaScript each is a link.
 * @param {Array<{label: string, cmd: string, primary?: boolean}>} items
 */
export function ctaHtml(items, { vfs, lang, cwd = '', aria = '', cls = '' }, errors = []) {
  const links = items.map(({ label, cmd, primary }) => {
    const target = commandTarget(cmd, vfs, cwd, lang);
    if (!target) { errors.push(`action "${cmd}" does not resolve`); return ''; }
    return `<a class="cta${primary ? ' primary' : ''}" href="${target.url}" data-cmd="${escapeHtml(cmd)}" data-vpath="${target.vpath}">`
      + `<span class="cta-label">${escapeHtml(label)}</span> <code class="cta-cmd">${escapeHtml(cmd)}</code></a>`;
  });
  return `<nav class="ctas${cls ? ` ${cls}` : ''}"${aria ? ` aria-label="${escapeHtml(aria)}"` : ''}>${links.join('')}</nav>\n`;
}

/** The document a navigation command shows, resolved by the terminal engine itself. */
function commandTarget(cmd, vfs, cwd, lang) {
  const r = execute(cmd, { cwd, history: [] }, { vfs, text: () => '', lang });
  if (r.open) return { vpath: r.open.vpath, url: vpathToUrl(r.open.vpath, lang) };
  // The assignment check needs JavaScript; without it the link explains the command on the help page.
  if (r.effect === 'match') return { vpath: 'help.md', url: `${vpathToUrl('help.md', lang)}#cmd-match` };
  // Listing commands print output in the terminal; without JavaScript the link shows the directory.
  const [name, ...args] = cmd.trim().split(/\s+/);
  if (!r.error && (name === 'ls' || name === 'tree')) {
    const hit = vfs.lookup(args.filter((a) => !a.startsWith('-'))[0] ?? '.', cwd);
    if (hit.kind === 'dir') return { vpath: hit.vpath + 'README.md', url: vpathToUrl(hit.vpath, lang) };
  }
  return null;
}
