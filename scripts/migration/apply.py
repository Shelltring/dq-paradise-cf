"""Apply normalized migration data to SQLite or D1 with conservative checks."""

from __future__ import annotations

import argparse
import hashlib
import json
import sqlite3
import subprocess
import sys
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from .import_mysql_dump import MigrationError, load_mysql_dump
from .normalize import normalize_rows
from .report import TABLE_COLUMNS, sql_literal, write_outputs

ROOT = Path(__file__).resolve().parents[2]
BILL_COLUMNS = TABLE_COLUMNS["bills"]


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def normalized_digest(normalized: dict[str, Any]) -> str:
    payload = json.dumps(normalized, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def apply_schema(connection: sqlite3.Connection) -> None:
    for migration in sorted((ROOT / "db" / "migrations").glob("*.sql")):
        connection.executescript(migration.read_text(encoding="utf-8"))


@contextmanager
def transaction(connection: sqlite3.Connection) -> Iterator[None]:
    connection.execute("BEGIN IMMEDIATE")
    try:
        yield
    except Exception:
        connection.rollback()
        raise
    else:
        connection.commit()


def row_tuple(row: dict[str, Any], columns: tuple[str, ...]) -> tuple[Any, ...]:
    return tuple(row.get(column) for column in columns)


def assert_existing_bills(connection: sqlite3.Connection, expected: list[dict[str, Any]]) -> None:
    expected_by_legacy = {row["legacy_id"]: row for row in expected}
    existing = connection.execute(
        f"SELECT {', '.join(BILL_COLUMNS)} FROM bills"
    ).fetchall()
    for current in existing:
        row = dict(current)
        wanted = expected_by_legacy.get(row["legacy_id"])
        if row["source"] != "migration" or wanted is None:
            raise MigrationError("目标账本包含非本迁移业务账单，已中止")
        if row_tuple(row, BILL_COLUMNS) != row_tuple(wanted, BILL_COLUMNS):
            raise MigrationError(f"已有 legacy_id 内容冲突: {row['legacy_id']}")


def assert_existing_records(connection: sqlite3.Connection, table: str,
                            expected: list[dict[str, Any]]) -> None:
    columns = TABLE_COLUMNS[table]
    key = "legacy_id" if table in ("users", "categories") else "id"
    for wanted in expected:
        current = connection.execute(
            f"SELECT {', '.join(columns)} FROM {table} WHERE id = ?", (wanted["id"],)
        ).fetchone()
        if current is None and wanted.get(key) is not None:
            current = connection.execute(
                f"SELECT {', '.join(columns)} FROM {table} WHERE {key} = ?", (wanted[key],)
            ).fetchone()
        if current is not None and row_tuple(dict(current), columns) != row_tuple(wanted, columns):
            raise MigrationError(f"{table} 已有 ID 或 legacy_id 内容冲突: {wanted[key] or wanted['id']}")


def insert_row(connection: sqlite3.Connection, table: str, row: dict[str, Any]) -> None:
    columns = TABLE_COLUMNS[table]
    names = ", ".join(columns)
    placeholders = ", ".join("?" for _ in columns)
    if table == "ledgers":
        suffix = "ON CONFLICT(id) DO UPDATE SET name = excluded.name, created_at = excluded.created_at"
    elif table == "ledger_members":
        suffix = "ON CONFLICT(ledger_id, user_id) DO NOTHING"
    elif table == "user_identities":
        suffix = "ON CONFLICT(provider, subject) DO NOTHING"
    else:
        suffix = "ON CONFLICT(id) DO NOTHING"
    connection.execute(
        f"INSERT INTO {table} ({names}) VALUES ({placeholders}) {suffix}",
        row_tuple(row, columns),
    )


def write_base_records(connection: sqlite3.Connection, normalized: dict[str, Any]) -> None:
    with transaction(connection):
        insert_row(connection, "ledgers", normalized["ledger"])
        for table in ("users", "user_identities", "ledger_members", "categories"):
            rows = normalized["identities"] if table == "user_identities" else normalized[table]
            for row in rows:
                insert_row(connection, table, row)


def write_bill_batches(connection: sqlite3.Connection, bills: list[dict[str, Any]]) -> None:
    for start in range(0, len(bills), 500):
        with transaction(connection):
            for row in bills[start:start + 500]:
                insert_row(connection, "bills", row)


def verify_sqlite(connection: sqlite3.Connection, normalized: dict[str, Any]) -> dict[str, Any]:
    bills = [dict(row) for row in connection.execute(f"SELECT {', '.join(BILL_COLUMNS)} FROM bills")]
    expected = {row["legacy_id"]: row for row in normalized["bills"]}
    if len(bills) != len(expected):
        raise MigrationError("迁移后账单数量不一致")
    for row in bills:
        wanted = expected.get(row["legacy_id"])
        if wanted is None or row_tuple(row, BILL_COLUMNS) != row_tuple(wanted, BILL_COLUMNS):
            raise MigrationError("迁移后账单内容不一致")
    amounts = {
        f"{kind}_cents": connection.execute(
            "SELECT COALESCE(SUM(amount_cents), 0) FROM bills WHERE kind = ?", (kind,)
        ).fetchone()[0]
        for kind in ("expense", "income")
    }
    if amounts != normalized["amounts"]:
        raise MigrationError("迁移后金额合计不一致")
    if connection.execute("PRAGMA foreign_key_check").fetchall():
        raise MigrationError("迁移后外键检查失败")
    invalid_category = connection.execute(
        "SELECT COUNT(*) FROM bills b LEFT JOIN categories c "
        "ON c.id = b.category_id AND c.ledger_id = b.ledger_id AND c.kind = b.kind "
        "WHERE c.id IS NULL"
    ).fetchone()[0]
    invalid_creator = connection.execute(
        "SELECT COUNT(*) FROM bills b LEFT JOIN ledger_members m "
        "ON m.ledger_id = b.ledger_id AND m.user_id = b.creator_id WHERE m.user_id IS NULL"
    ).fetchone()[0]
    if invalid_category or invalid_creator:
        raise MigrationError("迁移后分类方向或用户映射校验失败")
    return {"bill_count": len(bills), "amounts": amounts, "verified_at": utc_now()}


def set_run_status(connection: sqlite3.Connection, run_id: str, status: str,
                   report: dict[str, Any]) -> None:
    connection.execute(
        "UPDATE migration_runs SET status = ?, completed_at = ?, report_json = ? WHERE id = ?",
        (status, utc_now(), json.dumps(report, ensure_ascii=False), run_id),
    )


def record_sqlite_failure(connection: sqlite3.Connection, run_id: str, error: Exception) -> None:
    try:
        has_runs_table = connection.execute(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'migration_runs'"
        ).fetchone()
        if has_runs_table:
            set_run_status(connection, run_id, "failed", {"status": "failed", "error": str(error)})
    except Exception as status_error:
        print(f"无法记录迁移失败状态: {status_error}", file=sys.stderr)


def apply_sqlite(normalized: dict[str, Any], database_path: str | Path,
                 source_name: str = "normalized.json", source_sha256: str | None = None) -> dict[str, Any]:
    path = Path(database_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path, isolation_level=None)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    run_id = str(uuid.uuid4())
    try:
        apply_schema(connection)
        digest = source_sha256 or normalized_digest(normalized)
        connection.execute(
            "INSERT INTO migration_runs (id, source_name, source_sha256, status, started_at) "
            "VALUES (?, ?, ?, 'running', ?)",
            (run_id, source_name, digest, utc_now()),
        )
        assert_existing_bills(connection, normalized["bills"])
        assert_existing_records(connection, "users", normalized["users"])
        assert_existing_records(connection, "categories", normalized["categories"])
        write_base_records(connection, normalized)
        write_bill_batches(connection, normalized["bills"])
        result = verify_sqlite(connection, normalized)
        report = {"status": "completed", **result}
        set_run_status(connection, run_id, "completed", report)
        return {"migration_run_id": run_id, **report}
    except Exception as error:
        connection.rollback()
        record_sqlite_failure(connection, run_id, error)
        if isinstance(error, MigrationError):
            raise
        raise MigrationError(f"SQLite 迁移失败: {error}") from error
    finally:
        connection.close()


def run_wrangler(arguments: list[str]) -> str:
    process = subprocess.run(
        ["npx", "wrangler", *arguments], cwd=ROOT, text=True,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False,
    )
    if process.returncode != 0:
        raise MigrationError(f"Wrangler 执行失败: {process.stderr.strip() or process.stdout.strip()}")
    return process.stdout


def query_d1(database: str, sql: str) -> list[dict[str, Any]]:
    output = run_wrangler(["d1", "execute", database, "--remote", "--command", sql, "--json", "--yes"])
    try:
        payload = json.loads(output)
    except json.JSONDecodeError as error:
        raise MigrationError("无法解析 D1 查询结果") from error
    if not payload or not payload[0].get("success"):
        raise MigrationError("D1 查询失败")
    return payload[0].get("results", [])


def assert_d1_bills(database: str, normalized: dict[str, Any]) -> None:
    rows = query_d1(database, f"SELECT {', '.join(BILL_COLUMNS)} FROM bills")
    expected = {row["legacy_id"]: row for row in normalized["bills"]}
    for row in rows:
        wanted = expected.get(row.get("legacy_id"))
        if row.get("source") != "migration" or wanted is None:
            raise MigrationError("目标 D1 包含非本迁移业务账单，已中止")
        if row_tuple(row, BILL_COLUMNS) != row_tuple(wanted, BILL_COLUMNS):
            raise MigrationError(f"D1 已有 legacy_id 内容冲突: {row['legacy_id']}")


def assert_d1_records(database: str, table: str, expected: list[dict[str, Any]],
                      require_complete: bool = False) -> None:
    columns = TABLE_COLUMNS[table]
    rows = query_d1(database, f"SELECT {', '.join(columns)} FROM {table}")
    by_id = {row["id"]: row for row in rows}
    by_legacy = {row["legacy_id"]: row for row in rows if row.get("legacy_id") is not None}
    for wanted in expected:
        current = by_id.get(wanted["id"])
        if current is None and wanted.get("legacy_id") is not None:
            current = by_legacy.get(wanted["legacy_id"])
        if current is None and require_complete:
            raise MigrationError(f"D1 迁移后缺少 {table} 记录: {wanted['id']}")
        if current is not None and row_tuple(current, columns) != row_tuple(wanted, columns):
            raise MigrationError(f"D1 {table} 已有 ID 或 legacy_id 内容冲突: {wanted['id']}")


def assert_d1_members(database: str, expected: list[dict[str, Any]],
                      require_complete: bool = False) -> None:
    columns = TABLE_COLUMNS["ledger_members"]
    rows = query_d1(database, f"SELECT {', '.join(columns)} FROM ledger_members")
    existing = {(row["ledger_id"], row["user_id"]): row for row in rows}
    for wanted in expected:
        current = existing.get((wanted["ledger_id"], wanted["user_id"]))
        if current is None and require_complete:
            raise MigrationError(f"D1 迁移后缺少成员记录: {wanted['user_id']}")
        if current is not None and row_tuple(current, columns) != row_tuple(wanted, columns):
            raise MigrationError(f"D1 成员内容冲突: {wanted['user_id']}")


def verify_d1(database: str, normalized: dict[str, Any]) -> dict[str, Any]:
    assert_d1_records(database, "users", normalized["users"], require_complete=True)
    assert_d1_records(database, "categories", normalized["categories"], require_complete=True)
    assert_d1_members(database, normalized["ledger_members"], require_complete=True)
    rows = query_d1(database, f"SELECT {', '.join(BILL_COLUMNS)} FROM bills")
    expected = {row["legacy_id"]: row for row in normalized["bills"]}
    if len(rows) != len(expected):
        raise MigrationError("D1 迁移后账单数量不一致")
    for row in rows:
        wanted = expected.get(row.get("legacy_id"))
        if wanted is None or row_tuple(row, BILL_COLUMNS) != row_tuple(wanted, BILL_COLUMNS):
            raise MigrationError("D1 迁移后账单内容不一致")
    amounts = {
        f"{kind}_cents": query_d1(
            database, f"SELECT COALESCE(SUM(amount_cents), 0) AS total FROM bills WHERE kind = '{kind}'"
        )[0]["total"]
        for kind in ("expense", "income")
    }
    if amounts != normalized["amounts"]:
        raise MigrationError("D1 迁移后金额合计不一致")
    if query_d1(database, "PRAGMA foreign_key_check"):
        raise MigrationError("D1 迁移后外键检查失败")
    return {"bill_count": len(rows), "amounts": amounts, "verified_at": utc_now()}


def migration_run_update_sql(run_id: str, status: str, report: dict[str, Any]) -> str:
    return (
        "UPDATE migration_runs SET status = " + sql_literal(status)
        + ", completed_at = " + sql_literal(utc_now())
        + ", report_json = " + sql_literal(json.dumps(report, ensure_ascii=False))
        + " WHERE id = " + sql_literal(run_id)
    )


def record_d1_failure(database: str, run_id: str, error: Exception) -> None:
    payload = {"status": "failed", "error": str(error)}
    try:
        command = migration_run_update_sql(run_id, "failed", payload)
        run_wrangler(["d1", "execute", database, "--remote", "--command", command, "--yes"])
    except MigrationError as status_error:
        print(f"无法记录 D1 迁移失败状态: {status_error}", file=sys.stderr)


def apply_d1(normalized: dict[str, Any], output_dir: str | Path, database: str,
             report: dict[str, Any]) -> dict[str, Any]:
    output = Path(output_dir)
    run_id = str(uuid.uuid4())
    run_wrangler(["d1", "migrations", "apply", database, "--remote", "--force"])
    run_sql = (
        "INSERT INTO migration_runs (id, source_name, source_sha256, status, started_at) VALUES ("
        f"{sql_literal(run_id)}, {sql_literal(report['source_name'])}, "
        f"{sql_literal(report['source_sha256'])}, 'running', {sql_literal(utc_now())})"
    )
    run_wrangler(["d1", "execute", database, "--remote", "--command", run_sql, "--yes"])
    try:
        assert_d1_bills(database, normalized)
        assert_d1_records(database, "users", normalized["users"])
        assert_d1_records(database, "categories", normalized["categories"])
        assert_d1_members(database, normalized["ledger_members"])
        run_wrangler(["d1", "execute", database, "--remote", "--file", str(output / "base.sql"), "--yes"])
        for batch in report["batches"]:
            run_wrangler([
                "d1", "execute", database, "--remote", "--file", str(output / "batches" / batch), "--yes"
            ])
        result = verify_d1(database, normalized)
        payload = {"status": "completed", **result}
        command = migration_run_update_sql(run_id, "completed", payload)
        run_wrangler(["d1", "execute", database, "--remote", "--command", command, "--yes"])
        return {"migration_run_id": run_id, **payload}
    except Exception as error:
        record_d1_failure(database, run_id, error)
        if isinstance(error, MigrationError):
            raise
        raise MigrationError(f"D1 迁移失败: {error}") from error


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="团子记账 MySQL 保守迁移")
    parser.add_argument("--input", required=True)
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--reference-date")
    parser.add_argument("--apply-sqlite")
    parser.add_argument("--apply-d1")
    parser.add_argument("--confirm", choices=("PRODUCTION",))
    args = parser.parse_args(argv)
    if args.apply_sqlite and args.apply_d1:
        raise MigrationError("--apply-sqlite 与 --apply-d1 互斥")
    if args.apply_d1 and args.confirm != "PRODUCTION":
        raise MigrationError("D1 写入必须同时提供 --confirm PRODUCTION")
    if args.confirm and not args.apply_d1:
        raise MigrationError("--confirm PRODUCTION 只能用于 --apply-d1")
    return args


def main(argv: list[str] | None = None) -> int:
    try:
        args = parse_args(argv)
        source = load_mysql_dump(args.input)
        normalized = normalize_rows(source, args.reference_date)
        report = write_outputs(args.input, normalized, args.output_dir, args.reference_date)
        result: dict[str, Any] = {"mode": "dry-run", "report": report}
        if args.apply_sqlite:
            result = apply_sqlite(
                normalized, args.apply_sqlite, report["source_name"], report["source_sha256"]
            )
        elif args.apply_d1:
            result = apply_d1(normalized, args.output_dir, args.apply_d1, report)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0
    except MigrationError as error:
        print(f"迁移失败: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
