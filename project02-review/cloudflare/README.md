# Protected Project 02 review Worker

This adapter serves the existing Project 02 review manifest and Supabase Staging. It has no production routes or custom domains. The generated assets and manifest are excluded from source control. Use a fresh checkout of the agreed review revision to assemble the deployable snapshot.

## Build and verify

Run from the review checkout.

```powershell
node project02-review/cloudflare/prepare-assets.mjs
node --test project02-review/cloudflare/worker.test.mjs
wrangler deploy --dry-run --config project02-review/cloudflare/wrangler.json
```

The asset build verifies the SHA-256 and length of each original manifest entry. It copies only tracked manifest assets and stores all MP4 and WebM files in internal segments to support byte ranges consistently, including the oversized Ranouna video. The response preserves the byte-exact original, HEAD, partial ranges and unsatisfiable ranges. No R2 bucket is required. Rebuild from a fresh checkout to avoid stale generated files.

## Cloudflare configuration

1. Use the already-authorized Cloudflare account and its existing workers.dev namespace. Confirm Workers deployment and Zero Trust Access management permissions. Keep version preview URLs disabled.
2. Create or configure the self-hosted Cloudflare Access application for the exact staging hostname. Permit only the approved Safwat reviewers. Obtain the application AUD tag and organization team URL.
3. Configure REVIEW_ORIGIN as the exact HTTPS staging origin without trailing slash, ACCESS_ISSUER as the exact HTTPS team domain, ACCESS_AUDIENCE as the Access AUD tag, and STAGING_PUBLISHABLE as the current Staging project publishable key. No service role key is needed. The Worker rejects all requests until the origin and Access assertion checks pass. Static assets use run_worker_first to enforce the same gate. Public private-media paths also enforce Supabase OWNER_ADMIN per request.
4. Deploy to the staging Worker only. Verify the Access sign-in page from a signed-out normal browser. After authorized sign-in, verify /__release.json, the response release and adapter fingerprints, and the property, dashboard, private media and media-range checks.
5. With separate authorized Supabase management access, align the Staging authentication redirect allowlist and collector exact-origin allowlist to the verified origin. Verify sign-in callback and an actual collector preflight. Avoid replacing unrelated approved Staging origins. Preserve production configuration.

The Worker checks the Cloudflare-signed assertion because the Static Assets router does not forward ctx.access. Official references: https://developers.cloudflare.com/workers/configuration/cloudflare-access/ and https://developers.cloudflare.com/workers/static-assets/.

## Rollback

Roll back only this staging Worker to its preceding protected deployment. If it has no preceding protected deployment, disable the staging route. Leave the Access application in place during rollback and verify unauthenticated denial before sharing the URL. The original content release is recorded in the source release manifest; the adapter digest is derived separately during assembly. Do not move production DNS or publish the review branch to production.

