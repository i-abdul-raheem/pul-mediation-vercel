# PUL Mediation — The Bridge Between You

A small, process-first multilingual mediation website for a California sole-proprietor practice. The content kit dated December 16, 2026 is the source of truth. This is a working preview and configurable intake application, not an authorized live practice website.

## Run locally

Requires Node.js 22 (no npm dependencies or installation needed).

```sh
npm run build
npm start
```

Open http://localhost:3000. Alternatively `npm run dev` builds and serves. To rebuild after content changes, run `npm run build` again. The included `dist/` folder is generated; do not edit it. Hosting a static copy also works when served at a domain root, but intake stays disabled unless the API is present.

```sh
npm test
```

Tests cover generated routes, validation, preview safety, same-origin enforcement, successful delivery, failure handling, Vercel entrypoints, body limits and rate limiting. They do not send real requests or personal information to any external service.

## Deploy to Vercel

1. Push the entire project source (not just `dist/`) to a GitHub repository. Do not commit credentials.
2. Import the repository at https://vercel.com/new. Select **Other** as the framework, the repository root as the root directory, and Node.js 22.x. `vercel.json` supplies `npm run build` and `dist` automatically. The `api/` directory deploys as two Node.js Functions using Vercel's Web Handler interface; no Express, React or Next.js is required.
3. Leave `INTAKE_ENABLED` unset or false. Deploy. Visit `/en/`, `/ur/`, `/hi/`, `/pa/`, and `/api/status` on the assigned HTTPS domain. The status should return `{"intakeEnabled":false}`. A POST to `/api/requests` should return 503 in preview; use synthetic data only.
4. Review the content and launch checklist. Vercel Hobby is personal/non-commercial only; use a commercial-eligible plan for business use. See https://vercel.com/docs/plans/hobby.

### Production intake (only after approval)

In Vercel, Project Settings → Environment Variables, set the following **Production only**, then redeploy. Do not put these in public frontend code or Git.

| Variable | Value |
|---|---|
| `INTAKE_ENABLED` | `true` after completing the launch checklist |
| `PUBLIC_ORIGIN` | Exact approved HTTPS origin, e.g. `https://pul.example.test` (no trailing slash) |
| `INTAKE_WEBHOOK_URL` | Approved private HTTPS intake receiver |
| `INTAKE_WEBHOOK_TOKEN` | Secret bearer credential for that receiver |
| `INTAKE_RATE_LIMIT_READY` | `true` only after a shared WAF rate limit has been configured and tested |

Vercel provides `VERCEL_ENV`; enable exposure of system environment variables if needed. The API only accepts live requests when `VERCEL_ENV=production`, the request URL matches the approved origin, the other settings are valid, and the WAF readiness flag is true. The flag is an operator acknowledgement, not automatic verification of the firewall. Preview deployments and alternate deployment URLs remain disabled. Choose a stable canonical domain and direct clients to it.

Configure Vercel Firewall or an equivalent shared gateway rate-limit rule covering POST requests to `/api/requests` (including a trailing-slash variant if reachable), for example 8 per 10 minutes per IP or the closest supported setting. Verify it blocks excess traffic across function instances. See https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting. The in-memory limiter is supplemental only and can reset on cold starts or differ between instances; never rely on it as the sole production protection. Do not enable live forms before shared protection is working. Review hosting and intake providers' privacy, access, retention and logging settings; do not log request bodies.

Smoke test after deployment: confirm all language routes and assets load, `/api/status` returns the intended enabled/disabled value, cross-origin submissions are rejected, and an authorized synthetic request is durably received with its request ID. Test preview and alternate domains remain disabled, and exercise receiver failures using a non-production test service. The included automated tests invoke the actual shared code and Vercel adapter locally; the Vercel build/deployment and real destination have not been tested here.

## Design and architecture

- 15 page routes × four locales (English, Urdu, Hindi, Punjabi); clean locale-prefixed URLs, accessible HTML, responsive CSS, language-specific metadata and `hreflang`. Urdu uses right-to-left layout. Language changes keep the same page.
- English provides the detailed content; the other languages provide **draft translated summaries**, localized navigation, form labels, validation feedback and core calls to action. Each summary links to the English details. Obtain native-speaker review before publishing, per the source kit.
- No UI framework or client routing. Static rendering keeps content readable without JS and avoids unnecessary dependency, hosting and maintenance overhead. Small vanilla JS module handles asynchronous form submission only.
- Neutral cream and muted forest palette, typographic hierarchy, original SVG arched bridge mark and artwork. No copied layouts, fake testimonials, stock portraits, trackers, web fonts or third-party scripts.
- Reference patterns: JAMS (in-person and virtual options, follow-up), AAA-ICDR (direct case intake and fees), Scott Levin (short free consultation), Sacramento Mediation Center (privacy and neutral setting). Content kit also describes the other reference providers. No affiliation implied.

### Files

```text
src/
  content.json      Detailed English content from the kit
  locales.mjs       Language dictionaries, route keys and summaries
  build.mjs         Reusable markup helpers, templates and static generator
  validation.mjs    Server-side intake schema and normalization
  intake.mjs        Shared Web Request/Response intake logic
  vercel-intake.mjs Vercel environment and IP adapter
  server.mjs        Standalone HTTP server
api/
  status.js         GET /api/status (Vercel Function)
  requests.js       POST /api/requests (Vercel Function)
public/
  site.css          Responsive styles and design tokens
  site.js           Form enhancement
  favicon.svg       Original brand mark
tests/
  site.test.mjs     Focused automated tests
  vercel.test.mjs   Vercel adapter and security tests
dist/               Generated deployable pages (60)
.env.example        Configuration reference
vercel.json         Vercel build, API and security settings
Dockerfile          Optional container deployment
LAUNCH-CHECKLIST.md  Business, privacy and operational approvals
```

## Booking and mediation intake

The booking page requests a callback; it is **not a live calendar reservation**. The mediation form captures the fields specified in the kit, but intentionally requests only a yes/no/prefer-not-to-say safety flag, not detailed allegations. There are no uploads, automatic invitations, payments, accounts or records stored in a local database. The mediator reviews the request and contacts the parties only after appropriate checks and permission.

In preview, submissions are disabled in the UI and rejected at the server. No data leaves the browser through the form. Never use real personal information to test this preview.

After legal and privacy review, configure an approved HTTPS intake service that can accept authenticated JSON, durably store requests and enforce access and retention controls. Set environment variables using your deployment's secret manager. For a local configuration copy `.env.example` to `.env` and run `node --env-file=.env src/server.mjs`; production should inject secrets directly.

- `INTAKE_ENABLED=true`
- `PUBLIC_ORIGIN`: exact public HTTPS origin, without trailing slash
- `INTAKE_WEBHOOK_URL`: approved HTTPS endpoint (no redirect)
- `INTAKE_WEBHOOK_TOKEN`: secret bearer token

The endpoint receives normalized fields, a unique `requestId`, and `receivedAt`. The site returns HTTP 201 only after the destination returns 2xx. Configure that service to return success **only after durable receipt**. Delivery errors are surfaced to the client; a retry after an ambiguous network failure can create a duplicate and must be reconciled by intake staff. No automatic invitation or appointment confirmation is triggered. Credentials remain server-side.

The API uses a size limit, input allowlist, required consent, same-origin checks, a honeypot, a bounded in-memory IP rate limiter and security headers. These are baseline controls, not a substitute for production security review. Deploy behind HTTPS and a hardened reverse proxy with shared rate limiting, body limits, no request-body logging, monitoring, and an approved secure intake destination. The built-in rate limiter uses socket addresses, which may represent the reverse proxy; set an appropriate gateway policy. Do not expose the upstream service directly. Docker is optional; the supplied Dockerfile runs as a non-root user but was not container-build tested in this environment.

## Content decisions and launch blockers

The brand, proposed $250/hour, $900 half-day, $1,700 full-day and cancellation terms remain unapproved. Fees are labeled proposed; no payment is collected. Legal confidentiality language is qualified where the source was absolute; legal review is still required. No fabricated contact details, profile URL, claims of booking availability or testimonials are included. The source does not supply a public phone number, email, street address, calendar provider or intake system. The callback request is therefore the only booking mechanism in the preview.

The privacy notice is an implementation-specific draft; confirm data handling and publish approved contact/retention details before enabling forms. Full-profile link omitted because no URL was supplied. Review the entire launch checklist, including name and registration, professional and regulatory obligations, native-language review and the practice's safety-screening procedure.
