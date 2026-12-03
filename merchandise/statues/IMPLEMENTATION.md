# Create Your Own Statue — implementation checkpoint

December 3, 2026. **Partial implementation, not a completed customer feature. No paid image calls, live payments, production orders or subscriptions were initiated.** Existing website artwork, typography, slogan and public shop pages are unchanged.

## Implemented source

- Worker routes for private session creation, consent, normalized photo upload, generation, strict inspection, artwork preview, exact-version approval and deletion. Defaults refuse all uploads/generation until approved adapters, storage, privacy, budget and abuse controls are configured.
- Fixed server prompt includes every specified statue standard. Customer input is a restricted pedestal name and a correction category, never an unrestricted prompt. Existing statues are not edited, downloaded or regenerated.
- Candidate OpenAI generation/inspection adapter and Gemini generation adapter. Neither is selected, deployed as an API service, authenticated or tested against real providers. Any candidate adapter must be reachable only through service bindings, with public routes and workers.dev disabled. These implementations follow current official examples; paid account/model compatibility must be verified.
- Image inspection blocks missing checks, uncertainty or wrong name. This is a probabilistic visual check, not a mathematical guarantee; customer likeness/spelling approval remains mandatory. Empirical accuracy must be measured before claiming automatic design enforcement.
- Private R2 object keys and session capabilities; no public photo/artwork URL or gallery. Owner hashes, bounded uploads, PNG signature/chunk/CRC checks and metadata removal. Browser decodes JPG/PNG and re-encodes to PNG. The server's PNG parser is not a complete image decoder; provider/normalization validation and a penetration review are still needed before public uploads.
- Three attempts per statue, including failures, with idempotency and atomic D1 session/global reservation updates. Initial generation plus two correction attempts. Reserved budget is conservative accounting, not a guarantee of the provider invoice; an independently verified provider account cap is an activation prerequisite. No automatic retry after ambiguous provider timeouts.
- Original photo expires after 24 hours; draft artwork expires after 30 days. Explicit deletion revokes access before removing images. Cleanup code is present but requires a scheduled trigger and verified R2 lifecycle backstop before enabling uploads. No actual customer images are currently stored by this feature.
- Server-side cart builder deduplicates the proposed $4.99 fee by artwork, checks existing fee receipts and requires approved artwork and supplier previews. Test-only embedded Stripe session builder rejects live keys/responses and unknown shipping. These are tested modules, not connected customer cart endpoints.
- Print placement requires a verified supplier template; uses contain, never stretch/crop, and rejects upscaling. Documented PrintKK design-payload builder uses imageId/productCode/printAreaCode/isWhole. Bookmarks are rejected.
- Private review page uses existing Aurelius Imperial font and black/gold styling. It deliberately stops at approved artwork while supplier templates/previews/cart are unverified; no fake product preview or functional-purchase claim.
- Worker includes disabled-by-default routes and an admin-authenticated review-page route. No public navigation button was added. Production deployment is not included in this checkpoint.

## Verified tests

`node --test merchandise/statues/statues.test.mjs merchandise/*.test.mjs`

30 tests passed at the initial checkpoint: 16 new statue tests and 14 existing merchandise/payment tests. Tests use an actual in-memory SQLite database and simulated private object storage, generator and inspector. Coverage includes cross-owner access, wrong-origin writes, exact artwork approval, replays, failed inspections/attempt caps, deletion during generation, expiry, PNG metadata/corruption, print resolution, duplicate personalization fees, supplier mappings and live-key/payment rejection. Review inline JavaScript parses successfully.

These are not real photo-generation, desktop/mobile browser, personalized Stripe payment or PrintKK fulfillment tests. Existing prior notebook Stripe test evidence is not reused as evidence of personalized checkout.

## Provider comparison

Published capabilities are not measured statue-quality scores. No provider is selected. All three can be called over HTTPS from a Cloudflare Worker; asynchronous jobs or client polling should be added for production resilience rather than relying on one long browser request.

| Candidate | Relevant capability | Current price basis | Corrections and print implications | Commercial/privacy considerations |
| --- | --- | --- | --- | --- |
| Gemini Nano Banana 2.1; Gemini 3 Pro Image | Photo editing, multi-turn consistency; Pro emphasizes complex instructions/text. Gemini supports 4K output. Speed claims are qualitative until timed. | Published standard output equivalents: Nano Banana 2.1 $0.113/4K; Pro $0.24/4K, plus inputs/thinking and inspection. | Three 4K outputs: $0.339 or $0.72 output alone. Actual portrait dimensions, failed generations and inspection are additional checks. | Google does not claim ownership of generated content. Paid API data is not used to improve products. Verify billed project, processing terms, retention, and audience restrictions, including the current under-18 API-client restriction. |
| OpenAI GPT Image 2.6 Sunburst/Flare | Reference-image editing and complex instruction/text support. Compare both models on likeness and eye/name failures. No paid benchmark completed. | Token based; official guide lists $30/million image output tokens. Text/image input and inspection add cost; invoice usage is needed. | Every correction is another generation. Explicit output size/quality required for a meaningful estimate. Larger products may exceed the native image's acceptable print dimensions. | Business services agreement assigns output rights to customer where permitted and does not train on customer content by default. Verify API retention settings and organization eligibility. |
| BFL FLUX.2 Pro/Max/Flex; FLUX 3 Image as a newer alternative | FLUX.2 supports multi-reference editing; documented output up to 4MP. Newer FLUX 3 documentation lists up to 4K. Likeness/statue fidelity not tested. | Current official pricing page returns blank numerical rates in retrieved content; do not reuse historical Kontext prices as current quotes. Quote/calculator required. | Resolution-dependent pricing; correction and any required upscaling add cost. Older 4MP output may limit large product placement. | Current API terms grant broad input/output rights for product improvement/training. Do not send customer photos under those terms without resolving privacy and disclosures. |

**Suggested evaluation order, not selection:** Compare Gemini Nano Banana 2.1 and OpenAI Sunburst/Flare first using new adult test photographs with permission. Include glasses, smiles, different hairstyles and pedestal names. Record recognizability by the photo owner, every mandatory check, correct-name rate, native dimensions, p50/p95 elapsed time and total billed cost including rejected outputs and inspections. FLUX remains an alternative subject to a current quote and acceptable data terms. No API subscription is assumed necessary; prepaid/billed usage still needs approval.

## $4.99 fee and margin

The fee is a proposal, not an approved price. It must be charged once per approved artwork and tied to durable customer identity plus verified Stripe receipts; current browser-memory capabilities do not yet support account recovery or cross-device reuse. The receipt table and cart helper exist, but authenticated customer-library integration and signed payment-receipt writing remain outstanding. No receipt can be supplied by the customer as proof of payment.

Personalization contribution = $4.99 minus all initial/correction/failed image calls, inspection, rendering/upscaling, storage/operations, payment allocation, tax-service cost and refunds/support. Merchandise contribution separately subtracts exact production, destination/variant shipping and processing costs. Collected tax is not revenue. Account-specific fees are unverified; do not substitute an assumed Stripe rate.

Storage estimate must use measured compressed bytes × retention × stored versions. R2 cost/free-tier eligibility has not been verified in this checkpoint, so there is no claim of zero storage cost. Large desk mats are a specific risk: a 35.4 × 15.7 inch full-area image at 150dpi requires 5310 × 2355 pixels. A smaller statue can be placed within a verified layout, but a 4K image is not automatically suitable for an entire large mat. No upscaling should be presented as recovered detail.

## PrintKK verification

Official OpenAPI JSON was retrieved from https://api-docs.printkk.com/business . It documents:

1. `POST /api/v1/image`: JPG/JPEG/PNG, up to 100 MB, returning an image identifier.
2. `POST /api/v1/design`: productCode, isWhole and productPrintAreas containing imageId, printAreaCode and imageFillingMode. Design creation is asynchronous.
3. `POST /api/v1/order`: orderProducts referencing designSpecificationCode and quantity. This requires first creating and resolving the personalized design/variant, not simply passing an arbitrary photo URL to an existing order.
4. Order creation and wallet payment are distinct operations. Existing credentials permit read-only orders; no attempt was made to expand permissions or pay for production.

This is **documented workflow support**, not an end-to-end compatibility test. Existing signed API reads were reported as HTTP 406/timeouts. Credential authentication, personalized design creation, variant results, accurate supplier mockups, final costs/shipping, supplier photo/artwork retention/deletion and tracking must be verified. There are no verified product-specific PrintKK templates in this feature; unverified candidates are not selectable.

## Work still required before activation

Technical work that does not itself authorize spending:

1. Resolve PrintKK API connectivity using the existing account; obtain exact available product/variant/print-area data and native image requirements. Avoid copying legacy Printify dimensions into PrintKK templates.
2. Provision/configure dedicated private R2 storage and isolated D1 tables, verify access and usage costs, configure Turnstile/server rate limits and a scheduled cleanup plus R2 expiry policy. Keep approved existing artwork elsewhere unchanged.
3. After a provider is chosen, finish its adapter and validation benchmark, including image normalization/security, usage logging, asynchronous jobs, timeout recovery and controlled correction handling. Current code regenerates from the original photo with a correction category, so it may change more than the requested region; revision-preserving edits require implementation and testing.
4. Implement supplier upload/design polling, exact production-file composition, preview generation from the same production-file hash, product-preview approval endpoints and cart endpoints. No generic mocked product overlays can substitute for verified PrintKK geometry.
5. Connect customer accounts/My Library to approved artwork and fee receipts, including later orders and cross-device access. Add signed, idempotent Stripe test event handling for personalized carts and durable order/fee reconciliation. Existing merchandise webhook continues holding payments and never calls production.
6. Mount the feature on KintsugiAurelius.com with same-origin API routing. Current site is GitHub Pages and merchandise API is a separate Worker; same-domain routing must be configured and tested. Private source review does not establish public integration.
7. Complete new-photo end-to-end tests, mobile/desktop browser checks, real personalized Stripe test payments and webhook retries, supplier sandbox/unpaid design-order compatibility, notifications/tracking and book/Lulu regression checks. Physical samples require separate spending approval.

Financial/permission decisions still required:

- Provider choice and capped paid evaluation budget. No financial approval is being requested until actual provider/account readiness and a concrete test budget are presented.
- Confirm acceptable provider privacy terms and customer-facing retention. These notices are draft implementation copy, not verified deployed policy.
- Verify generation/correction/storage/processing and delivered product costs; approve the final one-time fee and retail prices.
- Authorize PrintKK order-write credentials/payment funding only when fulfillment tests are ready.
- Explicit final approval before live personalized sales. Tax readiness remains an existing shop prerequisite.

## Primary sources reviewed

- https://api-docs.printkk.com/business
- https://api-docs.printkk.com/custom/authentication.html
- https://api-docs.printkk.com/custom/signature.html
- https://www.printkk.com/help/faqs/1821347686071091562
- https://ai.google.dev/gemini-api/docs/pricing
- https://ai.google.dev/gemini-api/docs/image-generation
- https://ai.google.dev/gemini-api/terms
- https://developers.openai.com/api/docs/guides/image-generation
- https://developers.openai.com/api/docs/pricing
- https://openai.com/policies/services-agreement/
- https://docs.bfl.ai/quick_start/pricing
- https://docs.bfl.ai/flux_2/flux2_image_editing
- https://bfl.ai/legal/flux-api-service-terms

Infrastructure inspection confirmed that the account already has an R2 bucket and the existing digital-sales D1 database. Neither was changed or reused for customer photos. The account-specific storage billing and safe isolation configuration remain unverified. Fetching PrintKK authentication/signature guides from the executor timed out; the OpenAPI business schema was successfully retrieved.

## Approved follow-up connectivity check — December 3, 2026

- Rechecked the existing deployed merchandise Worker and all 11 bindings without reading secret values.
- A temporary, bearer-protected diagnostic called the existing signed PrintKK GET client from Cloudflare. The ping to /api/v1/general/ping timed out at 15,000 ms. Authentication was not established; a timeout does not prove invalid credentials.
- Executor requests for the official authentication/signature documentation also timed out. Public PrintKK integration documentation remains accessible through search, but is not proof that the API/account endpoint works.
- Dashboard access was attempted through the cloud browser; navigation failed with net::ERR_HTTP2_PROTOCOL_ERROR before account settings could be inspected. The resulting browser error page could not be controlled under the browser URL policy. No sign-in, credential replacement or permission change was attempted.
- Removed the temporary diagnostic immediately. Independently re-read deployed source/settings: diagnostic route absent, existing payment hold present, all original binding names preserved. No statue feature was deployed or activated, no customer photos were uploaded and no paid generation/production request was made.

Next concrete dependency: obtain a successful authenticated PrintKK read and exact product/variant/print-area data. Supplier-side API availability, account eligibility, signing rules and any IP restrictions need confirmation. If dashboard/API access remains unavailable, prepare a support inquiry for the owner to send; no message has been sent on the owner's behalf.

## Signing comparison and read-only diagnostics — December 3, 2026, US Eastern

The owner-provided screenshots show that the API entry is enabled, expires January 1, 2027, permits full image/product/design access, restricts orders to reads and has unrestricted IP access. These observations rule out expiry or an IP allowlist as an explanation for the displayed configuration; they do not prove the stored credential pair authenticates successfully.

- Recovered the official signing-guide HTML through an authenticated temporary diagnostic on Cloudflare. The published guide identifies its last update as July 30, 2026. Its required GET format is uppercase method, LF, /api/v1/... path, LF, ASCII-sorted normalized parameters; HMAC-SHA256 lowercase hexadecimal; api-key header; millisecond timestamp and explicit recvWindow in the query. The existing GET client matches these rules for its currently used scalar query parameters. File exclusion and complex transport semantics would need additional handling before generalizing this GET-only client to uploads or writes.
- Compared the deployed printkk.mjs with the repository copy: identical. Independently compared its generated signatures with Python hashlib/hmac using dummy keys and two fixed scalar-query cases, including an unencoded ampersand in a product name: both passed. The client explicitly uses a 10,000 ms recvWindow, which is within the guide's documented 60,000 ms maximum.
- In Cloudflare, the public PrintKK API landing page returned HTTP 200 and the official signing guide returned HTTP 200. An unsigned /api/v1/general/time request returned HTTP 406 with JSON message Internal Server Error and code 500. An unsigned rejection is not evidence that authentication succeeds or that signing is incorrect.
- A fresh signed /api/v1/general/ping request with the existing secrets timed out after 15,000 ms. No authentication-success or invalid-signature response was obtained. Both stored credential strings were checked for surrounding whitespace without exposing their values; neither has surrounding whitespace.
- A first version of the unsigned diagnostic used an unsupported redirect mode and produced immediate local failures. It was corrected to manual redirect mode; those immediate failures are discarded. Immediate requests following Worker uploads also reached an earlier deployment; results with the updated probe marker were verified before drawing conclusions.
- Restored the original Worker. A subsequent Cloudflare source/settings read confirmed all original modules, all 11 binding names and the merchandise payment hold remained present, and the temporary diagnostic was absent. No signing patch, credential change, permission change, production-order request, photo upload or image-generation charge was made.

Conclusion: no confirmed mismatch in the existing scalar GET signing implementation. Authenticated API connectivity remains unresolved. The evidence does not establish whether the remaining failure is an upstream service problem, credential validation behavior or a Cloudflare-origin access issue.

### Prepared PrintKK support inquiry — not sent

Subject: Cloudflare Worker signed API ping times out; signing matches published guide

We are integrating our Kintsugi Aurelius store using the PrintKK API. Our enabled API entry is unexpired and has unrestricted IP access. A Cloudflare Worker can reach www.printkk.com/api and api-docs.printkk.com/custom/signature.html with HTTP 200. An unsigned GET to /api/v1/general/time returns HTTP 406 with JSON message Internal Server Error and code 500. A signed GET to /api/v1/general/ping using the documented api-key header, millisecond timestamp, recvWindow=10000 and HMAC-SHA256 method/path/parameter format times out after 15 seconds. We have verified the signing calculation with independent dummy-key tests. Please confirm the current API base URL, signing requirements, account/API eligibility and whether Cloudflare Worker egress is supported or restricted. No key or secret is included in this inquiry.

## Creator development checkpoint — December 3, 2026

The owner approved a maximum **$5 total in image API testing charges**, with no subscription or upgrade. OpenAI account availability is confirmed by the owner. No OpenAI or Gemini API credential binding was found in any of the six existing Cloudflare Workers (only binding names/types were inspected). **No paid generation call has been made in this checkpoint.** The comparison is not complete and no production provider is selected.

Implemented in this draft:
- Session recovery in the same browser tab, asynchronous generation polling, fixed correction choices, exact-version artwork approval and early deletion. Corrections receive the original photograph and previous verified artwork. A failed correction preserves the previous artwork.
- Private review access code required before new uploads; Turnstile hostname/action verification; three sessions per client per day; precise origin allowlist and private bearer-authorized image reads. No public gallery.
- Streaming PNG decompression validates real scanline lengths and filter bytes in addition to metadata stripping, checksums and dimensions. Deletion remains available when generation is disabled.
- Durable Cloudflare Workflow entrypoint with zero automatic retries for billable generation. Hourly-or-faster retention scheduling and private R2 lifecycle must still be deployed and verified before enabling uploads. Workflow API reference: https://developers.cloudflare.com/workflows/build/workers-api/
- A local review server intentionally accepts no photographs and has no paid provider access. It is for inspecting page availability and layout, not an image-generation demonstration.

Validation: `npm test` — **37 passing tests**. These cover service logic against in-memory SQLite, object-storage doubles and simulated provider responses, plus existing merchandise/Stripe safeguards. Desktop browser inspection confirmed the creator page renders, accurately reports unavailable setup and disables uploads. Mobile device/browser verification, actual provider likeness/design tests, deployment, print-ready supplier files, merchandise previews, Stripe integration with these sessions and PrintKK fulfillment are **not completed**. Existing public website content and deployed Workers were not changed by this checkpoint.

Next: securely configure restricted OpenAI API credentials in a private provider adapter; establish an enforceable account-level test budget and verify current model/API support; compare real output/corrections against suitable alternatives without exceeding the approved total. Credentials must never be pasted into chat or committed. Provision isolated private customer-photo storage/database only after confirming billing and retention settings. Deploy and exercise the complete private creator before public availability. The proposed $4.99 fee remains unapproved for live sales pending measured costs.

Support status clarification: the earlier support-inquiry draft above was subsequently sent from **kintsugiaurelius@gmail.com** to **support@printkk.com**, and Sent Mail was verified. Do not resend it merely because the earlier historical heading says not sent.

## Real API test checkpoint — December 3, 2026

The owner saved OPENAI_API_KEY as an encrypted secret on new isolated Worker `ka-statue-openai-private`, supplied a new portrait and selected the literal name Steven. A private bearer-protected test transport and a separate D1 budget ledger (`kintsugi-statue-private-tests`, 831f22b9-ed92-42cf-916e-db5acaa7853e) were created; no customer images were committed to GitHub or stored in Cloudflare object storage. No existing Worker was modified.

Authenticated model lookup succeeded. Initial gpt-image-2.6-flare generation returned 2048 × 3072 in 27.815 seconds. A correction hit Cloudflare CPU limits and remained reserved with uncertain billing. Native CRC, base64 and bounded inflate processing fixed the observed processing failure: the deployed validator accepted the existing 9 MB PNG, and the next correction returned 2048 × 3072 in 22.834 seconds. All 39 automated tests pass. Exactly three generation attempts were made, including the uncertain attempt.

**Quality did not pass.** The first small-reference inspection falsely accepted iris-like rings that manual review rejected. The stricter high-detail inspection on the final full-resolution correction rejected smile, neutral-expression, stone-eye and pupil/iris checks, while correctly transcribing Steven. Artwork must remain rejected; do not treat the sample as commercial approval. Native image decoding now requires the documented Workers Node compatibility available for this compatibility date and limits decoded images to 64 MiB.

Known returned generation usage calculates to $0.106616 + $0.119369 = $0.225985 at published standard rates. This excludes inspection and ambiguous-attempt billing. The budget ledger retains $4.96 in conservative reservations, after reconciling the first successful generation to an $0.11 reserve. Reservations are not billed charges; ambiguous attempts were not refunded. No further paid generation is authorized by this test session's three-attempt limit. Reconcile billing before planning additional tests under the existing $5 authorization.

The temporary test transport is disabled after the run, and provider spending is reset false. The API credential remains encrypted and the adapter's workers.dev and preview access remain off. Public customer purchases remain disabled. The owner-facing test report and image are private conversation artifacts; they must not be published as brand artwork. Full customer deployment, retention, previews, mobile testing and payment/fulfillment verification remain incomplete. Provider selection and the proposed $4.99 price remain undecided.
