# Tax Authority API 2027 — staged release checklist

Status: **DRAFT / HOLD**. No live transmission, broker deployment, merge, release, or installer changes.

## Stage 1 — baseline and isolated contract
- [x] Preserve current main files and Android manifest versions while carrying forward the preparation branch.
- [x] Update September status endpoint metadata; retain unconditional production HOLD in API/orchestration.
- [x] Validate calendar periods, N9 wire encoding, distinct file pair, signed storage URLs, byte limits, final HTTP success and per-item status errors.
- [x] Record both status lookup modes; no automatic fallback.
- [x] Add mock tests and retain CI and local static safety gates.
- [x] Stage 1 commit 9c922825: all 26 recorded GitHub checks passed, including both 2027 gates. Repeat after each new change. Full manual release verification remains pending.

## Stage 2 — registration and official test access
- [x] Document the separate software edition and API registration paths, official forms and security requirements in [registration/security runbook](tax-authority-2027-registration-and-security.md).
- [x] Close the Edge entry point unconditionally until registration, scope verification and security review. Review-only prototype is not imported.
- [ ] Verify current software registration/certificate, actual software versions and business obligations with the Tax Authority.
- [ ] Obtain written confirmation of status lookup identifier, allowed storage domains, current sandbox file types/size, production URLs, current OAuth endpoints, scopes, subscription and callback.
- [ ] Obtain legitimate sandbox application credentials through the official developer portal; never commit them or put them into chat.
- [ ] Review and harden server broker ownership/tenant isolation, authenticated state/PKCE where supported, callback allowlist, rate limits, token rotation and error/log sanitization; no deployment before review.
- [ ] Evidence of two-factor authentication, encrypted credentials, encrypted protected auth audit logs retained 12 months, incident documentation/notification procedures and applicable penetration-test requirements. Do not sign security declarations before verification.

## Stage 3 — official sandbox
- [ ] Validate synthetic open-format fixtures against official current simulator(s), including current receipt-only scenario and full required record counts and control totals.
- [ ] Test two-file upload with artificial test data as permitted. If sandbox remains PDF-only, test PDF fixtures and obtain an official pathway for TXT validation before actual INI/BKM transmission.
- [ ] Verify both file identifiers, status response errors, partial/rejected uploads, interruption and retries, required pair approval, persisted status and correct environment.
- [ ] Confirm transactional pair persistence and restart/retry/idempotency handling; no automatic retry for ambiguous delivery.

## Stage 4 — application integration
- [ ] Connect Windows via narrow Electron IPC, explicit disabled-by-default flag, owner/session boundary and business-safe statuses.
- [ ] Implement and test Android upload and status flow, with equivalent protection and secure token handling.
- [ ] Verify the existing receipt creation/PDF, reports, open-format export, backup/restore and upgrade data integrity; Windows and Android clean/upgrade installations.
- [ ] UI must distinguish Pending, Uploaded, Approved (both files), Rejected, Error; neither upload completion nor one approved row means overall approval.

## Stage 5 — release gate
- [ ] Official authorization, end-to-end confirmation, final source comparison, software registration and security review.
- [ ] Full CI, builds and manual checks. Explicit release approval; do not merge or deploy simply because the calendar reaches 2027-01-01.
- [ ] Do not send real business data without verified production permission and a reviewed user-authorized workflow.

Official source links and outstanding contractual ambiguity are in [preparation notes](TAX_AUTHORITY_API_2027_PREPARATION.md).
