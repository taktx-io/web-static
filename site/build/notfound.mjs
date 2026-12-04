// 404.html for GitHub Pages. Pages serves it (status 404) for every unknown path, so it also carries
// the redirects for old URLs and the SPA fallback for /flow/ deep links. On the Hetzner server the
// same redirects are real 301s in deploy/Caddyfile; this page is then only the plain 404.

import { escapeHtml as e } from './markdown.mjs';
import { head } from './render.mjs';

export function renderNotFound({ redirects, strings, version }) {
  const nl = strings.nl.strings;
  const en = strings.en.strings;
  const script = `(function () {
  var p = location.pathname, s = location.search, h = location.hash;
  // Already bounced once and /flow/ itself is missing: stop here instead of looping.
  if (p === '/flow/' && /[?&]p=/.test(s)) return;
  var home = ${JSON.stringify(redirects.toFlowHome)};
  var moved = ${JSON.stringify(redirects.prefixWithFlow)};
  var match = function (base) { return p === base || p.indexOf(base + '/') === 0; };
  for (var i = 0; i < home.length; i++) if (match(home[i])) { location.replace('/flow/'); return; }
  for (var j = 0; j < moved.length; j++) if (match(moved[j])) { p = '/flow' + p; break; }
  if (p === '/flow' || p.indexOf('/flow/') === 0) location.replace('/flow/?p=' + encodeURIComponent(p + s) + h);
})();`;
  return `<!doctype html>
<html lang="nl">
<head>
<script>${script}</script>
${head({ title: '404 — TaktX', description: nl.notFoundTitle, lang: 'nl', strings: nl, noindex: true }).replaceAll('{{ASSET_VERSION}}', version).replace(/<script>document[^<]*<\/script>/, '')}
</head>
<body class="notfound">
<main class="page" id="content">
<p class="executed"><span class="prompt-user">visitor@taktx</span> <span class="prompt">~$</span> <span class="cmd">cat <span id="missing">?</span></span></p>
<p class="kicker">404</p>
<h1>${e(nl.notFoundTitle)}</h1>
<p class="lead" lang="en">${e(en.notFoundTitle)}</p>
<div class="plain-actions"><a class="action" href="/">taktx.io</a><a class="action secondary" href="/en/">English</a><a class="action secondary" href="/flow/">TaktX Flow</a></div>
</main>
<script>document.getElementById('missing').textContent = location.pathname;</script>
</body>
</html>
`;
}
