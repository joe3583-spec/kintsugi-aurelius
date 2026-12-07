# DUMPERS digital comic delivery

Episodes 1 and 2 are free by Steven's explicit instruction on December 7, 2026. Episode 3 is priced at $1.99 when its illustrated edition is ready; it is not included in this free service.

Live service: https://ka-comics-downloads.joe3583.workers.dev
Worker: ka-comics-downloads. Bind FILES to the existing private R2 bucket kintsugi-aurelius-private. The code serves only four exact allowlisted objects: two EPUBs and their covers. Other books remain behind the existing purchaser-only digital store. No upload, listing, deletion or arbitrary object access is exposed.

The temporary checksum-locked upload worker was removed after both masters and covers were verified. Public EPUB downloads were tested through the live Comics page and SHA-256 hashes matched the source files.

Episode 1: ce120ad7261e65e2d910472ae0dcbbddf046349e11c0e923c87e3ee89557a2c1
Episode 2: 195b051b0b65850ee1cd0a5c33edc89fefd546406f54dcec3ad684219c635c2b

Website entry: /comics.html. Existing private digital checkout settings and tax gates are unchanged. Do not add Episode 3 to the free allowlist.

## Website reader

/comic-reader.html?episode=1 and ?episode=2 provide page-by-page reading, zoom, keyboard/swipe navigation and a local reading bookmark. The catalog offers Read Episode buttons first, with EPUB downloads retained.

The worker serves read-only manifests and JPEG pages at /read/1/ and /read/2/. pages.mjs contains exact compressed-image offsets in the verified immutable EPUB masters. Only requested page bytes are read from R2 and inflated with node:zlib. CORS permits the publishing website. Paid episodes and arbitrary R2 objects are not exposed. Rebuild the index before replacing either master. Copyright pages and the KA stamp are rendered by the reader.

Validation: COMIC_TEST_SOURCE_ROOT=/path/to/source/epubs node --test commerce/comics/reader.test.mjs. This checks every rendered image against its source SHA-256, manifest lengths (38/31), and rejection of non-allowlisted/private paths.
