// Page HTML: one complete, readable document per virtual file and language.
// Without JavaScript this is a normal page with links. With JavaScript (html.js) the CSS turns it
// into the full-viewport workstation and the terminal script takes over the prompt.

import { LANGS, DEFAULT_LANG, SITE_ORIGIN, vpathToUrl, dirOf, baseName, displayName, tildePath, isDir } from '../lib/routes.mjs';
import { escapeHtml as e, ctaHtml } from './markdown.mjs';

const LOGO = {
  src: '/assets/brand/taktx-logo-dark-240.png',
  srcset: '/assets/brand/taktx-logo-dark-240.png 1x, /assets/brand/taktx-logo-dark-480.png 2x',
  width: 240, height: 101,
};

const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');

/** The command shown as "executed" above a document, and the directory the prompt sits in. */
export function commandFor(vpath) {
  if (vpath === 'README.md') return { cwd: '', cmd: 'cat README.md' };
  if (vpath === 'help.md') return { cwd: '', cmd: 'help' };
  if (vpath === 'about.md') return { cwd: '', cmd: 'whoami' };
  if (vpath === 'contact.md') return { cwd: '', cmd: 'contact' };
  if (baseName(vpath) === 'README.md') return { cwd: dirOf(vpath), cmd: `cd ${tildePath(dirOf(vpath))}` };
  return { cwd: dirOf(vpath), cmd: `cat ${baseName(vpath)}` };
}

function sidebar(site, current) {
  const { vfs, strings, lang } = site;
  const inSection = (p) => current === p || (baseName(p) === 'README.md' && p !== 'README.md' && current.startsWith(dirOf(p)));
  const navDocs = [...vfs.docs.values()].filter((d) => d.nav).sort((a, b) => a.order - b.order);
  const link = (d) => {
    const dir = baseName(d.path) === 'README.md' && d.path !== 'README.md';
    const name = dir ? baseName(dirOf(d.path)) : baseName(d.path);
    const cur = inSection(d.path) ? (current === d.path ? ' aria-current="page"' : ' aria-current="location"') : '';
    return `<a class="side-link" href="${d.url}" data-vpath="${d.path}"${cur}><span class="glyph" aria-hidden="true">${dir ? '▸' : '≡'}</span>`
      + `<span class="side-text"><span class="side-label">${e(d.label)}</span><small>${e(name)}</small></span></a>`;
  };
  const shortcut = (cmd, vpath, glyph) => `<a class="side-link shortcut" href="${vpathToUrl(vpath, lang)}" data-cmd="${cmd}" data-vpath="${vpath}">`
    + `<span class="glyph" aria-hidden="true">${glyph}</span><span class="side-text"><code>${cmd}</code></span></a>`;
  return `<aside class="sidebar" aria-label="${e(strings.navAria)}">
<div class="side-head">taktx:~</div>
<nav class="side-main" aria-label="${e(strings.dirAria)}">${navDocs.map(link).join('')}</nav>
<div class="side-section"><div class="side-head">${e(strings.shortcuts)}</div><a class="side-link shortcut ask-shortcut" href="${vpathToUrl('help.md', lang)}#cmd-ask" data-fill="ask "><span class="glyph" aria-hidden="true">›</span><span class="side-text">${e(strings.askShortcut)} <code>ask</code></span></a>${shortcut('help', 'help.md', '?')}${shortcut('ls products', 'products/README.md', '▸')}${shortcut('whoami', 'about.md', '›')}</div>
<div class="side-foot"><strong>${e(strings.founder)}</strong><span>${e(strings.founderRole)}</span><span>${e(strings.consultancyVia)} <a href="https://the-future-group.com" rel="noopener">The Future Group</a></span></div>
</aside>`;
}

function listing(site, dirVpath) {
  const { vfs, strings, lang } = site;
  const rows = vfs.children(dirVpath).filter((p) => p !== dirVpath + 'README.md' && !vfs.isImage(p)).map((p) => {
    const doc = vfs.get(isDir(p) ? p + 'README.md' : p);
    const type = doc.status ? strings.statusLabels[doc.status] : isDir(p) ? strings.dirType : `${doc.size} B`;
    return `<a class="file" href="${vpathToUrl(p, lang)}" data-vpath="${doc.path}"><span class="name">${e(displayName(p))}</span>`
      + `<span class="desc"><strong>${e(doc.title)}</strong> ${e(doc.description)}</span><span class="type">${e(type)}</span></a>`;
  });
  return rows.length ? `<nav class="directory" aria-label="${e(tildePath(dirVpath))}">${rows.join('')}</nav>` : '';
}

// Product images in the phosphor renderer (brief §3.5): the pre-rendered monochrome picture at twice
// its render resolution, linking to the untouched original. With JavaScript the click runs
// `view <image> --color`; without it, the link simply opens the original. Print gets the original.
function figures(doc, strings, vfs) {
  const images = [...vfs.images.values()].filter((i) => i.doc === doc.path);
  return images.map((img) => {
    const cmd = `view ~/${img.path} --color`;
    const portrait = img.height > img.width;
    return `<figure class="doc-image phosphor-figure${portrait ? ' portrait' : ''}">`
      + `<a class="phosphor-link" href="${e(img.src)}" data-cmd="${e(cmd)}" title="${e(strings.viewColour)}">`
      + `<picture><source media="print" srcset="${e(img.src)}">`
      + `<img class="phosphor" src="${e(img.mono)}" alt="${e(img.alt)}" width="${img.monoWidth * 2}" height="${img.monoHeight * 2}" loading="lazy" decoding="async"></picture></a>`
      + `<figcaption><code>${e(displayName(img.path))}</code>`
      + (img.concept ? ` · ${e(strings.conceptImage)}` : '')
      + ` · <a href="${e(img.src)}" data-cmd="${e(cmd)}">${e(strings.viewColour)}</a></figcaption>`
      + `</figure>`;
  }).join('');
}

/** A compact next step at the end of a content page (follow-up brief §3.3). */
function nextSteps(site, doc) {
  const { strings, vfs, lang } = site;
  const p = doc.path;
  const key = p.startsWith('expertise/') ? 'expertise' : p === 'engineering.md' ? 'engineering'
    : p === 'products/README.md' ? 'products' : p.startsWith('products/') ? 'product'
    : p.startsWith('insights/') ? 'insights' : p === 'cv/README.md' ? 'cvHome' : p.startsWith('cv/') ? 'cv'
    : p === 'about.md' ? 'about' : null;
  const items = key && strings.next?.[key];
  if (!items?.length) return '';
  const errors = [];
  const html = ctaHtml(items, { vfs, lang, aria: strings.nextLabel, cls: 'next-steps' }, errors);
  if (errors.length) throw new Error(`${p}: ${errors.join('; ')}`);
  return `<p class="next-label">${e(strings.nextLabel)}</p>${html}`;
}

function externalLinks(doc, strings) {
  const links = doc.meta.links ?? [];
  if (!links.length) return '';
  return `<div class="plain-actions" aria-label="${e(strings.links)}">${links.map((l, i) =>
    `<a class="action${i ? ' secondary' : ''}" href="${e(l.href)}"${/^https?:/.test(l.href) ? ' rel="noopener"' : ''}>${e(l.label)}</a>`).join('')}</div>`;
}

const isoDate = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d);

/** Article metadata for insights pages that carry `published` or `author`. */
function articleMeta(doc) {
  if (!doc.path.startsWith('insights/') || doc.path === 'insights/README.md') return null;
  return { published: doc.meta.published ? isoDate(doc.meta.published) : null, author: doc.meta.author ?? null };
}

function byline(doc, strings, lang) {
  const a = articleMeta(doc); if (!a || (!a.author && !a.published)) return '';
  const parts = [];
  if (a.author) parts.push(`${e(strings.byline)} ${e(a.author)}`);
  if (a.published) parts.push(`<time datetime="${a.published}">${e(new Date(`${a.published}T12:00:00Z`).toLocaleDateString(lang === 'nl' ? 'nl-NL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }))}</time>`);
  const src = doc.meta.source && /^https:\/\//.test(doc.meta.source) ? ` · <a href="${e(doc.meta.source)}" rel="noopener">${e(strings.originalArticle)}</a>` : '';
  return `<p class="byline">${parts.join(' · ')}${src}</p>\n`;
}

export function head({ title, description, lang, canonical, alternates, strings, noindex, article }) {
  return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${e(title)}</title>
<meta name="description" content="${e(description)}">
${noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${SITE_ORIGIN}${canonical}">`}
${(alternates ?? []).map((a) => `<link rel="alternate" hreflang="${a.hreflang}" href="${SITE_ORIGIN}${a.href}">`).join('\n')}
<meta name="theme-color" content="#080E0B">
<meta name="color-scheme" content="dark">
<link rel="icon" href="/favicon.png" type="image/png">
<meta property="og:type" content="${article ? 'article' : 'website'}">${article?.published ? `\n<meta property="article:published_time" content="${e(article.published)}">` : ''}${article?.author ? `\n<meta property="article:author" content="${e(article.author)}">\n<meta name="author" content="${e(article.author)}">` : ''}
<meta property="og:site_name" content="TaktX">
<meta property="og:title" content="${e(title)}">
<meta property="og:description" content="${e(description)}">
${canonical ? `<meta property="og:url" content="${SITE_ORIGIN}${canonical}">` : ''}
<meta property="og:locale" content="${strings.locale}">
<meta property="og:image" content="${SITE_ORIGIN}/assets/brand/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="preload" href="/assets/fonts/ibm-plex-mono-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/ibm-plex-mono-latin-600-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/site.css?v=${'{{ASSET_VERSION}}'}">
<script>(function(d){d.classList.add('js');try{var p=location.pathname;if((p==='/'||p==='/en/'||p==='/index.html')&&sessionStorage.getItem('taktx.mode')!=='explore')d.classList.add('stage-mode')}catch(e){}try{var s=JSON.parse(localStorage.getItem('taktx.display')||'{}');if(!sessionStorage.getItem('taktx.powered')&&s.effects!==false&&s.persistence!==false&&!matchMedia('(prefers-reduced-motion: reduce)').matches){d.classList.add('boot');setTimeout(function(){d.classList.remove('boot')},5000)}}catch(e){}})(document.documentElement)</script>`;
}

/**
 * @param {object} site  { lang, strings, vfs, docsByLang }
 * @param {object} doc   { path, meta, html }
 */
export function renderPage(site, doc) {
  const { lang, strings } = site;
  const url = vpathToUrl(doc.path, lang);
  const isHome = doc.path === 'README.md';
  const title = isHome ? doc.meta.title : `${doc.meta.title} — TaktX`;
  const alternates = [
    ...LANGS.map((l) => ({ hreflang: l, href: vpathToUrl(doc.path, l) })),
    { hreflang: 'x-default', href: vpathToUrl(doc.path, DEFAULT_LANG) },
  ];
  const { cwd, cmd } = commandFor(doc.path);
  const langSwitch = `<nav class="lang" aria-label="${e(strings.langAria)}">${LANGS.map((l) => l === lang
    ? `<a href="${url}" aria-current="true" lang="${l}">${l.toUpperCase()}</a>`
    : `<a href="${vpathToUrl(doc.path, l)}" lang="${l}" hreflang="${l}" data-lang-switch>${l.toUpperCase()}</a>`).join('<span aria-hidden="true">/</span>')}</nav>`;

  let article = doc.html;
  const figs = figures(doc, strings, site.vfs);
  if (figs) article = article.replace(/(<p class="lead">[\s\S]*?<\/p>\n)/, `$1${figs}`);
  const metaRow = doc.meta.status
    ? `<p class="project-meta"><span class="status status-${doc.meta.status}">${e(strings.statusLabels[doc.meta.status])}</span></p>` : '';
  article = article.replace(/(<\/h1>\n)/, `$1${metaRow}${byline(doc, strings, lang)}`);
  const dirListing = doc.meta.listing ? listing(site, dirOf(doc.path)) : '';

  return `<!doctype html>
<html lang="${lang}">
<head>
${head({ title, description: doc.meta.description, lang, canonical: url, alternates, strings, article: articleMeta(doc) })}
</head>
<body data-vpath="${doc.path}" data-cwd="${cwd}" data-lang="${lang}">
<a class="skip" href="#content">${e(strings.skip)}</a>
<div class="frame">
<header class="top">
<a class="wordmark" href="${vpathToUrl('README.md', lang)}" data-vpath="README.md" aria-label="${e(strings.home)}"><img src="${LOGO.src}" srcset="${LOGO.srcset}" width="${LOGO.width}" height="${LOGO.height}" alt="TaktX"></a>
<nav class="modes" aria-label="${e(strings.modesAria)}" data-stage-heading="${e(strings.stageHeading)}"><button class="mode" type="button" data-mode="stage" aria-pressed="false">${e(strings.modeStage)}</button><button class="mode" type="button" data-mode="explore" aria-pressed="true">${e(strings.modeExplore)}</button></nav>
<div class="topmeta"><button class="fx-toggle" type="button" aria-pressed="true" title="${e(strings.fxTitle)}" data-on="${e(strings.fxOn)}" data-off="${e(strings.fxOff)}">${e(strings.fxOn)}</button><span class="divider fx-divider" aria-hidden="true"></span>${langSwitch}<span class="divider" aria-hidden="true"></span><a class="top-contact" href="${vpathToUrl('contact.md', lang)}" data-vpath="contact.md" data-cmd="contact">Contact</a></div>
</header>
<div class="shell">
${sidebar(site, doc.path)}
<main class="terminal" id="content" tabindex="-1">
<div class="terminal-bar"><span class="panel-title">${e(strings.terminal)} <span class="cwd">${e(tildePath(cwd))}</span></span><span class="panel-title podium-title" aria-hidden="true">TaktX / Podium</span><span class="hint">${e(strings.hint)}</span></div>
<div class="screen">
<div class="stage-nav" hidden><button class="stage-back" type="button" hidden>← ${e(strings.back)}</button><button class="talk-toggle" type="button" aria-expanded="false" aria-controls="talk" hidden>${e(strings.talk)}</button></div>
<div class="output" id="output" tabindex="0" role="region" aria-label="${e(strings.outputAria)}">
<p class="executed"><span class="prompt-user">visitor@taktx</span> <span class="prompt">${e(tildePath(cwd))}$</span> <span class="cmd">${e(cmd)}</span></p>
<article class="page" lang="${lang}">
<p class="kicker">// ${e(displayName(doc.path) === 'help' ? 'help' : doc.path)}</p>
${article}${dirListing}${externalLinks(doc, strings)}${nextSteps(site, doc)}
</article>
</div>
</div>
<div class="input-area">
<form class="shellprompt" id="cmd-form" action="${vpathToUrl('help.md', lang)}" method="get">
<label for="cmd" id="prompt-label"><span class="pl-user">visitor@taktx:</span><span class="pl-path"><span dir="ltr">${e(tildePath(cwd))}$</span></span></label>
<div class="prompt-field"><input id="cmd" name="q" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-label="${e(strings.inputAria)}" aria-describedby="status" placeholder="${e(strings.promptPlaceholder)}"></div>
<button class="mic" type="button" hidden aria-pressed="false" data-label="${e(strings.micAria)}" data-stop="${e(strings.micStop)}" aria-label="${e(strings.micAria)}" title="${e(strings.micAria)}">mic</button><button class="voice-audio" type="button" hidden aria-pressed="true" data-on="${e(strings.audioOn)}" data-off="${e(strings.audioOff)}" title="${e(strings.audioTitle)}">${e(strings.audioOn)}</button>
<button class="run" type="submit" aria-label="${e(strings.enterAria)}">${e(strings.enter)}</button>
</form>
<div class="prompt-hint"><span id="status" role="status">${e(strings.status)}</span><span class="keyhint" aria-hidden="true"><kbd>↑</kbd> <kbd>↓</kbd> ${e(strings.history)}</span></div>
</div>
</main>
<aside class="talk" id="talk" aria-label="${e(strings.talk)}" hidden><div class="talk-head"><strong>${e(strings.talk)}</strong><button class="talk-close" type="button">${e(strings.close)} ×</button></div><ol class="talk-items"></ol><p class="talk-empty">${e(strings.talkEmpty)}</p></aside>
</div>
<footer class="footer"><span><strong>TAKTX</strong> / ${e(strings.footerName)} · <a class="footer-link" href="${vpathToUrl('privacy.md', lang)}" data-vpath="privacy.md">privacy</a></span><span>${e(strings.identity)}</span></footer>
</div>
<script type="module" src="/assets/terminal.js?v=${'{{ASSET_VERSION}}'}"></script>
</body>
</html>
`;
}
