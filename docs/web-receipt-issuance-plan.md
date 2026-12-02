# Browser receipt issuance: rollout gates

The private mobile site can display and open existing receipts. Its receipt-creation control must remain disabled until all of the following work is verified together. Do not use a live numbered receipt as a test fixture.

1. Register a browser device for the signed-in user and selected business with a cryptographically random key. Keep keys scoped to the account and business, and preserve the revoked-device tombstone. The `20261201120000_web_device_registration.sql` migration prepares the database for the `web` platform; deploying source alone does not change production.

   The browser registration helper lives in `apps/android/src/web/browserDevice.ts`. It is deliberately not called from the site yet. It saves a scoped key before registration and reuses that key even if the server rejects it as revoked; a failed registration must not silently switch to a new identity.
2. Share the existing receipt validation and numbered reservation/issuance RPC workflow with the native clients. Verify that only an active device belonging to the same business can reserve and issue and that retries cannot issue twice.
3. Render the same receipt content as a Hebrew PDF in the browser, upload the actual PDF to the receipt's business-scoped storage path, and link the storage key through the guarded RPC. Confirm retrieval on iPhone Safari and Android Chrome. If PDF creation/upload/link fails, show an explicit recoverable state and never claim that issuance completed.

   A separate browser renderer in `apps/android/src/web/receiptPdf.ts` now produces real PDF bytes using a bundled Hebrew Rubik font. A dummy receipt passed a byte-level test and a local visual PDF inspection; this renderer is not yet called by the published site. Its layout must be compared against the approved native receipt and tested in Safari before activating issuance. The PDF must be uploaded, linked and reopened with a test business before a browser receipt can be considered complete.
4. Run an end-to-end test with a test business and dummy customer data, including duplicate-tap, failed-upload/retry, device revocation, business switch and reopening the PDF. Verify receipts retain their existing numbers on Windows and Android. Use no real business receipts or tax submissions.
5. Enable the website issuance UI only after the same build and backend migration pass these checks. A source change, successful CI run and real-device test are separate outcomes.

The Windows and Android device-list types include `web` so those clients can display a registered browser once rollout is complete. This preparation does not add a receipt-creation control to the site.

The staged `apps/android/src/web/receiptPdfPersistence.ts` verifies an already issued receipt's PDF bytes, business-scoped path, Storage upload, guarded link and readback. A retry re-reads the saved key first after a lost response. It is not called from the published site; test-business end-to-end verification is still required.

`apps/android/src/web/receiptPdfStorageAdapter.ts` now maps the staged persistence operations to the authenticated Supabase Storage/RPC calls and active business-scoped receipt readback. Neither the adapter nor the persistence helper is wired into the published site's issuance UI. Its first use requires a test-business end-to-end run and iPhone Safari verification.

Before enabling browser issuance, apply and verify `20261202120000_immutable_receipt_pdf_link.sql` in a test environment. It binds a document key to the receipt number, permits a repeat link to the identical key, rejects replacement with a different key and removes authenticated Storage UPDATE for receipt PDFs. Android and Windows document workflows first reload the receipt's current PDF key so a retry does not replace a linked document. New Windows uploads use a unique key and `upsert:false` instead of replacing the same Storage object. Production deployment requires checks with installed Windows/Android clients, including recovering a receipt without a PDF; merging source alone does not apply SQL.
