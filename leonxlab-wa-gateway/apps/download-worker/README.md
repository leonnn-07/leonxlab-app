# Private release downloads

The Worker serves private objects through the `PRIVATE_RELEASES` R2 binding. Do not enable public
bucket access or add an R2 public domain. The Worker has no S3 access key; API-side credentials are
used only to create upload URLs and run the GitHub migration script.

1. Create a private R2 bucket and put its exact name in `wrangler.toml`.
   Apply `r2-cors.json` to the bucket so the authenticated admin page can use presigned uploads.
   Adjust `AllowedOrigins` if the web app uses a different origin. CORS does not make objects public.
2. Set `DOWNLOAD_SIGNING_SECRET` in the API environment and as a Worker secret:

   ```powershell
   npx wrangler secret put DOWNLOAD_SIGNING_SECRET --config apps/download-worker/wrangler.toml
   npx wrangler deploy --config apps/download-worker/wrangler.toml
   ```

3. Set `DOWNLOAD_WORKER_URL` in the API environment to the deployed Worker URL. Set
   `API_BASE_URL` in `wrangler.toml` to the public API origin. Both must use HTTPS.
4. Configure the API's R2 S3-compatible credentials as server-only environment variables:
   `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and optionally
   `R2_ENDPOINT`.
5. Apply the database migration. Preview/migrate all existing private app storage and public
   ReleaseHub files, plus GitHub references for the chosen repository/tag:

   ```powershell
   npm run releases:migrate-r2 -- --dry-run
   npm run releases:migrate-r2
   npm run releases:migrate-r2 -- --repo owner/repo --tag v1.2.3 --dry-run
   npm run releases:migrate-r2 -- --repo owner/repo --tag v1.2.3
   ```

The commands without `--repo`/`--tag` copy legacy private app objects and ReleaseHub files from
Supabase/local storage. The GitHub command copies matching `product_downloads` and ReleaseHub
records. All copies use `product/version/filename` keys and update their database references.
Set `GITHUB_TOKEN` only on the API host when a private source repository or higher GitHub API
limits require it.

The migration updates database references but does not delete the source files. After verifying
the migrated downloads, retire the old GitHub release assets (or make their repository private)
and remove old objects from the public Supabase `releases` bucket. Otherwise their previous public
URLs will continue to work even though the application now serves files from private R2.
