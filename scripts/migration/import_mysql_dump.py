"""Parse target MySQL dump tables through SQLite TEXT staging."""

from __future__ import annotations

import re
import sqlite3
from pathlib import Path

TARGET_TABLES = ("dq_couple", "dq_user", "dq_bill_type", "dq_bill")


class MigrationError(Exception):
    pass


def split_sql_statements(sql: str) -> list[str]:
    statements: list[str] = []
    current: list[str] = []
    quote: str | None = None
    line_comment = False
    block_comment = False
    index = 0
    while index < len(sql):
        char = sql[index]
        next_char = sql[index + 1] if index + 1 < len(sql) else ""
        if line_comment:
            current.append(char)
            if char == "\n":
                line_comment = False
            index += 1
            continue
        if block_comment:
            current.append(char)
            if char == "*" and next_char == "/":
                current.append(next_char)
                index += 2
                block_comment = False
            else:
                index += 1
            continue
        if quote:
            current.append(char)
            if char == "\\" and quote == "'" and next_char:
                current.append(next_char)
                index += 2
                continue
            if char == quote:
                if next_char == quote:
                    current.append(next_char)
                    index += 2
                    continue
                quote = None
            index += 1
            continue
        if char == "-" and next_char == "-":
            current.extend((char, next_char))
            index += 2
            line_comment = True
            continue
        if char == "#":
            current.append(char)
            index += 1
            line_comment = True
            continue
        if char == "/" and next_char == "*":
            current.extend((char, next_char))
            index += 2
            block_comment = True
            continue
        if char in ("'", '"', "`"):
            quote = char
            current.append(char)
            index += 1
            continue
        if char == ";":
            statement = "".join(current).strip()
            if statement:
                statements.append(statement)
            current = []
            index += 1
            continue
        current.append(char)
        index += 1
    statement = "".join(current).strip()
    if statement:
        statements.append(statement)
    return statements


def mysql_strings_to_sqlite(statement: str) -> str:
    output: list[str] = []
    quote: str | None = None
    index = 0
    escapes = {"n": "\n", "r": "\r", "t": "\t", "b": "\b", "f": "\f", "0": "\0"}
    while index < len(statement):
        char = statement[index]
        next_char = statement[index + 1] if index + 1 < len(statement) else ""
        if quote == "'" and char == "\\" and next_char:
            if next_char == "'":
                output.append("''")
            elif next_char in escapes:
                output.append(escapes[next_char])
            else:
                output.append(next_char)
            index += 2
            continue
        if quote:
            output.append(char)
            if char == quote:
                if next_char == quote:
                    output.append(next_char)
                    index += 2
                    continue
                quote = None
            index += 1
            continue
        if char in ("'", '"', "`"):
            quote = char
        output.append(char)
        index += 1
    return "".join(output)


def table_from_statement(statement: str) -> str | None:
    match = re.search(r"\b(?:CREATE\s+TABLE|INSERT\s+(?:IGNORE\s+)?INTO)\s+`?([A-Za-z0-9_]+)`?", statement, re.I)
    return match.group(1) if match else None


def create_table_columns(statement: str) -> list[str]:
    match = re.search(r"\bCREATE\s+TABLE\s+`?[A-Za-z0-9_]+`?\s*\(", statement, re.I)
    if not match:
        return []
    start = match.end()
    depth = 1
    quote: str | None = None
    index = start
    while index < len(statement) and depth:
        char = statement[index]
        if quote:
            if char == quote:
                quote = None
        elif char in ("'", '"', "`"):
            quote = char
        elif char == "(":
            depth += 1
        elif char == ")":
            depth -= 1
        index += 1
    body = statement[start:index - 1]
    return re.findall(r"^\s*`([^`]+)`\s+", body, re.M)


def quote_identifier(identifier: str) -> str:
    return '"' + identifier.replace('"', '""') + '"'


def load_mysql_dump(path: str | Path) -> dict[str, list[dict[str, str | None]]]:
    source_path = Path(path)
    sql = source_path.read_text(encoding="utf-8")
    statements = split_sql_statements(sql)
    columns: dict[str, list[str]] = {}
    inserts: dict[str, list[str]] = {table: [] for table in TARGET_TABLES}
    for statement in statements:
        table = table_from_statement(statement)
        if table not in TARGET_TABLES:
            continue
        if re.search(r"CREATE\s+TABLE", statement, re.I):
            parsed = create_table_columns(statement)
            if not parsed:
                raise MigrationError(f"无法提取 {table} 的列定义")
            columns[table] = parsed
        else:
            inserts[table].append(statement)

    connection = sqlite3.connect(":memory:")
    try:
        for table in TARGET_TABLES:
            table_columns = columns.get(table)
            if not table_columns:
                raise MigrationError(f"dump 缺少 {table} CREATE TABLE")
            definitions = ", ".join(f"{quote_identifier(column)} TEXT" for column in table_columns)
            connection.execute(f"CREATE TABLE {quote_identifier(table)} ({definitions})")
            for statement in inserts[table]:
                compatible = re.sub(r"^INSERT\s+IGNORE\s+INTO", "INSERT OR IGNORE INTO", statement, flags=re.I)
                connection.execute(mysql_strings_to_sqlite(compatible))
        connection.row_factory = sqlite3.Row
        return {
            table: [dict(row) for row in connection.execute(f"SELECT * FROM {quote_identifier(table)}")]
            for table in TARGET_TABLES
        }
    except sqlite3.Error as error:
        raise MigrationError(f"MySQL dump 解析失败: {error}") from error
    finally:
        connection.close()
