import contextlib
import csv
import io
import json
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from scripts.migration.apply import (
    apply_sqlite,
    assert_d1_records,
    migration_run_update_sql,
    parse_args,
)
from scripts.migration.import_mysql_dump import load_mysql_dump
from scripts.migration.normalize import MigrationError, normalize_rows
from scripts.migration.report import write_outputs

FIXTURE = ROOT / "tests" / "fixtures" / "mysql_dump_min.sql"
LEDGER_ID = "00000000-0000-4000-8000-000000000001"
EXPENSE_OTHER_ID = "00000000-0000-4000-8000-000000000002"
INCOME_OTHER_ID = "00000000-0000-4000-8000-000000000003"


class MySQLDumpMigrationTests(unittest.TestCase):
    def setUp(self):
        self.source = load_mysql_dump(FIXTURE)
        self.normalized = normalize_rows(self.source, reference_date="2026-01-31")

    def test_parser_preserves_text_ids_decimals_and_escaped_notes(self):
        bills = self.source["dq_bill"]
        self.assertEqual(len(bills), 10)
        first = bills[0]
        self.assertEqual(first["id"], "2099127318923644929")
        self.assertEqual(first["amount"], "12.34")
        self.assertEqual(first["detail"], "午饭, 王's \\ 面")

    def test_normalization_keeps_valid_bills_and_reports_exclusions(self):
        self.assertEqual(self.normalized["counts"]["source_bills"], 10)
        self.assertEqual(self.normalized["counts"]["valid_bills"], 9)
        self.assertEqual(self.normalized["counts"]["expense_bills"], 8)
        self.assertEqual(self.normalized["counts"]["income_bills"], 1)
        self.assertEqual(self.normalized["counts"]["recycled_bills"], 1)
        self.assertEqual(self.normalized["counts"]["duplicate_excess"], 1)
        self.assertEqual(self.normalized["counts"]["future_bills"], 1)
        self.assertEqual(self.normalized["counts"]["placeholder_notes"], 3)
        self.assertEqual(self.normalized["amounts"]["expense_cents"], 6618)
        self.assertEqual(self.normalized["amounts"]["income_cents"], 10000)

    def test_duplicate_categories_merge_and_bills_are_remapped(self):
        mapping = self.normalized["mappings"]["categories"]
        self.assertEqual(mapping["1"], mapping["2"])
        categories = {row["legacy_id"]: row for row in self.normalized["categories"] if row["legacy_id"]}
        merged = categories["1"]
        self.assertEqual(merged["name"], "交通")
        self.assertTrue(merged["is_active"])
        self.assertEqual(merged["sort_order"], 0)
        first_bill = self.normalized["bills"][0]
        self.assertEqual(first_bill["category_id"], mapping["1"])
        self.assertEqual(first_bill["amount_cents"], 1234)
        self.assertEqual(first_bill["created_at"], "2026-01-05T02:00:00.000Z")

    def test_invalid_category_references_fall_back_to_same_direction_other(self):
        by_legacy = {bill["legacy_id"]: bill for bill in self.normalized["bills"]}
        for legacy_id in ("303", "304", "305"):
            self.assertEqual(by_legacy[legacy_id]["category_id"], EXPENSE_OTHER_ID)
        issue_types = {issue["issue_type"] for issue in self.normalized["issues"]}
        self.assertIn("category_scope", issue_types)
        self.assertIn("category_kind_mismatch", issue_types)
        self.assertIn("category_missing", issue_types)

    def test_placeholders_are_cleaned_but_other_notes_are_preserved(self):
        by_legacy = {bill["legacy_id"]: bill for bill in self.normalized["bills"]}
        self.assertIsNone(by_legacy["301"]["note"])
        self.assertIsNone(by_legacy["302"]["note"])
        self.assertIsNone(by_legacy["310"]["note"])
        self.assertEqual(by_legacy["2099127318923644929"]["note"], "午饭, 王's \\ 面")

    def test_empty_note_is_not_counted_as_placeholder(self):
        source = {table: [dict(row) for row in rows] for table, rows in self.source.items()}
        source["dq_bill"][0]["detail"] = ""
        normalized = normalize_rows(source, reference_date="2026-01-31")
        self.assertEqual(normalized["counts"]["placeholder_notes"], 3)

    def test_recycled_bills_do_not_inflate_duplicate_excess(self):
        source = {table: [dict(row) for row in rows] for table, rows in self.source.items()}
        recycled = source["dq_bill"][2]
        for field in ("cid", "type", "amount_type", "amount", "date", "detail", "pay_channel", "creator"):
            recycled[field] = source["dq_bill"][0][field]
        normalized = normalize_rows(source, reference_date="2026-01-31")
        self.assertEqual(normalized["counts"]["duplicate_excess"], 1)

    def test_unknown_creator_and_invalid_amount_or_date_fail_before_apply(self):
        for field, value in (("creator", "999"), ("amount", "not-a-number"), ("date", "2026-02-30")):
            with self.subTest(field=field):
                source = {table: [dict(row) for row in rows] for table, rows in self.source.items()}
                source["dq_bill"][0][field] = value
                with self.assertRaises(MigrationError):
                    normalize_rows(source, reference_date="2026-01-31")

    def test_outputs_include_report_csv_normalized_sql_and_batches(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            report = write_outputs(FIXTURE, self.normalized, output, reference_date="2026-01-31")
            self.assertTrue((output / "report.json").is_file())
            self.assertTrue((output / "issues.csv").is_file())
            self.assertTrue((output / "normalized.json").is_file())
            self.assertTrue((output / "import.sql").is_file())
            self.assertEqual(len(list((output / "batches").glob("*.sql"))), 1)
            self.assertEqual(report["source_sha256"], __import__("hashlib").sha256(FIXTURE.read_bytes()).hexdigest())
            with (output / "issues.csv").open(newline="", encoding="utf-8") as handle:
                rows = list(csv.DictReader(handle))
            self.assertEqual(rows[0].keys(), {"issue_type", "table", "legacy_id", "field", "value", "action"})
            normalized_text = (output / "normalized.json").read_text(encoding="utf-8")
            for secret in ("secret-a", "salt-a", "a@example.test", "13800000000"):
                self.assertNotIn(secret, normalized_text)
            sql_text = (output / "import.sql").read_text(encoding="utf-8")
            self.assertIn("2099127318923644929", sql_text)
            self.assertIn("王''s", sql_text)
            self.assertIn("BEGIN TRANSACTION", sql_text)
            base_text = (output / "base.sql").read_text(encoding="utf-8")
            batch_text = (output / "batches" / "bills-0001.sql").read_text(encoding="utf-8")
            self.assertNotIn("BEGIN TRANSACTION", base_text)
            self.assertNotIn("COMMIT", base_text)
            self.assertNotIn("PRAGMA", base_text)
            self.assertNotIn("BEGIN TRANSACTION", batch_text)
            self.assertNotIn("COMMIT", batch_text)
            self.assertNotIn("PRAGMA", batch_text)

    def test_sqlite_apply_rejects_existing_manual_bills(self):
        with tempfile.TemporaryDirectory() as directory:
            database_path = Path(directory) / "migration.sqlite3"
            apply_sqlite(self.normalized, database_path)
            with sqlite3.connect(database_path) as connection:
                connection.execute("UPDATE bills SET source = 'manual' WHERE legacy_id = '2099127318923644929'")
            with self.assertRaises(MigrationError):
                apply_sqlite(self.normalized, database_path)

    def test_sqlite_apply_rejects_same_id_with_different_legacy_mapping(self):
        with tempfile.TemporaryDirectory() as directory:
            database_path = Path(directory) / "migration.sqlite3"
            apply_sqlite(self.normalized, database_path)
            with sqlite3.connect(database_path) as connection:
                connection.execute("UPDATE users SET legacy_id = 'changed' WHERE legacy_id = '520'")
            with self.assertRaises(MigrationError):
                apply_sqlite(self.normalized, database_path)

    def test_schema_failure_is_reported_without_masking_original_error(self):
        with tempfile.TemporaryDirectory() as directory:
            database_path = Path(directory) / "migration.sqlite3"
            with patch("scripts.migration.apply.apply_schema", side_effect=sqlite3.OperationalError("schema boom")):
                with self.assertRaisesRegex(MigrationError, "schema boom"):
                    apply_sqlite(self.normalized, database_path)

    def test_sqlite_failure_status_preserves_original_error(self):
        with tempfile.TemporaryDirectory() as directory:
            database_path = Path(directory) / "migration.sqlite3"
            with patch("scripts.migration.apply.assert_existing_bills", side_effect=MigrationError("primary failure")):
                with patch("scripts.migration.apply.set_run_status", side_effect=sqlite3.OperationalError("status failure")):
                    with contextlib.redirect_stderr(io.StringIO()):
                        with self.assertRaisesRegex(MigrationError, "primary failure"):
                            apply_sqlite(self.normalized, database_path)

    def test_d1_preflight_rejects_conflicting_existing_records(self):
        expected = self.normalized["users"]
        conflicting = dict(expected[0])
        conflicting["nickname"] = "changed"
        with patch("scripts.migration.apply.query_d1", return_value=[conflicting]):
            with self.assertRaises(MigrationError):
                assert_d1_records("tuanzi-ledger", "users", expected)

    def test_d1_verification_requires_expected_records(self):
        with patch("scripts.migration.apply.query_d1", return_value=[]):
            with self.assertRaises(MigrationError):
                assert_d1_records("tuanzi-ledger", "users", self.normalized["users"], require_complete=True)

    def test_d1_status_sql_escapes_report_and_preserves_question_marks(self):
        sql = migration_run_update_sql("run-id", "failed", {"error": "what? 'why'"})
        self.assertIn("what? ''why''", sql)
        self.assertTrue(sql.endswith("WHERE id = 'run-id'"))

    def test_cli_requires_production_confirmation_for_d1(self):
        base = ["--input", str(FIXTURE), "--output-dir", "migration/out", "--apply-d1", "tuanzi-ledger"]
        with self.assertRaises(MigrationError):
            parse_args(base)
        args = parse_args(base + ["--confirm", "PRODUCTION"])
        self.assertEqual(args.apply_d1, "tuanzi-ledger")
        with self.assertRaises(MigrationError):
            parse_args(base + ["--apply-sqlite", "migration/out/test.sqlite3", "--confirm", "PRODUCTION"])

    def test_sqlite_apply_is_idempotent_and_rejects_conflicting_legacy_id(self):
        with tempfile.TemporaryDirectory() as directory:
            database_path = Path(directory) / "migration.sqlite3"
            first = apply_sqlite(self.normalized, database_path)
            second = apply_sqlite(self.normalized, database_path)
            self.assertEqual(first["bill_count"], 9)
            self.assertEqual(second["bill_count"], 9)
            with sqlite3.connect(database_path) as connection:
                self.assertEqual(connection.execute("PRAGMA foreign_key_check").fetchall(), [])
                self.assertEqual(connection.execute("SELECT COUNT(*) FROM bills").fetchone()[0], 9)
                connection.execute("UPDATE bills SET amount_cents = amount_cents + 1 WHERE legacy_id = '2099127318923644929'")
            conflicting = {key: value for key, value in self.normalized.items()}
            conflicting["bills"] = [dict(row) for row in self.normalized["bills"]]
            conflicting["bills"][0]["amount_cents"] += 1
            with self.assertRaises(MigrationError):
                apply_sqlite(conflicting, database_path)


if __name__ == "__main__":
    unittest.main()
