"""Copy a SQLite ledger database through the sqlite3 backup API."""

from __future__ import annotations

import argparse
import json
import os
import sqlite3
import sys
import tempfile
from pathlib import Path

from .restore_json import BackupError


def export_sqlite(input_path: str | Path, output_path: str | Path) -> dict[str, int]:
    source_path = Path(input_path)
    output = Path(output_path)
    if not source_path.is_file():
        raise BackupError(f"源数据库不存在: {source_path}")
    if output.exists():
        raise BackupError(f"输出文件已存在，拒绝覆盖: {output}")
    output.parent.mkdir(parents=True, exist_ok=True)
    descriptor, name = tempfile.mkstemp(prefix=".tuanzi-export-", suffix=".sqlite3", dir=output.parent)
    os.close(descriptor)
    temporary = Path(name)
    try:
        source = sqlite3.connect(f"file:{source_path}?mode=ro", uri=True)
        target = sqlite3.connect(temporary)
        try:
            source.backup(target)
            target.execute("PRAGMA foreign_keys = ON")
            if target.execute("PRAGMA foreign_key_check").fetchall():
                raise BackupError("导出后外键检查失败")
            result = {
                "bill_count": target.execute("SELECT COUNT(*) FROM bills").fetchone()[0],
                "category_count": target.execute("SELECT COUNT(*) FROM categories").fetchone()[0],
            }
        except sqlite3.Error as error:
            raise BackupError(f"SQLite 导出失败: {error}") from error
        finally:
            source.close()
            target.close()
        os.replace(temporary, output)
        return result
    except Exception:
        temporary.unlink(missing_ok=True)
        raise


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="导出 SQLite 团子记账数据库")
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    try:
        args = parse_args(argv)
        result = export_sqlite(args.input, args.output)
        print(json.dumps({"status": "exported", **result}, ensure_ascii=False))
        return 0
    except BackupError as error:
        print(f"导出失败: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
