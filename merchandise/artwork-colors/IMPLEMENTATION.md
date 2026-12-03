# Universal artwork background customization — implementation checkpoint

Status: **shared processing code implemented and fixture-tested; NOT a completed customer or production integration.**

## Implemented

`core.mjs` is shared by the browser connector and print exporter. A customer color replaces only pixels inside a reviewed background mask. Gold fractures, lettering, the official crest/statue, and personalized portrait/name must be listed and covered by a separate protected mask. Overlap fails. Black is a byte-identical identity operation. Original source bytes never change; repeated selections always start from the original. No whole-image filter, AI redraw, product-photo tint or garment-color substitution is used.

`browser.mjs` redraws a native-resolution canvas synchronously on selection when approved flat artwork/masks and a verified product color capability are supplied. No production catalog has those assets configured yet. It is not wired to falsely recolor concept photos.

`production.mjs` exports the same rendered pixels as an sRGB PNG with product DPI. It rejects unverified dimensions, stretching/upscaling, missing bleed/safe-area verification and transparent substrate dependence. The final file has a SHA-256 hash, color, source/mask versions, product/variant/template identity and personalized ownership metadata. The fulfillment helper refuses a supplier upload unless its hash matches the exact customer-approved supplier preview. It cannot fall back to an unchanged black master. It returns productionEnabled:false; no order submission was added.

`streaming-production.mjs` adds a row-based PNG exporter for large print files, with incremental hashes and bounded row buffers. Its trusted row source must be backed by prepared source/mask assets; that storage and Worker integration is not yet provisioned.

The renderer has no category whitelist. The compatibility registry explicitly includes hardcover journals, spiral notebooks, desk mats, mugs, T-shirts, hoodies, sweatshirts, personalized and future merchandise. Every new product needs a verified printing capability; unsupported cases are reported rather than silently omitted. All supported color variants share the same original personalized artwork ID; no generation call or repeated personalization fee is introduced by recoloring.

The public catalog's old garment/handle color preferences are retired. All 18 existing product cards are labeled Artwork background color with the unchanged Black & Gold master shown. Non-black choices are disabled rather than presented as functioning artwork recoloring. The public copy explicitly includes hardcover journals, but no unverified journal price/SKU is invented. Existing prices, artwork images, Stripe, fulfillment and books remain unchanged.

## Validation

50 automated tests pass: 36 color/production tests plus 14 existing integration tests. Across Kintsugi/Crest/Statue/Personalized and all seven categories, tests compare protected pixels byte for byte and decode exported PNG pixels to verify preview/export equality. Other checks cover default black identity, non-mutated originals, masks touching protected art, missing portrait/name protection, product photos masquerading as production files, unsupported colors/capabilities, stale previews/templates, changed supplier image hashes and personalized ownership.

Most tests use synthetic 2×2 engineering fixtures with synthetic verified templates. A streamed 5310 × 2355 pixel desk-mat fixture also passed without upscaling or retaining the full raster. Browser testing exercised immediate canvas updates in all 28 collection/category combinations and checked rendered protected-pixel values. These tests do NOT certify actual product artwork, Cloudflare runtime CPU limits, supplier previews, mobile devices or fulfillment. No paid service or image generation was used.

## Verified limitations and blockers

The available product previews are flattened concept photographs. They are not layered flat print artwork and must not be cropped/upscaled into production files. Earlier supplier review also reports no certified production-ready files. A flat fracture pattern has since been recovered, but its existence does not certify product-specific resolution, bleed or editable/protected layers. Approved background and protected-element masks are not yet available for the collections or personalized statues. Exact flat layered sources must be prepared and reviewed without redrawing the established art.

Public supplier documentation:

- Notebook MGXHAJ: sublimation, identical image on front/back covers. https://www.printkk.com/product/info/spiral-notebook
- Mat WJM80: single-sided sublimation, 35.4×15.7 inches. https://www.printkk.com/product/info/extra-large-keyboard-pad
- Mug WJMAB: printed body, unprinted handle area. Artwork color does not change handle/interior color. https://www.printkk.com/product/info/side-accent-mug
- Shirt CJVMJK: partial front DTF, not all-over garment printing. https://www.printkk.com/product/info/unisex-classic-cotton-t-shirt-made-in-usa
- Hoodie NHQCGP: front/back DTF; not full sleeve/garment background. https://www.printkk.com/product/info/unisex-fleece-hoodie-with-drawstring-made-in-usa
- Sweatshirt 6883H8: front DTF; stock remains unverified. https://www.printkk.com/product/info/unisex-crewneck-sweatshirt-made-in-usa
- Hardcover journals: exact PrintKK product/template and price not verified. Earlier Printify template evidence cannot be represented as PrintKK approval.

The signed-in PrintKK notebook page was inspected. It confirms the product/printing method. Start Design opened a new tab with an empty URL; attempting to acquire the editor was rejected by the browser URL security policy because its protocol was not allowed. No workaround or credential change was attempted. Exact supplier canvas dimensions, bleed, safe areas and mockup/variant binding remain unverified. User intervention is needed to open the actual editor, or the API connectivity problem must be resolved.

## Before activation

Prepare and review flat sources plus nonoverlapping background/protected masks. Verify product-specific print templates and compatible colors in the supplier editor/API; resolve all-over clothing limitations and hardcover sourcing without changing prices without approval. Store source/production assets privately where personalized. Integrate persistence and server-side authority into the actual cart/checkout/order path. Render and approve supplier product previews from the exact recolored uploads. Test real artwork at print resolution, all seven categories, personal portraits/engraving, every supported color, mobile/desktop, Stripe test checkout and held fulfillment routing. Keep live orders disabled until this passes.
