from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "supabase/migrations/20260823211133_security_phase10_receipt_write_boundary.sql"
IMMUTABLE_PDF = ROOT / "supabase/migrations/20261202120000_immutable_receipt_pdf_link.sql"
ANDROID_REPOSITORY = ROOT / "apps/android/src/data/supabase/ReceiptRepository.ts"
WINDOWS_CLOUD = ROOT / "apps/windows/apps/desktop/electron/main/SupabaseCloudService.ts"

def read(path: Path) -> str:
    if not path.exists():
        raise SystemExit(f"Missing required file: {path.relative_to(ROOT)}")
    return path.read_text(encoding="utf-8")

def require(text: str, needle: str, label: str) -> None:
    if needle not in text:
        raise SystemExit(f"Security Phase 10 check failed: {label}")

migration = read(MIGRATION)
immutable_pdf = read(IMMUTABLE_PDF)
android = read(ANDROID_REPOSITORY)
windows = read(WINDOWS_CLOUD)

for table in ("receipts", "receipt_sequences", "receipt_number_reservations"):
    require(migration, f"revoke insert, update, delete on table public.{table} from anon, authenticated;", f"direct writes revoked for {table}")

for policy in (
    "receipts_insert_member",
    "receipts_update_member",
    "receipt_sequences_insert_member",
    "receipt_sequences_update_member",
    "receipt_number_reservations_insert_member",
    "receipt_number_reservations_update_member",
):
    require(migration, f"drop policy if exists {policy}", f"legacy policy removed: {policy}")

require(migration, "create or replace function public.link_receipt_pdf_storage_key", "authorized PDF-link RPC migration")
require(migration, "from storage.objects o", "PDF object existence check")
require(migration, "revoke all on function public.link_receipt_pdf_storage_key", "PDF RPC anonymous access revoked")
# Source policy: only reviewed migrations are schema-change SQL. These two
# explicit exceptions are a disposable test fixture and a read-only audit.
allowed_nonmigration_sql = {
    "scripts/test-immutable-receipt-pdf.sql",
    "supabase/SECURITY_PHASE7_STAGING_AUDIT.sql",
}
tracked = subprocess.check_output(
    ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"], cwd=ROOT
).decode("utf-8").split(chr(0))
for relative in sorted(set(tracked)):
    if not relative.lower().endswith(".sql") or not (ROOT / relative).exists():
        continue
    if relative in allowed_nonmigration_sql or re.fullmatch(r"supabase/migrations/[0-9]{14}_[^/]+[.]sql", relative):
        continue
    raise SystemExit(f"Unapproved executable SQL outside canonical migrations: {relative}")

archive_root = ROOT / "docs/archive/legacy-sql"
for archive in archive_root.rglob("*.sql.md"):
    archived = read(archive)
    require(archived, "ARCHIVED SQL — DO NOT EXECUTE", "archive warning")
    body = archived.split("\n```text\n", 1)
    if len(body) != 2 or not body[1].endswith("\n```\n") or any(
        not (line == "--" or line.startswith("-- ")) for line in body[1][:-5].splitlines()
    ):
        raise SystemExit(f"Archived SQL is not fully commented: {archive.relative_to(ROOT)}")

require(immutable_pdf, "RECEIPT_PDF_ALREADY_LINKED", "canonical immutable PDF link")
require(immutable_pdf, "drop policy if exists mk_receipt_documents_update", "canonical PDF overwrite policy removed")
require(android, 'supabase.rpc("link_receipt_pdf_storage_key"', "Android uses authorized PDF-link RPC")
require(windows, 'this.client.rpc("link_receipt_pdf_storage_key"', "Windows uses authorized PDF-link RPC")

if '.from("receipts")\n    .update' in android:
    raise SystemExit("Security Phase 10 check failed: Android still updates receipts directly")
if '.from("receipts").update' in windows:
    raise SystemExit("Security Phase 10 check failed: Windows still updates receipts directly")

print("✓ Security Phase 10: financial receipt writes are RPC-only and PDF links are constrained")
