# Kintsugi Aurelius — Lulu integration (staging only)

The public storefront is GitHub Pages. Do not put credentials in HTML, browser JS, or this public repository. Deploy a separate server-side service only after owner approval. This branch is not a live checkout; no print order method exists.

## Secure setup
Store LULU_CLIENT_KEY, LULU_CLIENT_SECRET, LULU_TOKEN_URL and LULU_API_BASE in the selected backend's secret settings, not source control. Verify exact token URL and grant against https://api.lulu.com/docs/ before live use. The authentication helper is isolated and tested with a mock, not live credentials. Run `npm test` in this directory.

## Release gates
- Choose secure backend and configure secrets by owner-controlled entry.
- Confirm approved print interior and cover files, catalog IDs and exact Lulu package IDs.
- Implement price quotes, address validation, verified payment webhooks, duplicate-order prevention, manual release gate, tracking and error reconciliation.
- Use sandbox only with explicit authorization where a separate sandbox account is required; no production submission, payment authorization, or catalog publication until owner approval.
- Lulu Direct Buy Buttons require a published print project and Stripe onboarding. Preserve existing storefront until approved product and checkout are ready.
