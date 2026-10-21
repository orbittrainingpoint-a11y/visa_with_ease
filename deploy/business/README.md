# Going live: business.visawithease.com

The business product runs on its own domain, in its own containers, with its own secret and its own Firebase
project. The consumer app is not touched. This describes the server as it's actually deployed — HAProxy
terminates the public port and passes connections by SNI to Apache, which does TLS termination and proxies to
the two business containers. There is no nginx reverse proxy in front of this product; nginx only exists
*inside* the `business-web` container, serving the built static files on its own internal port.

## What you do first (outside the server)

1. **Create the DNS record.** In the DNS settings for visawithease.com, add an `A` record:
   `business` → the server's IP. Wait until `business.visawithease.com` resolves to it.
2. **Create a new Firebase project** for the business product (for example `visawithease-business`).
   Enable Firestore and, if you want file storage, Storage (Blaze plan). Create a service account key and keep the
   JSON file safe. Never commit it.
3. **Decide the postal address** for the footer of every email (CAN-SPAM) and set `COMPANY_POSTAL_ADDRESS`.
4. **Decide the SMTP sender**, if you want supplier links emailed automatically (`SMTP_USER`/`SMTP_PASS`/
   `SMTP_FROM` — see "Email" below). Without it, links still work; the company just has to copy and send them.

## On the server

1. **Put the secrets in place.** Copy `deploy/business/.env.business.example` to
   `apps/backend/.env.business` and fill in every `CHANGE_ME`. Generate the JWT secret with
   `openssl rand -base64 48` **on the server itself** — never in a place whose output could be logged or echoed
   back anywhere else. Put the Firebase JSON on the host at the path given in `FIREBASE_SERVICE_ACCOUNT_PATH`.
2. **Get the certificate.** Since the server's plain port 80 has a pre-existing, server-wide issue unrelated to
   this product (see "Known server issue" below), use the DNS-01 challenge instead of HTTP-01:
   ```
   certbot certonly --authenticator manual --installer none --preferred-challenges dns \
     -d business.visawithease.com --agree-tos -m <your-email>
   ```
   This pauses asking you to add a `_acme-challenge.business.visawithease.com` TXT record; add it, wait for it
   to resolve (`dig +short TXT _acme-challenge.business.visawithease.com`), then continue. The certificate has no
   auto-renew hook (manual DNS-01 can't auto-renew) — repeat this command before it expires.
3. **Add the Apache vhosts.** Mirror the exact pattern the working `www.visawithease.com` site already uses —
   do **not** copy its `sites-available` file if one exists; read the one in `sites-enabled` instead, since on
   this server the two can differ. The important detail: the SSL vhost must bind to
   `<VirtualHost 127.0.0.1:8443>` (the socket Apache actually listens on behind HAProxy), not `<VirtualHost
   *:443>` — the latter creates a second, bogus `NameVirtualHost` group that never receives real traffic
   correctly. See `/etc/apache2/sites-available/business.visawithease.com.conf` (port 80, redirects to https) and
   `business.visawithease.com-le-ssl.conf` (port 443, `ProxyPass /api/` to `127.0.0.1:3021` and `ProxyPass /` to
   `127.0.0.1:8091`) on the server for the exact working files. Then:
   ```
   a2ensite business.visawithease.com-le-ssl.conf
   apache2ctl configtest
   systemctl reload apache2
   apache2ctl -S | grep -A1 business.visawithease.com   # confirm it's under the 127.0.0.1:8443 group, not *:443
   ```
4. **Start the product.** From the repository root:
   `docker compose -f deploy/business/docker-compose.business.yml --env-file apps/backend/.env.business up -d --build`
5. **Check it is alive:**
   - `curl -s https://business.visawithease.com/api/health` → `{"status":"ok"}`
   - `curl -s -o /dev/null -w "%{http_code}" https://business.visawithease.com/api/applications` → `404` (personal
     features are not served here)
   - Open `https://business.visawithease.com/` in a browser → it goes to the business sign-in page.
6. **Run the browser test against it:**
   `PLAYWRIGHT_BASE_URL=https://business.visawithease.com VITE_API_BASE_URL=https://business.visawithease.com/api npx playwright test tests/b2b.spec.ts`
   (the test starts its own local servers unless told otherwise; point it at the public address once the
   configuration supports that).

## Email

`POST /b2b/requests` emails the supplier their link automatically when SMTP is configured
(`SMTP_USER`/`SMTP_PASS`, optionally `SMTP_FROM`) — the response's `emailed` field says whether it actually sent.
Without SMTP configured, the link is still created and shown once in the company's dashboard for them to send
themselves; nothing fails either way.

## Automated document checks

When a supplier uploads a file, `POST /b2b/supply/:token/documents` sends it to Gemini vision (same
provider/approach as the consumer app's own document audit, independent code and prompt) and gets back a
completeness check: does the file genuinely look like the claimed checklist item, is it legible, and does it
contain what that kind of document conventionally carries (an invoice's buyer/seller/goods/price, a bill of
lading's shipper/consignee/carrier, and so on). The result is shown to the supplier immediately and to the
company on the request's detail page. A clear problem (wrong document, or an overall "issues to fix" score)
marks the checklist item "needs review" instead of "received" — the same way an expiring document already does.

This requires `AI_MOCK=false` and `GOOGLE_GEMINI_API_KEY` in `.env.business` (not set by default — without
them, uploads work exactly as before, just with no automated check and `analysis: null`). It is a completeness
and plausibility check only, never a customs or regulatory ruling — see the prompt in
`apps/backend/src/b2b/tradeDocumentVision.ts` for exactly what it does and doesn't claim. The requesting
company always makes the final call on whether to accept a document.

## Known server issue (not specific to this product)

Plain `http://business.visawithease.com/` currently returns no response. This is a pre-existing, server-wide
Apache misconfiguration (`RemoteIPProxyProtocol` declared globally in `ports.conf` instead of scoped to the
`127.0.0.1:8443` listener) that affects every domain on this box, not something introduced by this deployment.
One attempt to fix it properly caused a regression on an unrelated customer's domain and was rolled back — fixing
it for real needs a maintenance window and more care than a one-off change, and touches other customers'
domains, so it needs explicit sign-off before trying again. HTTPS is unaffected.

## What this setup guarantees

- The business server answers only `/business`, `/b2b`, `/health` and the account-recovery routes. Every other
  path returns 404 (proved by the test "Product separation").
- The business web build contains only the business pages and the supplier link page.
- Business accounts and personal accounts use different sign-in doors, different sessions and different databases.
- Each product has its own JWT secret, so a personal token cannot be used on the business domain even if it leaked.

## Still to do before real customers

- Two-factor sign-in for business accounts. (Note: the consumer product has 2FA *enrollment* but doesn't enforce
  it at sign-in either yet — this isn't a business-specific gap, the whole app is in the same state.)
- `GOOGLE_GEMINI_API_KEY` / `AI_MOCK=false` aren't set in production yet — the automated document check above is
  built, tested and verified working (real Gemini call, confirmed end to end) but currently off in production
  until those are configured.
- Reminders before a supplier link expires (the link is emailed on creation now; no follow-up reminder exists).
- Backups and monitoring for the business Firebase project.
- The real company postal address in `COMPANY_POSTAL_ADDRESS` (still a placeholder).
- Fixing the plain-HTTP server issue above, with sign-off.
