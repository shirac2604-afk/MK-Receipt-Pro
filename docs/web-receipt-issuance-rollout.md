# Browser receipt issuance rollout (3 December 2026)

## Current state

- Website version 11 is private and still allows receipt history and existing PDF viewing only.
- New browser form, browser device registration, guarded issuance/PDF upload and recovery are prepared behind `EXPO_PUBLIC_ENABLE_WEB_RECEIPT_ISSUANCE=true`. The default build keeps the form hidden.
- `20261203110000_idempotent_web_receipt_reservation.sql` was installed only on Supabase test project `ymcmmvnfrfntmllytpyu`. Its new authenticated RPC retries the same caller-generated reservation UUID and does not modify the existing Android/Windows RPC.
- `20261202120000_immutable_receipt_pdf_link.sql` is also present on that test project but has not been installed on production. The Windows 1.1.19 upgrade has been installed by the owner, but creation/opening of a newly issued receipt on that installation has not yet been checked.
- No real receipt was created and no production tax service was contacted in this change.

## Checks completed

- `npm run check` and `npm run test:web`: 24 tests passed locally, including duplicate click, lost allocation response with the same UUID, uncertain issuance response and retrying PDF without issuing a second receipt.
- `npm run build:web` passed both with and without the enable flag. The enabled bundle is approximately 2.1 MB before compression; evaluate iPhone load and PDF rendering before release.
- Test project metadata confirmed `receipts.reservation_id`, required sequence and reservation columns, authenticated execute privilege and anon denial on the new RPC.

## Release gates

1. Review this PR and merge the exact tested source. Run the existing Android release checks. Do not enable the browser form with an unmerged migration.
2. Use an isolated test business with dummy receipts to exercise browser device registration, same-UUID reservation retries, one numbered issuance, PDF rendering and readback, and restart after lost RPC/storage responses. Check that a revoked browser device remains revoked and that two businesses cannot read each other's data.
3. Compare the browser PDF visually with the native approved receipt, including logo and legal wording; the current browser renderer does not yet reproduce the native logo/footer. Check the form and PDF in Safari on an actual iPhone and in Android Chrome. Address these differences before issuing from the browser.
4. Confirm the installed Windows 1.1.19 upload behavior on the next legitimate transaction, or in an isolated test-business Windows installation. Only then apply the immutable PDF migration to production. Install the new idempotent browser reservation migration on production and verify grants before enabling the form.
5. Build from the merged main with `EXPO_PUBLIC_ENABLE_WEB_RECEIPT_ISSUANCE=true`, save a new private Sites version and check a dummy issuance before asking the owner to use it. Keep production and test Supabase keys separate.

If a reservation has been issued but its server response was lost, the browser checks by reservation ID. If the server cannot confirm a result, the UI keeps the operation blocked; do not clear the browser marker or allocate another number without manual investigation. The marker contains IDs and phase only, never customer data.
