"""Generate reviewable migration reports and portable SQLite SQL."""

from __future__ import annotations

import csv
import hashlib
import json
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

BATCH_SIZE = 500
ISSUE_FIELDS = ("issue_type", "table", "legacy_id", "field", "value", "action")
TABLE_COLUMNS = {
    "ledgers": ("id", "name", "created_at"),
    "users": ("id", "legacy_id", "nickname", "disabled", "created_at", "updated_at"),
    "user_identities": ("provider", "subject", "user_id", "created_at"),
    "ledger_members": ("ledger_id", "user_id", "role", "created_at"),
    "categories": (
        "id", "legacy_id", "ledger_id", "kind", "name", "name_key", "color_key",
        "icon_key", "sort_order", "is_active", "is_system", "created_at", "updated_at",
    ),
    "bills": (
        "id", "legacy_id", "ledger_id", "creator_id", "kind", "category_id",
        "amount_cents", "occurred_on", "note", "pay_channel", "source", "created_at", "updated_at",
    ),
}


def sql_literal(value: Any) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "1" if value else "0"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, str):
        return "'" + value.replace("'", "''") + "'"
    raise TypeError(f"不支持的 SQL 值类型: {type(value).__name__}")


def insert_sql(table: str, row: dict[str, Any]) -> str:
    columns = TABLE_COLUMNS[table]
    names = ", ".join(columns)
    values = ", ".join(sql_literal(row.get(column)) for column in columns)
    if table == "ledgers":
        suffix = "ON CONFLICT(id) DO UPDATE SET name = excluded.name, created_at = excluded.created_at"
    elif table == "ledger_members":
        suffix = "ON CONFLICT(ledger_id, user_id) DO NOTHING"
    elif table == "user_identities":
        suffix = "ON CONFLICT(provider, subject) DO NOTHING"
    else:
        suffix = "ON CONFLICT(id) DO NOTHING"
    return f"INSERT INTO {table} ({names}) VALUES ({values}) {suffix};"


def normalized_tables(normalized: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    return {
        "ledgers": [normalized["ledger"]],
        "users": normalized["users"],
        "user_identities": normalized["identities"],
        "ledger_members": normalized["ledger_members"],
        "categories": normalized["categories"],
        "bills": normalized["bills"],
    }


def write_sql_file(path: Path, tables: dict[str, list[dict[str, Any]]], include_bills: bool,
                   transactional: bool = True) -> None:
    lines = ["PRAGMA foreign_keys = ON;", "BEGIN TRANSACTION;"] if transactional else []
    for table, rows in tables.items():
        if table == "bills" and not include_bills:
            continue
        lines.extend(insert_sql(table, row) for row in rows)
    if transactional:
        lines.append("COMMIT;")
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def write_batches(output: Path, bills: list[dict[str, Any]]) -> list[str]:
    batch_dir = output / "batches"
    batch_dir.mkdir(parents=True, exist_ok=True)
    for stale in batch_dir.glob("*.sql"):
        stale.unlink()
    names: list[str] = []
    for start in range(0, len(bills), BATCH_SIZE):
        chunk = bills[start:start + BATCH_SIZE]
        name = f"bills-{start // BATCH_SIZE + 1:04d}.sql"
        write_sql_file(batch_dir / name, {"bills": chunk}, include_bills=True, transactional=False)
        names.append(name)
    return names


def write_outputs(source_path: str | Path, normalized: dict[str, Any], output_dir: str | Path,
                  reference_date: str | None = None) -> dict[str, Any]:
    source = Path(source_path)
    output = Path(output_dir)
    output.mkdir(parents=True, exist_ok=True)
    reference = reference_date or normalized["reference_date"]
    tables = normalized_tables(normalized)
    batches = write_batches(output, tables["bills"])
    write_sql_file(output / "base.sql", tables, include_bills=False, transactional=False)
    write_sql_file(output / "import.sql", tables, include_bills=True, transactional=True)
    with (output / "issues.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=ISSUE_FIELDS, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(normalized["issues"])
    (output / "normalized.json").write_text(
        json.dumps(normalized, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    issue_counts = Counter(item["issue_type"] for item in normalized["issues"])
    report = {
        "source_name": source.name,
        "source_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "reference_date": reference,
        "batch_size": BATCH_SIZE,
        "batch_count": len(batches),
        "batches": batches,
        "counts": normalized["counts"],
        "amounts": normalized["amounts"],
        "issue_counts": dict(sorted(issue_counts.items())),
    }
    (output / "report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    return report
