"""Restore a 团子记账 JSON backup into a new SQLite database or SQL file."""

from __future__ import annotations

import argparse
import json
import os
import sqlite3
import sys
import tempfile
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
REQUIRED_KEYS = ("schemaVersion", "exportedAt", "ledger", "members", "categories", "bills", "identities")
LIST_KEYS = ("members", "categories", "bills", "identities")


class BackupError(Exception):
    pass


def load_payload(path: str | Path) -> dict[str, Any]:
    try:
        payload = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise BackupError(f"无法读取备份 JSON: {error}") from error
    if not isinstance(payload, dict):
        raise BackupError("备份根节点必须是对象")
    missing = [key for key in REQUIRED_KEYS if key not in payload]
    if missing:
        raise BackupError("备份缺少字段: " + ", ".join(missing))
    if payload["schemaVersion"] != 1:
        raise BackupError(f"不支持的备份版本: {payload['schemaVersion']}")
    if not isinstance(payload["exportedAt"], str) or not isinstance(payload["ledger"], dict):
        raise BackupError("备份元数据或账本结构不合法")
    for key in LIST_KEYS:
        value = payload[key]
        if not isinstance(value, list) or not all(isinstance(row, dict) for row in value):
            raise BackupError(f"{key} 必须是对象数组")
    return payload


def ensure_unique(rows: list[dict[str, Any]], keys: tuple[str, ...], label: str) -> None:
    seen: set[tuple[Any, ...]] = set()
    for row in rows:
        identity = tuple(row.get(key) for key in keys)
        if identity in seen:
            raise BackupError(f"{label} 存在重复键: {identity}")
        seen.add(identity)


def validate_payload(payload: dict[str, Any]) -> None:
    ledger_id = payload["ledger"].get("id")
    if not ledger_id:
        raise BackupError("账本缺少 id")
    ensure_unique(payload["members"], ("user_id",), "members")
    ensure_unique(payload["categories"], ("id",), "categories")
    ensure_unique(payload["bills"], ("id",), "bills")
    ensure_unique(payload["identities"], ("provider", "subject"), "identities")
    if any(row.get("ledger_id") != ledger_id for row in payload["categories"]):
        raise BackupError("分类不属于备份账本")
    if any(row.get("ledger_id") != ledger_id for row in payload["bills"]):
        raise BackupError("账单不属于备份账本")


def apply_migrations(connection: sqlite3.Connection) -> None:
    for path in sorted((ROOT / "db" / "migrations").glob("*.sql")):
        connection.executescript(path.read_text(encoding="utf-8"))


def insert_row(connection: sqlite3.Connection, table: str, row: dict[str, Any],
               columns: tuple[str, ...], replace: bool = False) -> None:
    names = ", ".join(columns)
    placeholders = ", ".join("?" for _ in columns)
    verb = "INSERT OR REPLACE" if replace else "INSERT"
    try:
        connection.execute(
            f"{verb} INTO {table} ({names}) VALUES ({placeholders})",
            tuple(row.get(column) for column in columns),
        )
    except (sqlite3.Error, TypeError) as error:
        raise BackupError(f"{table} 写入失败: {error}") from error


def populate(connection: sqlite3.Connection, payload: dict[str, Any]) -> None:
    validate_payload(payload)
    connection.execute("PRAGMA foreign_keys = ON")
    apply_migrations(connection)
    ledger = payload["ledger"]
    insert_row(connection, "ledgers", ledger, ("id", "name", "created_at"), replace=True)
    for member in payload["members"]:
        insert_row(
            connection, "users",
            {
                "id": member.get("user_id"),
                "legacy_id": member.get("legacy_id"),
                "nickname": member.get("nickname"),
                "disabled": member.get("disabled", 0),
                "created_at": member.get("user_created_at"),
                "updated_at": member.get("user_updated_at"),
            },
            ("id", "legacy_id", "nickname", "disabled", "created_at", "updated_at"),
        )
    for member in payload["members"]:
        insert_row(
            connection, "ledger_members",
            {
                "ledger_id": ledger["id"],
                "user_id": member.get("user_id"),
                "role": member.get("role"),
                "created_at": member.get("member_created_at"),
            },
            ("ledger_id", "user_id", "role", "created_at"),
        )
    category_columns = (
        "id", "legacy_id", "ledger_id", "kind", "name", "name_key", "color_key", "icon_key",
        "sort_order", "is_active", "is_system", "created_at", "updated_at",
    )
    for category in payload["categories"]:
        insert_row(connection, "categories", category, category_columns, replace=True)
    bill_columns = (
        "id", "legacy_id", "ledger_id", "creator_id", "kind", "category_id", "amount_cents",
        "occurred_on", "note", "pay_channel", "source", "created_at", "updated_at",
    )
    for bill in payload["bills"]:
        insert_row(connection, "bills", bill, bill_columns)
    identity_columns = ("provider", "subject", "user_id", "created_at")
    for identity in payload["identities"]:
        row = {**identity, "created_at": payload["exportedAt"]}
        insert_row(connection, "user_identities", row, identity_columns)


def verify(connection: sqlite3.Connection, payload: dict[str, Any]) -> dict[str, int]:
    if connection.execute("PRAGMA foreign_key_check").fetchall():
        raise BackupError("恢复后外键检查失败")
    counts = {
        "ledger_count": 1,
        "member_count": len(payload["members"]),
        "category_count": len(payload["categories"]),
        "bill_count": len(payload["bills"]),
        "identity_count": len(payload["identities"]),
    }
    actual = {
        "ledger_count": "ledgers",
        "member_count": "ledger_members",
        "category_count": "categories",
        "bill_count": "bills",
        "identity_count": "user_identities",
    }
    for key, table in actual.items():
        found = connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
        if found != counts[key]:
            raise BackupError(f"恢复后 {table} 数量不一致")
    invalid_category = connection.execute(
        "SELECT COUNT(*) FROM bills b LEFT JOIN categories c "
        "ON c.id = b.category_id AND c.ledger_id = b.ledger_id AND c.kind = b.kind "
        "WHERE c.id IS NULL"
    ).fetchone()[0]
    if invalid_category:
        raise BackupError("恢复后分类方向不一致")
    return counts


def connect_database(path: Path) -> sqlite3.Connection:
    connection = sqlite3.connect(path, isolation_level=None)
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def write_sqlite(payload: dict[str, Any], output: Path) -> dict[str, int]:
    descriptor, name = tempfile.mkstemp(prefix=".tuanzi-restore-", suffix=".sqlite3", dir=output.parent)
    os.close(descriptor)
    temporary = Path(name)
    try:
        connection = connect_database(temporary)
        try:
            connection.execute("BEGIN IMMEDIATE")
            populate(connection, payload)
            connection.commit()
            result = verify(connection, payload)
        finally:
            connection.close()
        os.replace(temporary, output)
        return result
    except Exception:
        temporary.unlink(missing_ok=True)
        raise


def write_sql(payload: dict[str, Any], output: Path) -> dict[str, int]:
    connection = sqlite3.connect(":memory:", isolation_level=None)
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        connection.execute("BEGIN IMMEDIATE")
        populate(connection, payload)
        connection.commit()
        result = verify(connection, payload)
        dump = "\n".join(connection.iterdump()) + "\n"
    finally:
        connection.close()
    descriptor, name = tempfile.mkstemp(prefix=".tuanzi-restore-", suffix=".sql", dir=output.parent)
    os.close(descriptor)
    temporary = Path(name)
    try:
        temporary.write_text(dump, encoding="utf-8")
        os.replace(temporary, output)
    except Exception:
        temporary.unlink(missing_ok=True)
        raise
    return result


def restore_backup(input_path: str | Path, output_sqlite: str | Path | None = None,
                   output_sql: str | Path | None = None) -> dict[str, int]:
    if (output_sqlite is None) == (output_sql is None):
        raise BackupError("必须且只能指定 --output-sqlite 或 --output-sql")
    payload = load_payload(input_path)
    output = Path(output_sqlite if output_sqlite is not None else output_sql)
    if output.exists():
        raise BackupError(f"输出文件已存在，拒绝覆盖: {output}")
    output.parent.mkdir(parents=True, exist_ok=True)
    return write_sqlite(payload, output) if output_sqlite is not None else write_sql(payload, output)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="恢复团子记账 JSON 备份")
    parser.add_argument("--input", required=True)
    output = parser.add_mutually_exclusive_group(required=True)
    output.add_argument("--output-sqlite")
    output.add_argument("--output-sql")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    try:
        args = parse_args(argv)
        result = restore_backup(args.input, args.output_sqlite, args.output_sql)
        print(json.dumps({"status": "restored", **result}, ensure_ascii=False))
        return 0
    except BackupError as error:
        print(f"恢复失败: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
