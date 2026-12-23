# Browser receipt issuance rollout (3 December 2026)

## Current state

- Website version 11 is private and still allows receipt history and existing PDF viewing only.
- New browser form, browser device registration, guarded issuance/PDF upload and recovery are prepared behind `EXPO_PUBLIC_ENABLE_WEB_RECEIPT_ISSUANCE=true`. The default build keeps the form hidden.
- The form validates its input and renders an in-memory PDF preflight with the selected business branding before reserving a number; this preflight is not a numbered or uploaded receipt.
- The UI requires a browser Web Lock around issue/recovery so two tabs under one account and business cannot start allocations together. A browser without this API cannot issue receipts until a safe alternative is implemented.
- `20261203110000_idempotent_web_receipt_reservation.sql` was installed only on Supabase test project `ymcmmvnfrfntmllytpyu`. Its new authenticated RPC retries the same caller-generated reservation UUID and does not modify the existing Android/Windows RPC.
- `20261202120000_immutable_receipt_pdf_link.sql` is also present on that test project but has not been installed on production. The Windows 1.1.19 upgrade has been installed by the owner, but creation/opening of a newly issued receipt on that installation has not yet been checked.
- No real receipt was created and no production tax service was contacted in this change.

## Checks completed

- `npm run check` and `npm run test:web`: 26 tests passed locally, including duplicate click, lost allocation response with the same UUID, uncertain issuance response, retrying PDF without issuing a second receipt, a dummy logo, and a long description spanning PDF pages.
- A dummy Hebrew PDF was rendered and visually inspected as a single page and with a long description across two pages. The description label does not overlap the text, the total bar remains intact on one page, and the footer appears on both pages. This is a desktop rendering check, not an iPhone Safari or native-PDF comparison.
- `npm run build:web` passed both with and without the enable flag. The enabled bundle is approximately 2.1 MB before compression; evaluate iPhone load and PDF rendering before release.
- Test project metadata confirmed `receipts.reservation_id`, required sequence and reservation columns, authenticated execute privilege and anon denial on the new RPC.
- In a transaction on the test project, a temporary dummy business, member, active subscription and browser device confirmed that two calls with the same reservation UUID return one number and advance the sequence once. The transaction was rolled back; business, receipt and reservation counts remained unchanged.
- A second rolled-back test with two temporary dummy businesses verified cross-business reservation ID rejection, revoked-device denial and non-member denial. No existing business rows were changed.

## Release gates

1. PR #74 was merged with the browser form disabled. Run Android and Windows release checks on subsequent changes. Do not enable the browser form before the matching production migrations are installed and tested.
2. Use an isolated test business with dummy receipts to exercise browser device registration, same-UUID reservation retries, one numbered issuance, PDF rendering and readback, and restart after lost RPC/storage responses. Check that a revoked browser device remains revoked and that two businesses cannot read each other's data.
3. Compare the browser PDF visually with the native approved receipt, including logo and legal wording. The browser renderer now includes these elements but its actual visual parity has not been established. Check the form and PDF in Safari on an actual iPhone and in Android Chrome, including JPEG, PNG and WebP logos where used. Address differences before issuing from the browser.

4. Confirm the installed Windows 1.1.19 upload behavior on the next legitimate transaction, or in an isolated test-business Windows installation. Only then apply the immutable PDF migration to production. Install the new idempotent browser reservation migration on production and verify grants before enabling the form.
5. Build from the merged main with `EXPO_PUBLIC_ENABLE_WEB_RECEIPT_ISSUANCE=true`, save a new private Sites version and check a dummy issuance before asking the owner to use it. Keep production and test Supabase keys separate.

If a reservation has been issued but its server response was lost, the browser checks by reservation ID. If the server cannot confirm a result, the UI keeps the operation blocked; do not clear the browser marker or allocate another number without manual investigation. The marker contains IDs and phase only, never customer data.

## Business logo compatibility check (3 December 2026)

Production metadata (read only; no logo bytes or business identifiers copied) showed that the configured logo is stored under the Windows `business-assets` layout (`business_id/branding/logo.jpg`), while the browser and Android reader had only looked in the Android `business-branding` bucket (`business_id/logo`). Without a fix, PDF preflight for the existing business would stop before allocating a receipt number. The browser and Android readers now resolve both exact layouts with business-scoped validation. Windows also reads either layout and saves cloud logo files under a per-business cache directory; its local fallback is used only for the selected business, and it does not trust the old shared cloud cache. Android's fallback caches a validated image under the selected business ID and the exact logo key, instead of showing one business's bundled logo to another. The installed Windows and Android releases do not include these source changes yet; they require separate builds and device checks.

The test project PDF-link RPC was checked with a temporary dummy Storage metadata row inside a rolled-back transaction: the scoped key linked, repeating the same key succeeded, and a different key was rejected. This does not test uploading PDF bytes or downloading a signed URL from an iPhone.
