# Runbook: taktx.io on Hetzner

The whole of taktx.io runs on one small Hetzner Cloud server: Caddy (TLS, static files, redirects,
security headers, proxy) and the TaktX Assistant, in two containers. The site is static; it keeps
working when the assistant is stopped. Until the DNS cutover, GitHub Pages keeps serving production.

Files: `deploy/Caddyfile`, `deploy/compose.yaml`, `deploy/.env.example`, `assistant/` (service and
Dockerfile), `tools/caddy-config.mjs` (generated redirects + CSP), `.github/workflows/deploy-hetzner.yml`
(manual deploy), `tools/local-stack.sh` (the same stack locally).

## 1. Server

- **Plan:** CX23 (2 vCPU, 4 GB RAM, 40 GB disk), Falkenstein or Nuremberg. Load is tiny: static files
  and a rate-limited proxy to Mistral; both containers are capped at 256 MB. In 2026 Hetzner raised
  prices (15 June 2026) and the cost-optimised CX plans were at times not orderable; if CX23 cannot be
  ordered, CX33 or CPX22 work the same way. Check the current price and availability when ordering.
- **Image:** Ubuntu 24.04 LTS. Add your SSH key when creating the server; no password login.
- **Hetzner Cloud Firewall** (attach to the server): inbound TCP 22 (preferably only from your own
  address), TCP 80, TCP 443, UDP 443. Nothing else. The assistant port is never exposed.

## 2. First-time setup (once)

```bash
# as root, once
adduser --disabled-password --gecos "" deploy
usermod -aG sudo deploy
mkdir -p /home/deploy/.ssh && cp ~/.ssh/authorized_keys /home/deploy/.ssh/ && chown -R deploy: /home/deploy/.ssh
sed -i 's/^#\?PermitRootLogin.*/PermitRootLogin no/; s/^#\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
systemctl restart ssh
apt-get update && apt-get -y upgrade && apt-get -y install unattended-upgrades docker.io docker-compose-v2 rsync curl
dpkg-reconfigure -f noninteractive unattended-upgrades
usermod -aG docker deploy
install -d -o deploy -g deploy /opt/taktx /opt/taktx/releases
```

Then as `deploy`:

```bash
cd /opt/taktx
# copy deploy/.env.example from the repository to .env and fill it in
nano .env && chmod 600 .env
```

A separate SSH key for deploys (on your own machine): `ssh-keygen -t ed25519 -f taktx-deploy -C deploy`,
add `taktx-deploy.pub` to `/home/deploy/.ssh/authorized_keys`.

In GitHub (repository settings): create the environment **production** with yourself as required
reviewer, and add the secrets `HETZNER_HOST`, `HETZNER_USER` (`deploy`), `HETZNER_SSH_KEY` (the private
deploy key) and `HETZNER_KNOWN_HOSTS` (output of `ssh-keyscan <host>`).

## 3. Deploy

Actions → **Deploy to Hetzner** → Run workflow → choose the ref. The workflow builds (`npm run build`),
runs the unit tests, uploads the build as `/opt/taktx/releases/<time>-<commit>/`, points
`releases/current` at it, rebuilds the assistant image and recreates the containers, then smoke-tests
`/`, `/en/`, `/flow/` and `/api/assistant/health` on the server. The last five releases are kept.

**By hand, in one command** (from a checkout on your own machine, with a `Host taktx-preview` entry in
`~/.ssh/config` that names the server, user `deploy` and the key):

```bash
tools/deploy.sh
```

It refuses uncommitted changes and a checkout behind `origin`, checks that the server is reachable,
then runs `npm ci`, `npm run build` and `npm run test:site`, uploads the release, switches
`releases/current`, rebuilds and restarts the containers, and smoke-tests `/`, `/en/`, `/flow/` (200,
or 401 in `preview-locked`) and the assistant's health. If the smoke test fails, the server switches
back to the previous release by itself. The last five releases are kept. Options: `--rollback` (back
to the previous release), `--dry-run` (build and package, send nothing), `--skip-tests`,
`--host <ssh host>`, `--dir <path>`, `--allow-dirty`. The server's `.env` is never touched.

`--chmod` matters: a checkout on a Mac can have owner-only files, and the assistant runs as an
unprivileged user that must read its code and the site's corpus.

Containers are recreated on every deploy (`--force-recreate`): the bind mounts follow the
`releases/current` link only when a container is created.

The assistant image is built per release (`taktx-assistant:<release>`) and also tagged `latest`, so
a manual `docker compose up -d --force-recreate assistant` (after changing `.env`) starts the current
release's code. Releases deployed before 2026-12-05 did not tag `latest`: on those, recreate with
`RELEASE=$(readlink releases/current) docker compose up -d --force-recreate assistant`.

## 4. Verify before the DNS cutover

1. Create a temporary DNS record, for example `new.taktx.io` → the server's IPv4 (and IPv6).
2. In `.env`: `SITE_ADDRESS=new.taktx.io` and `SITE_MODE=preview` (or `preview-locked`, see 5a), then
   `docker compose up -d --force-recreate`. Caddy gets a certificate for it; no www address is served.
3. Check in a browser: home NL/EN, a few documents, the terminal, `/flow/` and a deep Flow route,
   old URLs (`/pricing`, `/features`, `/blog/x` → `/flow/…`), `/about/`, `/privacy/`, a missing page
   (404), `/.env` (honeypot), the assistant (`ask …`).
4. Headers: `curl -sI https://new.taktx.io/` shows the CSP, HSTS and the other security headers.

## 5. DNS cutover (checklist)

- [ ] Section 4 done; the assistant configured (section 8) or deliberately left off.
- [ ] Lower the TTL of the `taktx.io` and `www.taktx.io` records to 300 s a day before.
- [ ] `.env`: `SITE_ADDRESS=taktx.io`, `WWW_ADDRESS=www.taktx.io`; `docker compose up -d --force-recreate`.
- [ ] Point `taktx.io` (A/AAAA) and `www.taktx.io` to the server. Remove the GitHub Pages records.
- [ ] Watch `docker compose logs -f caddy` until both certificates are issued (a minute or two).
- [ ] Check https://taktx.io/, https://www.taktx.io/ (→ apex), `/flow/`, the old URLs.
- [ ] After a few days without issues: in GitHub, Settings → Pages → remove the custom domain and
      disable Pages, and remove or disable `.github/workflows/deploy.yml` (until then a push to `main`
      still deploys to Pages, which no longer receives traffic).
- [ ] Raise the TTL again.

## 5a. Preview on a subdomain (before or instead of the cutover)

The whole stack (site, `/flow/`, assistant, voice) can run on a subdomain such as `preview.taktx.io`
while GitHub Pages keeps serving `taktx.io`. `SITE_MODE` in `.env` chooses what Caddy adds
(`deploy/modes/<mode>.caddy`):

| `SITE_MODE` | What it does |
|---|---|
| `production` (default) | The public site; `WWW_ADDRESS` redirects to `SITE_ADDRESS`. |
| `preview` | Open to anyone with the link, out of search engines: `X-Robots-Tag: noindex, nofollow` on every response, a `robots.txt` that disallows everything, no www address. |
| `preview-locked` | `preview` plus a username and password (HTTP basic auth over TLS), for everything including the assistant. |

Steps (all Eric's: a server, DNS and keys are not changed from the repository):

1. Server set up as in sections 1–2 (one CX22 is enough; it can later become production).
2. DNS: an `A` (and `AAAA`) record `preview` → the server. Nothing else changes; `taktx.io` stays on Pages.
3. `.env` on the server:
   ```
   SITE_ADDRESS=preview.taktx.io
   SITE_MODE=preview-locked
   PREVIEW_USER=taktx
   PREVIEW_PASSWORD_HASH='<hash>'
   ASSISTANT_PROVIDER=mistral
   MISTRAL_API_KEY=<a new key for this server only>
   MONTHLY_BUDGET=5
   ```
   Make the hash with `docker run --rm caddy:2.10-alpine caddy hash-password --plaintext '<password>'`
   and keep the single quotes (the hash contains `$`, which Compose would otherwise expand). For
   voice, add the section 8a variables.
4. Deploy (section 3: by hand, or the Hetzner workflow after its secrets are added), then
   `docker compose up -d --force-recreate`.
5. Check: `curl -sI https://preview.taktx.io/` gives `401` (locked) or `200` with `X-Robots-Tag`;
   `https://preview.taktx.io/robots.txt` disallows all; then the section 4 checklist in a browser.

Going to production later is the section 5 cutover with `SITE_MODE=production` and the
`PREVIEW_*` lines removed. Search engines never saw the preview, so nothing needs to be unindexed.

## 6. Rollback

```bash
# simplest, from your own machine: tools/deploy.sh --rollback; by hand on the server:
cd /opt/taktx
ls -1t releases            # pick the previous release
ln -sfn <release> releases/current.new && mv -T releases/current.new releases/current
docker tag taktx-assistant:<release> taktx-assistant:latest   # that release's own image, built when it was deployed
RELEASE=<release> docker compose up -d --force-recreate
```

To roll back DNS instead: point the records back to GitHub Pages (as long as Pages is not retired).

## 7. Logs, retention and what is logged

- **Access log** (Caddy, `/var/log/caddy/access.log` in the `caddy_logs` volume): time, method, path
  (without query string), status, size, duration, and the client address masked to /16 (IPv4) or /32
  (IPv6). No headers, cookies, user agents or query strings. Rolled at 10 MB, deleted after 7 days.
  Read: `docker compose exec caddy tail -n 50 /var/log/caddy/access.log`.
- **Assistant log** (container stdout, `docker compose logs assistant`): one JSON line per request
  with outcome code, duration and token counts. No questions, answers, addresses or headers.
  Docker keeps at most 3 × 10 MB per container (`local` log driver).
- **Caddy's own log**: certificates and errors, same Docker limits.

## 8. The TaktX Assistant

Configuration in `/opt/taktx/.env` (see `deploy/.env.example`); after a change:
`docker compose up -d --force-recreate assistant`.

- **Turn it on:** `ASSISTANT_PROVIDER=mistral`, `MISTRAL_API_KEY=…`, `MISTRAL_MODEL=mistral-small-latest`
  (ADR 0007). Without a key, or with `off`, the terminal says honestly that the assistant is not
  available. `mock` is for development and tests only and labels itself in every answer.
- **Use a separate Mistral API key** for this site, and set a **monthly spending limit in the Mistral
  console** as well. `MONTHLY_BUDGET` is our own ceiling, estimated from reported token usage with
  `PRICE_INPUT_PER_M` / `PRICE_OUTPUT_PER_M`; the console limit is the hard stop if anything goes wrong.
  The service logs a warning at 80% of `MONTHLY_BUDGET`.
- **Limits** (defaults): 8 questions per minute and 100 per day per visitor, 60 per minute and 1000 per
  day for the whole site, 8 at once, questions up to 500 characters, answers up to 500 tokens, the last
  6 turns of history, 30 s timeout.
- **Assignment match** (`match`, ADR 0009): its own limits, `MATCH_RATE_PER_MINUTE` (3),
  `MATCH_RATE_PER_DAY` (20) per visitor, `MATCH_GLOBAL_PER_MINUTE` (20), `MATCH_GLOBAL_PER_DAY` (300),
  `MATCH_MAX_CONCURRENT` (4); texts of `MATCH_MIN_CHARS` (80) to `MATCH_MAX_CHARS` (15000) characters,
  answers up to `MATCH_ANSWER_TOKENS` (600), `MATCH_SOURCES` (12). One match costs about EUR 0.001
  with mistral-small (some 5000 tokens in, 400 out; twice that when the server asks once more after a
  floor corrected the model) and counts towards `MONTHLY_BUDGET`. `MATCH_MODEL` gives the match its own
  model (with `MATCH_PRICE_INPUT_PER_M` / `MATCH_PRICE_OUTPUT_PER_M` for the budget): mistral-medium
  judges far better, at about EUR 0.003 per match. Files are read in the browser (pdf.js
  for PDF); the server only receives the text, and logs neither the text nor the verdict.
- **Data:** Mistral processes API requests in the EEA by default and keeps API inputs and outputs for
  up to 30 days for abuse monitoring; zero data retention can be requested from Mistral. The site's
  privacy statement (`/privacy/`) describes this; update it if the provider or its terms change.
- **Evaluation:** with the key set, `ASSISTANT_PROVIDER=mistral MISTRAL_API_KEY=… npm run eval:assistant`
  runs the evaluation set (`assistant/eval/questions.json`) including the answer checks.
- **Rotate the key:** create a new key in the Mistral console, update `.env`, recreate the assistant,
  revoke the old key.

## 8a. Voice (optional, ADR 0008)

Off by default: no microphone on the site, and `voice` says voice is not available. Two options:

- **Mistral (simplest):** `VOICE_PROVIDER=mistral` in `.env`, with `MISTRAL_API_KEY` (or a separate
  `VOICE_MISTRAL_API_KEY`). Optionally `VOICE_MISTRAL_TTS_VOICES=nl=<voice>,en=<voice>` for spoken
  answers. First run the smoke test once on the server (a fraction of a cent):
  `docker compose exec assistant node src/voice/smoke.mjs`; it must print `tts ok` and `stt ok`.
  Then `docker compose up -d --force-recreate assistant`. Voice spend counts towards `MONTHLY_BUDGET`.
  The privacy page already describes this option.
- **TaktX's own Babbl recogniser + Piper:** below. Change the voice section of `privacy.md` (both
  languages) first: it describes Mistral.

- **Services:** `deploy/compose.voice.yaml` adds TaktX-only instances of the Babbl recogniser and
  Piper, built from a read-only checkout of babbl-pilot (`BABBL_PILOT_DIR`), on an internal network
  without published ports. Start: `docker compose -f compose.yaml -f compose.voice.yaml up -d`.
- **Models** (host paths in `.env`): Parakeet TDT 0.6B v3 int8 (sherpa-onnx export) →
  `VOICE_PARAKEET_DIR`; faster-whisper tiny → `VOICE_WHISPER_TINY_DIR`; Piper voice
  `nl_NL-alex-medium` → `VOICE_PIPER_VOICES`. Download them once; never copy them from Babbl servers.
- **Key:** `VOICE_RECOGNISER_KEY=$(openssl rand -hex 32)`, TaktX only. Rotate by changing `.env` and
  recreating `recogniser` and `assistant`.
- **Check:** `curl -s https://taktx.io/api/assistant/voice` → `"stt":true`. Then on the site: mic,
  click mic and ask a question out loud.
- **Limits:** `VOICE_MAX_SECONDS` (20), `VOICE_RATE_PER_MINUTE` (20), `VOICE_RATE_PER_DAY` (200),
  `VOICE_GLOBAL_PER_DAY` (2000), `VOICE_MAX_CONCURRENT` (6). A spoken turn uses two (its transcription
  and its spoken answer). Live transcription while speaking, and the early transcription at each pause,
  use ten times these limits, counted separately. `MONTHLY_BUDGET` stays the ceiling on spending.
- **Privacy:** for this option, update `privacy.md` first (see above). Parakeet is CC-BY-4.0: add the
  attribution when live.
- **Permissions-Policy** in the Caddyfile allows the microphone for this site only (`microphone=(self)`).

## 9. Backups

- `caddy_data` volume: certificates and the ACME account. Losing it only means Caddy requests new
  certificates (mind Let's Encrypt rate limits). Optional backup:
  `docker run --rm -v taktx_caddy_data:/d -v $PWD:/b alpine tar czf /b/caddy_data.tgz -C /d .`
- `.env`: keep a copy in your password manager (it holds the API key).
- Everything else (site, configuration, assistant) is reproducible from the repository.
- Hetzner's server backups (20% of the server price) are an option but not needed.

## 10. Certificates

Caddy obtains and renews Let's Encrypt certificates automatically (renewal about 30 days before
expiry). Check: `docker compose logs caddy | grep -i certificate`. Port 80 must stay open for the
HTTP challenge and the redirect to HTTPS.

## 11. Updates

- OS security updates: unattended-upgrades. Reboot when `/var/run/reboot-required` exists.
- Caddy and Node images: bump the tags in `deploy/compose.yaml` / `assistant/Dockerfile` (pinned to
  minor versions) and deploy; `docker image prune -f` now and then.
- Local check before deploying: `npm run build`, then `tools/local-stack.sh up` and
  `E2E_BASE_URL=http://localhost:8080 E2E_DIR=dist/pages npx playwright test`.

## 12. Security summary

No database, no shell, no file access from the assistant; its knowledge is only the public corpus the
build publishes. Guardrails (ADR 0007): input normalisation and rule-based refusal of obvious attacks
(no model call), source and visitor text marked as data, an output guard that stops leaks, signed
conversation history, only three suggestion actions checked against the public catalogue, same-origin
check, rate limits, a spending ceiling, a read-only non-root container without capabilities. Answers
are rendered as plain text and the company site has a strict Content-Security-Policy. Common scanner
paths (`/.env`, `/wp-admin`, `/.git/…`) get a static joke (honeypot) instead of a 404.
