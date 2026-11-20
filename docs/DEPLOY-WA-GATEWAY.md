# WhatsApp Gateway Deployment

The WhatsApp gateway runs Baileys and the LxOTP API in one independent service. The main LeonXLab app remains the customer-facing dashboard and proxies legacy `/api/otp/*` requests to the gateway. Internal app-to-gateway calls use `Authorization: Bearer ...`; the browser never calls internal gateway routes directly.

## Before deploying

1. Use the same Supabase project as the current bot and main app. Deploy the main app first so its normal database startup can apply application-schema migrations, including LxOTP tables. The gateway deliberately does not run the main app's full migration set.
2. Confirm these Supabase migrations are applied. They are already present in this repository; do not create duplicate tables or functions:
   - [`20261116143000_wa_session_lock.sql`](../supabase/migrations/20261116143000_wa_session_lock.sql) creates the atomic `wa_lock` lease RPCs.
   - [`20261116150000_wa_auth_atomic_write.sql`](../supabase/migrations/20261116150000_wa_auth_atomic_write.sql) makes session writes atomic and preserves the `tickets` row when clearing auth.
3. If the Supabase migrations are applied manually, check for `wa_acquire_or_renew_lock`, `wa_release_lock`, `wa_write_session_batch`, and `wa_clear_session_auth`. The gateway uses the Supabase service-role key to call them.
4. Generate two independent random secrets of at least 32 characters: one for `WA_GATEWAY_TOKEN` and another for `ADMIN_TOKEN`. Configure the first as `WA_GATEWAY_TOKEN` on both services and the second as `ADMIN_TOKEN` on the gateway and `WA_GATEWAY_ADMIN_TOKEN` on the main app. Never commit either value.

## Livemy.app

The repository includes a Dockerfile based on `node:22-slim`; the intended deployment is from this repository's Dockerfile and build context at the repository root. Configure the service's start command only if the platform does not detect the Dockerfile; the image runs `node src/server.js`.

The Livemy.app information reviewed for this setup indicates that an always-on paid plan is needed for a continuously connected WhatsApp session, and that custom-domain DNS targets are shown in its dashboard (an A record was indicated). Use the exact record name and target shown for this service; do not guess an IP or reuse a target from another app. HTTPS is expected to be provisioned by the platform after DNS validation.

The following details were not verified in the available official material and must be confirmed in the Livemy dashboard/support before production cutover:

- Whether the selected plan accepts a custom Dockerfile/repository build, and the supported Docker build context.
- Whether the runtime forwards `PORT` and exposes the container on `0.0.0.0`.
- The health-check configuration and path support.
- Exact Node/Docker runtime versions, RAM/CPU quotas, persistent disk availability, and any idle/sleep behavior on each plan.
- The exact A/CNAME record type and target assigned to this service.

Do not treat the deployment as production-ready until the service is always-on, can reach Supabase, passes `/healthz` and `/readyz`, and the custom domain has valid HTTPS.

### Deploy and configure

1. Create a Livemy service from this repository using the Dockerfile, if supported by the selected plan.
2. Add every required variable from [`apps/bot/.env.example`](../apps/bot/.env.example) in the Livemy environment-variable dashboard. Do not upload `.env` or paste secrets into source files.
3. Set `NODE_ENV=production`, `PORT` to the platform-provided port (or `3000` if it requires a fixed value), `WA_AUTH_STORE=supabase`, `PUBLIC_BASE_URL=https://lma1s-wa.leonxlab.com`, and `MAIN_API_URL=https://leonxlab.app`.
4. Set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_DB_URL` (or `DATABASE_URL`) for the existing database. Keep `WA_SESSION_NAME` equal to the current session name so the service uses the same auth rows and lease.
5. Set both gateway secrets, `OWNER_NUMBER` or `OWNER_JID`, `JWT_SECRET` (the same value as the main app), and `QRIS_STRING` for LxOTP top-ups. Add `PAYMENT_CONFIG_SECRET` if owner payment-credential commands are used. Add all five `R2_*` values only when customer media forwarding is configured.
6. Configure `WA_GATEWAY_URL=https://lma1s-wa.leonxlab.com`, `WA_GATEWAY_TOKEN`, and `WA_GATEWAY_ADMIN_TOKEN` in the main app's environment. Keep the token values out of the dashboard URL and client-side variables.
7. Add the custom domain `lma1s-wa.leonxlab.com` in Livemy and create only the DNS record(s) that Livemy assigns. Wait for TLS/HTTPS to become active.
8. Verify:

   ```text
   https://lma1s-wa.leonxlab.com/healthz   -> 200 while starting or waiting for the lease
   https://lma1s-wa.leonxlab.com/readyz    -> 200 only while WhatsApp is open; otherwise 503
   ```

   `healthz` and `readyz` are liveness endpoints and do not expose credentials, phone numbers, or QR content.

## Keeping the gateway copy in sync

`leonxlab-wa-gateway/` is a self-contained copy of the files the standalone gateway service needs
(bot, OTP routes, LxPay settlement + notifications, database connection). It is built and shipped
independently — the Livemy/VPS deploy builds its Dockerfile at that folder's root — so shared
sources must stay in lockstep with the main app. After editing any shared file (LxPay service,
notify service, bot, auth middleware, QR service), run:

```sh
npm run sync:gateway
```

The script compares content (ignoring CRLF) and rewrites only files that actually changed; commit
and push both folders together afterwards. The gateway never imports from outside its own folder,
so a missed sync fails at its build or boot rather than diverging silently in production.

### What the gateway service needs at runtime

- Its own env file (see `leonxlab-wa-gateway/apps/bot/.env.example`): `WA_GATEWAY_TOKEN`,
  `ADMIN_TOKEN`, `MAIN_API_URL=https://leonxlab.app`, `JWT_SECRET` (same value as the main app),
  Supabase credentials, and `QRIS_STRING` for LxPay/LxOTP top-ups.
- The same Supabase project as the main app: LxPay settlements, merchant balances, and the
  WhatsApp session lease all live there, so both services see the same data.
- Port: the service listens on `$PORT` (Docker maps it; a reverse proxy in front terminates TLS).
- Health endpoints: `/healthz` (liveness) and `/readyz` (200 only while WhatsApp is connected).

### Data flow between the two servers

1. A LxPay transaction is settled by the main app (`leonxlab.app`, statement matching).
2. The main app calls the gateway `POST /bot/notify-lxpay` (Bearer `WA_GATEWAY_TOKEN`) and the
   bot notifies the owner and the merchant on WhatsApp.
3. Order/license notifications ride the same path (`/bot/notify-license`). The gateway never
   calls the main app's browser endpoints; it uses `/api/customers/internal/whatsapp/:phone`
   with the internal secret for customer self-service commands.

## Main app on Heroku

The root `Procfile` now contains only `web: node server.js`; the web dyno no longer starts a WhatsApp child process. Set these Config Vars in Heroku (or the main app's hosting environment):

```text
WA_GATEWAY_URL=https://lma1s-wa.leonxlab.com
WA_GATEWAY_TOKEN=<same random value as gateway WA_GATEWAY_TOKEN>
WA_GATEWAY_ADMIN_TOKEN=<same random value as gateway ADMIN_TOKEN>
```

Keep the existing `JWT_SECRET` and `PAYMENT_CONFIG_SECRET` values unchanged. The gateway needs the main app's `JWT_SECRET` to validate existing admin cookies for the LxOTP portal. Do not create a separate Heroku bot worker; scale the main app to its normal web count only:

```powershell
heroku ps
heroku ps:scale web=1
heroku config:set WA_GATEWAY_URL=https://lma1s-wa.leonxlab.com
```

Set the two secret values through the Heroku Config Vars dashboard or your password manager-backed deployment workflow; do not put real values in shell history or this repository. If the main app is hosted on Vercel instead, set the same three variables in the production environment and redeploy.

## One-time cutover and session reset

1. Deploy the gateway with the correct Supabase settings while the old bot is still running. It should report `/healthz` 200 and `/readyz` 503 while the old bot owns the lease. It must not create a socket or send messages in standby.
2. Deploy the main app with the gateway URL and tokens. The legacy `https://leonxlab.app/api/otp/*` routes remain a reverse proxy and include deprecation headers; do not remove them until customers have migrated.
3. Stop the old bot process/deployment and wait for its graceful shutdown. Confirm no old process remains before resetting auth.
4. On the linked phone, log out the old LeonXLab session from WhatsApp **Linked devices**.
5. Only if the old session must be reset, call the migration's owner-scoped cleanup function from the Supabase SQL editor after all bot processes are stopped:

   ```sql
   SELECT public.wa_clear_session_auth('<WA_SESSION_NAME>');
   ```

   This removes auth rows for that session while preserving `<WA_SESSION_NAME>:tickets`; it also clears legacy `wa_auth` rows for the same session prefix. Do not delete the entire `whatsapp_sessions` table.
6. Open the main app's protected WhatsApp setup screen (or its admin pairing flow) and scan the QR. The gateway's raw `/bot/qr` endpoint requires `ADMIN_TOKEN` and should not be exposed in a browser.
7. Verify `/readyz` becomes 200, the main dashboard status is healthy, and both OTP URLs work:
   - New: `https://lma1s-wa.leonxlab.com/api/otp/v1`
   - Temporary compatibility proxy: `https://leonxlab.app/api/otp/v1`
8. Test ticket replies, owner notifications, and an OTP against a test account. Restart the gateway once; it should reconnect using the same Supabase auth state without another QR scan.

## VPS migration using the same image

Build and run from the repository root; the `.env` file must be created securely on the VPS and excluded from version control:

```sh
docker build -t leonxlab-wa-gateway .
docker run -d --name leonxlab-wa-gateway --restart unless-stopped \
  --env-file /etc/leonxlab/wa-gateway.env \
  -e PORT=3000 -p 127.0.0.1:3000:3000 \
  leonxlab-wa-gateway
```

Example Caddy site:

```caddy
lma1s-wa.leonxlab.com {
    reverse_proxy 127.0.0.1:3000
}
```

For Nginx, proxy HTTPS traffic to `http://127.0.0.1:3000`, forward the original `Host`, `X-Forwarded-For`, and `X-Forwarded-Proto` headers, and configure TLS with a trusted certificate.

To let systemd supervise the container, remove `--restart unless-stopped` from `docker run` and use a unit such as:

```ini
[Unit]
Description=LeonXLab WhatsApp Gateway container
Requires=docker.service
After=docker.service

[Service]
Restart=always
ExecStart=/usr/bin/docker start -a leonxlab-wa-gateway
ExecStop=/usr/bin/docker stop -t 20 leonxlab-wa-gateway

[Install]
WantedBy=multi-user.target
```

Use either Docker's restart policy or systemd supervision, not both. PM2 is unnecessary when Docker/systemd already supervises the container; never run two containers against the same `WA_SESSION_NAME`.

## Customer documentation and transition

The supported new base URL is `https://lma1s-wa.leonxlab.com/api/otp/v1`. The old `leonxlab.app` URL is temporarily retained as a proxy and marked deprecated in the customer docs. The planned retirement date is intentionally blank; fill it in only after customer migration is complete.

## Operational checks and risks

- Start two gateway instances with the same `WA_SESSION_NAME`: one may hold the Supabase lease; the other must stay in standby with `/readyz` 503. If renewal fails, the owner closes its socket and stops sending.
- A database migration not applied to the production Supabase project prevents lease/auth RPC calls. Apply the existing migration files before starting the new service.
- The gateway and main app share the Supabase database, `JWT_SECRET`, and selected WhatsApp auth session. A mismatch in any of these can prevent LxOTP access or pairing.
- Livemy's exact resource quotas, durable storage, Docker support, health-check behavior, runtime port contract, and assigned DNS target remain unverified. Confirm them with the provider before cutover.
- WhatsApp can require re-pairing after a revoked Linked Device session. Do not manually edit or copy auth key rows.
