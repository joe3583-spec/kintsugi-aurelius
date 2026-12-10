# Private manuscript review

This branch adds manuscript submissions to the existing Creator Network Worker. The build uses the existing CREATOR_DB, owner and creator Access identities. It has no publication, email or payment actions. Reports are delivered to creator accounts after an owner decision and a second release action.

The owner uses /admin/manuscripts. Creators enter from the account page at /creator-invite. The new button and all author actions use the exact protected path, including when the route has no wildcard. The script validates the existing session and membership for each request.

## Testing and packaging

Use Node 24. From commerce/creator-network/owner run npm ci, then enter staging and run npm ci and npm test. Run node large.mjs for a 220-page synthetic manuscript. The local application uses temporary test identities and an isolated D1 simulator. No production credentials are needed. The demo in npm start only listens on loopback. Keep the staging folder out of the Worker entry point.

Run node release.mjs from staging to generate dist/review.txt. This is the ES module build for Cloudflare’s Worker editor. The original portal source and the 003 migration are in this branch. The script expects the server-side processing allowance of Workers Paid. Confirm account billing before enabling. Apply the additive migration only in the creator database and preserve bindings, Access policies and routes. To roll back, restore the prior Worker version and keep manuscript data private in place.

## Limits

One 12 MiB searchable PDF up to 1,200 pages and 3.5 million extracted characters. Scans require OCR before submission. The author confirms completeness. Text extraction cannot detect every missing page or malformed character. Scores use English-language indicators. Check originality, dialogue, plot and rights manually. The owner must confirm reading the manuscript, record a decision, and authorize release. Timing uses Eastern calendar days. File hash, text hash and approximate five-word matching are scoped to one creator and can miss major rewrites. The capacity guard pauses new submissions around 3 GB of estimated manuscript storage. Cloudflare measures usage at account level.
