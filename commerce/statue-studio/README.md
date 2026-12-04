# Private Statue Studio

Release status, December 4, 2026: private photo uploads and immediate source deletion are open. Live generation and payments remain closed. No live payment or fulfillment order was placed during testing.

## Production

- Worker: `ka-statue-studio`, https://ka-statue-studio.joe3583.workers.dev/
- Private R2 bucket: `ka-statue-studio-private`
- D1: `2f963c97-1625-48c1-91ed-0ddee9a55b81`
- Queue: `ka-statue-studio-jobs`; consumer batch 1, concurrency 1, retries 3.
- Daily expiry cleanup: `17 4 * * *` UTC; expired photos are inaccessible immediately even before cleanup.
- `UPLOADS_ENABLED=true`; `GENERATION_ENABLED=false`, `PROVIDER_VERIFIED=false`, `TAX_SETUP_VERIFIED=false`.
- The provider binding points to the existing private OpenAI adapter. Its spending gate remains off. No provider secret is copied into this repository.

## Privacy and access

The browser resizes PNG/JPEG photographs to PNG and removes embedded metadata. Server validation bounds dimensions, decompressed size and upload size. R2 has no public image URLs. Sessions use a Secure, HttpOnly, SameSite cookie; restoration uses a random recovery code stored only as a server-side hash. Save the code: anonymous workspaces cannot otherwise be recovered after losing the session.

Every photo/media/mutation route checks studio ownership. Same-origin checks and daily upload/workspace limits constrain abuse. Uploading alone does not send a photo to OpenAI. Source photos expire after seven days. Explicit deletion tombstones access before removing R2 bytes; failures remain queued for cleanup. Old links return 410. Queued/in-flight work is cancelled, and a late result cannot be published after deletion. Previously sent provider requests cannot be recalled; provider logs/backups have separate retention. Deleting a source preserves separately approved artwork and payment records.

## Payment and creation preparation

Fixed planned price: USD 4.99 plus tax, with up to three creation attempts including corrections and failed inspections. Customer final-sale acknowledgement is recorded before redirect. Stripe is authoritative: a return page never marks an artwork paid. The signed webhook verifies mode, payment link, exact price, completed automatic tax and the project reference. Refund/dispute events revoke purchaser access. Jobs are claimed once; uncertain billed provider calls are not automatically repeated.

The inspection must pass the approved stone-eye, expression, clothing, engraving and brand constraints before customer approval can unlock PNG download. Compatibility with personalized merchandise remains unavailable until supplier layouts are verified.

## Verified safely

`node --test commerce/statue-studio/studio.test.mjs` passes ownership/recovery, consent/PNG/CSRF validation, immediate storage deletion and old-link revocation, fail-closed setup, signed payments, queue idempotency, approval/download protection, deletion during generation, refunds/disputes, expiry and the attempt cap.

Live HTTP checks passed on December 4: upload 201; owner photo 200; anonymous photo 401; restored session photo 200; disabled live checkout/generation 503; deletion 200; previously working photo URL 410. D1 confirms the deletion tombstone and completed storage removal. The uploaded image was a disposable technical fixture, not a customer photograph.

The isolated sandbox uses `ka-statue-studio-sandbox`, its own database/bucket/queue, a test-only Stripe Payment Link and webhook, and a private deterministic fixture provider. A browser test completed USD 4.99 + USD 0.30 sandbox tax, webhook-confirmed payment, queue processing, preview and customer approval with the protected download action. Fixture generation does not verify real likeness, artwork quality, provider availability or provider costs.

## Remaining release gates

- No active live Stripe Tax registrations were returned on December 4. Confirm actual Maryland approval before configuring the corresponding live registration; sandbox registration is not a business license.
- Verify the real provider with an approved portrait and a bounded authorized budget. Validate the currently configured model, likeness, text, invariant inspection, runtime and failure/correction cost. Keep production spending and verification gates closed until this passes.
- Prepare and verify live payment link/webhook with the correct digital-art tax classification and actual tax registration before enabling paid creation. The test link must never be used in production.

## Deployment

Apply `schema.sql` to D1, provision private R2 and the queue, and upload `worker.mjs`, `ui.mjs`, `provider/png.mjs`, `provider/policy.mjs` plus the root `customer-shell.mjs`. During module upload rewrite the UI's `../../customer-shell.mjs` import to `./customer-shell.mjs`. Bind `DB`, `FILES`, `JOBS`, `PROVIDER`, `LIMITER`; use encrypted `RATE_SALT` and, when payments are enabled, `STRIPE_WEBHOOK_SECRET`. Preserve inherited secrets on updates. The deterministic fixture provider is sandbox-only and must never be bound in production.
