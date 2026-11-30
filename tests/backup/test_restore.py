import json
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from scripts.backup.export_sqlite import export_sqlite
from scripts.backup.restore_json import BackupError, restore_backup

LEDGER_ID = "00000000-0000-4000-8000-000000000001"
USER_ID = "00000000-0000-4000-8000-000000000010"
TIMESTAMP = "2026-11-26T00:00:00.000Z"


def backup_payload() -> dict:
    return {
        "schemaVersion": 1,
        "exportedAt": "2026-11-30T00:00:00.000Z",
        "ledger": {"id": LEDGER_ID, "name": "团子记账", "created_at": TIMESTAMP},
        "members": [{
            "user_id": USER_ID,
            "legacy_id": "10001",
            "nickname": "测试用户 A",
            "disabled": 0,
            "user_created_at": TIMESTAMP,
            "user_updated_at": TIMESTAMP,
            "role": "member",
            "member_created_at": TIMESTAMP,
        }],
        "categories": [
            {
                "id": "00000000-0000-4000-8000-000000000002",
                "legacy_id": None,
                "ledger_id": LEDGER_ID,
                "kind": "expense",
                "name": "其他",
                "name_key": "其他",
                "color_key": "slate",
                "icon_key": "more",
                "sort_order": 9999,
                "is_active": 1,
                "is_system": 1,
                "created_at": TIMESTAMP,
                "updated_at": TIMESTAMP,
            },
            {
                "id": "00000000-0000-4000-8000-000000000003",
                "legacy_id": None,
                "ledger_id": LEDGER_ID,
                "kind": "income",
                "name": "其他",
                "name_key": "其他",
                "color_key": "slate",
                "icon_key": "more",
                "sort_order": 9999,
                "is_active": 1,
                "is_system": 1,
                "created_at": TIMESTAMP,
                "updated_at": TIMESTAMP,
            },
        ],
        "bills": [{
            "id": "00000000-0000-4000-8000-000000000101",
            "legacy_id": "90001",
            "ledger_id": LEDGER_ID,
            "creator_id": USER_ID,
            "kind": "expense",
            "category_id": "00000000-0000-4000-8000-000000000002",
            "amount_cents": 1234,
            "occurred_on": "2026-11-20",
            "note": "午餐",
            "pay_channel": "微信",
            "source": "manual",
            "created_at": TIMESTAMP,
            "updated_at": TIMESTAMP,
        }],
        "identities": [{
            "provider": "cloudflare-access",
            "subject": "one@example.test",
            "user_id": USER_ID,
        }],
    }


class BackupRestoreTests(unittest.TestCase):
    def write_payload(self, directory: Path, payload: dict | str) -> Path:
        path = directory / "backup.json"
        text = payload if isinstance(payload, str) else json.dumps(payload, ensure_ascii=False)
        path.write_text(text, encoding="utf-8")
        return path

    def test_restore_to_sqlite_and_refuse_overwrite(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = self.write_payload(root, backup_payload())
            output = root / "restored.sqlite3"
            result = restore_backup(source, output_sqlite=output)
            self.assertEqual(result["bill_count"], 1)
            with sqlite3.connect(output) as connection:
                self.assertEqual(connection.execute("PRAGMA foreign_key_check").fetchall(), [])
                self.assertEqual(connection.execute("SELECT COUNT(*) FROM bills").fetchone()[0], 1)
                self.assertEqual(
                    connection.execute("SELECT creator_id FROM bills").fetchone()[0],
                    USER_ID,
                )
            with self.assertRaises(BackupError):
                restore_backup(source, output_sqlite=output)

    def test_restore_to_sql_and_import_into_new_database(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = self.write_payload(root, backup_payload())
            sql_path = root / "restored.sql"
            restore_backup(source, output_sql=sql_path)
            database_path = root / "from-sql.sqlite3"
            with sqlite3.connect(database_path) as connection:
                connection.executescript(sql_path.read_text(encoding="utf-8"))
                self.assertEqual(connection.execute("PRAGMA foreign_key_check").fetchall(), [])
                self.assertEqual(connection.execute("SELECT COUNT(*) FROM bills").fetchone()[0], 1)

    def test_invalid_json_structure_or_version_fails_fast(self):
        cases = [
            "{not json",
            json.dumps({"schemaVersion": 1}),
            json.dumps({**backup_payload(), "schemaVersion": 2}),
        ]
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for index, payload in enumerate(cases):
                with self.subTest(index=index):
                    source = self.write_payload(root, payload)
                    with self.assertRaises(BackupError):
                        restore_backup(source, output_sqlite=root / f"failed-{index}.sqlite3")

    def test_requires_exactly_one_output(self):
        with tempfile.TemporaryDirectory() as directory:
            source = self.write_payload(Path(directory), backup_payload())
            with self.assertRaises(BackupError):
                restore_backup(source)
            with self.assertRaises(BackupError):
                restore_backup(
                    source,
                    output_sqlite=Path(directory) / "one.sqlite3",
                    output_sql=Path(directory) / "two.sql",
                )

    def test_export_sqlite_creates_independent_copy(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source_json = self.write_payload(root, backup_payload())
            source_database = root / "source database.sqlite3"
            restore_backup(source_json, output_sqlite=source_database)
            exported = root / "exported.sqlite3"
            export_sqlite(source_database, exported)
            with sqlite3.connect(exported) as connection:
                self.assertEqual(connection.execute("PRAGMA foreign_key_check").fetchall(), [])
                self.assertEqual(connection.execute("SELECT COUNT(*) FROM bills").fetchone()[0], 1)
            with self.assertRaises(BackupError):
                export_sqlite(source_database, exported)


if __name__ == "__main__":
    unittest.main()
