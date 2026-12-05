# Production Worker candidate

The Worker named `safwat-project02-production` accepts requests on `https://safwatalengaz.com` and connects only to the production Supabase project. It uses the application's Supabase authentication and live permission checks. Its private-media gateway rechecks the caller's owner role before requesting the object. The Worker requires the existing production publishable key as `PRODUCTION_PUBLISHABLE`. Never bind a service role or a secret API key to the Worker.

Build from a checkout with production source commit `d1b1343d9c34987d28fd5c90d1db06822cf9f6e2` locally available. The production build verifies the V4 source manifest and retains the currently deployed marketing collector and advertising configuration byte-for-byte from that commit. It emits a separate production manifest and static asset directory.

```powershell
node project02-review/cloudflare/prepare-assets.mjs --production
node --test project02-review/cloudflare/worker.production.test.mjs
wrangler deploy --dry-run --config project02-review/cloudflare/wrangler.production.json
```

The configuration contains no routes, public version previews, or `workers.dev` exposure. Do not add a live route until the approved DNS plan is ready and the operator has verified a production database backup and isolated recovery. Apply only the required reviewed migrations after that checkpoint. Deploy the reviewed staff provisioning Edge Function to the production project only after its database functions and production Auth redirect and mail setup are verified. Its source pairs each supported Supabase project with exactly one accepted origin.

Before switching traffic, verify that the Cloudflare zone preserves email and other unrelated records and that the existing production origin and source checkpoint can be restored. After the approved cutover, verify the production identity, anonymous/admin separation, data, property media, and all approved admin pages. On critical regression, restore the saved DNS and current GitHub Pages origin using the approved rollback, then verify both the site and mail-related records.
