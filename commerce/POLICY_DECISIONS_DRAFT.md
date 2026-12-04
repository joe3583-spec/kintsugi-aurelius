# Customer policy decisions — December 4, 2026

## Owner-approved decisions

- All sales final. No returns or refunds for merchandise, books or digital purchases, except where applicable law requires otherwise. Do not promise blanket rejection of defective-item remedies or statutory consumer rights.
- Customers may delete uploaded source photos immediately after their statue is created, without a waiting period. Deletion of photos is separate from deletion of generated artwork and legally required order records.
- Publish the returns/refunds policy on customer support and beside product/purchase information. Do not retroactively use new terms to deny rights under an earlier purchase agreement. Lulu purchases remain subject to applicable provider terms.

## Implementation requirements before opening sales or uploads

- Keep refund/dispute webhook revocation and payment security intact; a store policy does not disable processor dispute handling or legally required remedies.
- Ensure the final direct checkout flow presents the policy before payment. Digital and merchandise sales remain closed under their existing launch gates.
- Private source-photo uploads and immediate authenticated deletion are implemented in `commerce/statue-studio/`. Ownership, old-link revocation, storage removal, queued/in-flight cancellation and seven-day expiry have automated coverage. Paid live creation remains disabled until the real provider and live tax setup are verified.
- Identify any provider-side retention or backup limitations accurately; do not promise instant erasure from every provider/backup without verification.
- Other unfinished privacy, processing, delivery and cancellation details still require completion. No return deadlines, replacement promises, governing-law clause or cancellation fee is invented here.

Official sources checked: https://oag.maryland.gov/our-office/pages/consumer-protection-division.aspx and https://regs.maryland.gov/us/md/exec/comar/02.01.05.04
