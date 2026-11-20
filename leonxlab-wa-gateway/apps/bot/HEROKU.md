# Heroku WhatsApp Bot Deployment

## Production topology

The production app uses the repository-root `Procfile` (`web: npm start`). `server.js`
starts the API and WhatsApp bot as child processes in the same Heroku web dyno. Keep
exactly one `web` dyno; do not scale a separate bot worker for this setup. The bot's
Supabase lease prevents two processes from opening the same WhatsApp session, and the
parent waits up to 20 seconds for children to shut down cleanly.

`apps/bot/Procfile` is the correct command only when deploying the bot folder by itself;
it is not the production Procfile for the combined app.

## Supabase setup

Run these migrations in order in the production Supabase project before deploying:

1. `supabase/migrations/20261116143000_wa_session_lock.sql`
2. `supabase/migrations/20261116150000_wa_auth_atomic_write.sql`

The app must already have `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` configured.
Set `WA_AUTH_STORE=supabase` to enable persistent auth and the singleton lease.
`WA_SESSION_NAME` is optional and defaults to `owner`.

## Deploy and scale

Deploy the repository root as usual, then ensure there is exactly one web dyno:

```bash
heroku ps:scale web=1 -a nama-app
heroku ps -a nama-app
```

Pair through the existing `/whatsapp-setup` QR page. On shutdown, the bot closes the
socket, flushes queued auth writes, and releases its lease before exiting.
