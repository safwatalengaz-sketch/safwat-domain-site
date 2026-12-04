# Protected Project 02 staging Worker

This adapter serves the existing Project 02 review manifest with Supabase Staging. It has no production routes or custom domains.

## Build and verification

Run from a clean review checkout.

```powershell
node project02-review/cloudflare/prepare-assets.mjs
node --test project02-review/cloudflare/worker.test.mjs
wrangler deploy --dry-run --config project02-review/cloudflare/wrangler.json
```

The build validates the SHA-256 and length of each manifest asset. Large video files are split into internal segments and reconstructed with byte-range support. The browser cannot fetch internal chunks directly.

## Staging deployment

Use the Workers Free plan. Configure `REVIEW_ORIGIN` only for the exact staging hostname. Upload `STAGING_GATE_HASH` (SHA-256 of a random 32-byte hex access code), `STAGING_SESSION_KEY` (independent random 32-byte hex key), and `STAGING_PUBLISHABLE` via Wrangler Worker Secrets. The Supabase binding takes only the staging publishable key. Keep the access code outside the repository and evidence. Rotate the signing key to invalidate all sessions. Use the deployed staging configuration with `workers_dev` enabled only after provisioning the gate, and keep version previews disabled.

The outer gate runs before assets, uses rate-limited same-origin form submissions, and signs host-bound cookies with eight-hour expiry. All responses use no-store. Supabase still enforces its own roles, RLS and media authorization. The Cloudflare rate limiter is per location. The source configuration defaults to an inactive workers.dev route. The `fetch_redirect_error` compatibility flag rejects upstream redirects without forwarding headers.

Verify authorized homepage, manifest, property, feed, and dashboard requests. Verify unauthorized direct assets, API, and private media are denied, and that the outer gate alone cannot authorize private media. Verify staging-specific Supabase redirects and collector origin independently.

## Rollback

Disable the staging workers.dev route first. If needed, roll back to the known disabled deployment. Keep version previews disabled and verify public denial. Production DNS and branch are outside this rollout.
