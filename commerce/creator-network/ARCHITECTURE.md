# Creator Network — Phase 1 architecture (2026-12-07)
Status: proposed architecture; no production deployment or payment activation.
Baseline: 23fb8d3f3760292cb5d5245898b47561ffeea48b. GitHub Pages frontend, Cloudflare Workers backend, 13 Workers, four D1 databases, three R2 buckets observed. Existing digital-store and comics modules and regression tests must remain intact. Public repository: never commit secrets, creator records or private works.
## Boundaries
Use a separate creator Worker, D1 database and private R2 bucket in isolated staging; resource provisioning requires cost/allowance verification. Reuse proven purchase entitlement mechanisms only after reviewing identity and integration contracts. No direct production writes or new payment routes. Existing Lulu/PrintKK and original storefront remain unchanged. Public UI later uses existing black/gold design and /creators paths. No creator sales until owner approval.
## Data model and gates
Applications, configurable categories, hashed expiring single-use invitations, creator memberships, roles, profiles, submissions, immutable submitted versions, file metadata, reviews, agreement versions and acceptances, audit events, order-line allocations, immutable ledger entries, payouts and dispute adjustments. Store monetary amounts as integer minor units and commission in basis points, snapshotted per order line. Foreign keys and uniqueness enforce ownership and idempotency. Admission states pending/needs_information/approved/declined/suspended; product states draft/submitted/needs_changes/approved/published/withdrawn. Server checks active membership and exact approved revision, not client flags. Suspension blocks new sales and uploads but does not automatically revoke legitimate prior customer access.
## Security
Select existing identity provider only after audit; admin MFA, server-side RBAC and creator ownership checks on every request, secure sessions, CSRF, rate limits, Turnstile, verified email, invitation expiry/revocation and atomic consumption. Private quarantined uploads with size/type limits and malware review, no public object URL or listing, separate approved previews, purchase-authorized downloads with short-lived scoped access. Keep public previews and paid assets separate. Audit changes without logging secrets or private content. Watermarking deters sharing, cannot guarantee prevention.
## Payments (proposal only)
Stripe Connect sandbox, US-only pilot proposed for review, hosted onboarding and Express dashboard; separate charges and transfers support multi-seller carts. Platform liability and merchant-of-record status require legal/tax approval. 8000/2000 basis points test only; net-after-cost allocation illustrative, not approved. Track tax, fees, fulfillment, refunds, reversals, chargebacks and reserves separately. Verify signed webhooks, event uniqueness, exact line reconciliation and transfer idempotency. Live creator sales and payouts default disabled. Existing Maryland tax gate must not be bypassed.
## Rollout gates
1. Inventory routes, bindings (names/types only), schema metadata, authentication, hosting, billing and regression baseline; confirm backups and restore procedure.
2. Implement admission and invitations in staging; test abuse and concurrent redemption.
3. Admin review, role isolation and audit logging.
4. Profiles and storefronts; only approved public content.
5. Creator submissions, quarantine and exact version approval.
6. Sandbox payment simulation; reconcile mixed carts, tax, refund and disputes; no live transfers.
7. Security review, desktop/mobile and existing checkout regression tests; professional review of distribution license, IP ownership, DMCA, privacy, content, refund, payout and marketplace tax obligations.
8. Owner-authorized private launch, feature flags and rollback to previous deployment; no destructive schema changes.
## Open verification
Public web snapshot stale; current browser checkout not yet tested. Source tree and selected files inspected, not full code review. Database schemas, current billing, R2 access policies, Lulu and PrintKK credentials/permissions, Stripe Connect eligibility and staging deployment controls remain unverified. No production backups taken yet. No expenses incurred by branch/document creation.
