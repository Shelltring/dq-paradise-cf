"""Conservative normalization from legacy MySQL rows to ledger records."""

from __future__ import annotations

import re
import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

from .import_mysql_dump import MigrationError

LEDGER_ID = "00000000-0000-4000-8000-000000000001"
OTHER_CATEGORY_IDS = {
    "expense": "00000000-0000-4000-8000-000000000002",
    "income": "00000000-0000-4000-8000-000000000003",
}
SEED_TIMESTAMP = "2026-11-26T00:00:00.000Z"
PLACEHOLDER_NOTES = {"-", "--", "无", "测试", "as", "zx"}
PALETTE = {
    "sage": "#5f806b",
    "teal": "#2d7765",
    "blue": "#456f91",
    "amber": "#8f5a18",
    "terracotta": "#a6533c",
    "plum": "#79566f",
    "rose": "#a45568",
    "slate": "#596b73",
}
NAMED_COLORS = {
    "red": "terracotta",
    "green": "sage",
    "gree": "sage",
    "cyan": "teal",
    "blue": "blue",
    "geekblue": "blue",
    "magenta": "plum",
    "purple": "plum",
    "plum": "plum",
    "gold": "amber",
    "orange": "amber",
    "amber": "amber",
    "lime": "sage",
    "pink": "rose",
    "rose": "rose",
    "gray": "slate",
    "grey": "slate",
    "slate": "slate",
}


def legacy_id(row: dict[str, Any], field: str, table: str) -> str:
    value = row.get(field)
    if value is None or str(value).strip() == "":
        raise MigrationError(f"{table}.{field} 不能为空")
    return str(value)


def stable_id(table: str, value: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"tuanzi-ledger:{table}:{value}"))


def clean_name(value: str | None) -> str:
    return re.sub(r"\s+", " ", (value or "").strip())


def parse_reference_date(value: str | None) -> str:
    if value is None:
        return datetime.now(timezone(timedelta(hours=8))).date().isoformat()
    try:
        parsed = date.fromisoformat(value)
    except ValueError as error:
        raise MigrationError("reference-date 必须是 YYYY-MM-DD") from error
    if parsed.isoformat() != value:
        raise MigrationError("reference-date 必须是 YYYY-MM-DD")
    return value


def to_utc_timestamp(value: str | None, field: str) -> str:
    if not value:
        raise MigrationError(f"{field} 不能为空")
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError as error:
        raise MigrationError(f"{field} 时间格式不合法: {value}") from error
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone(timedelta(hours=8)))
    return parsed.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def bill_kind(value: str | None, field: str) -> str:
    if value == "0":
        return "expense"
    if value == "1":
        return "income"
    raise MigrationError(f"{field} 收支方向不合法: {value}")


def amount_to_cents(value: str | None) -> int:
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, ValueError) as error:
        raise MigrationError(f"账单金额不合法: {value}") from error
    if not amount.is_finite() or amount <= 0:
        raise MigrationError(f"账单金额必须大于 0: {value}")
    cents = amount * 100
    if cents != cents.to_integral_value() or cents > Decimal("9999999999"):
        raise MigrationError(f"账单金额最多两位小数且不能超限: {value}")
    return int(cents)


def parse_bill_date(value: str | None) -> str:
    try:
        parsed = date.fromisoformat(str(value))
    except ValueError as error:
        raise MigrationError(f"账单日期不合法: {value}") from error
    if parsed.isoformat() != value:
        raise MigrationError(f"账单日期必须是 YYYY-MM-DD: {value}")
    return value


def hex_distance(first: str, second: str) -> int:
    return sum((int(first[index:index + 2], 16) - int(second[index:index + 2], 16)) ** 2 for index in (1, 3, 5))


def map_color(value: str | None, kind: str) -> str:
    color = (value or "").strip().lower()
    if color in NAMED_COLORS:
        return NAMED_COLORS[color]
    if re.fullmatch(r"#[0-9a-f]{6}", color):
        return min(PALETTE, key=lambda key: hex_distance(color, PALETTE[key]))
    return "terracotta" if kind == "expense" else "sage"


def map_icon(name: str) -> str:
    if any(keyword in name for keyword in ("交通", "汽车", "旅行")):
        return "transport"
    if any(keyword in name for keyword in ("餐饮", "粮草", "咖啡")):
        return "utensils"
    if any(keyword in name for keyword in ("住房", "居家")):
        return "home"
    if any(keyword in name for keyword in ("购物", "服饰", "网购", "电子")):
        return "shopping"
    if any(keyword in name for keyword in ("礼物", "礼金", "份子钱", "婚礼")):
        return "gift"
    if any(keyword in name for keyword in ("工资", "开门红", "兼职")):
        return "salary"
    return "more"


def issue(issue_type: str, table: str, row_id: str | None, field: str | None,
          value: Any, action: str) -> dict[str, Any]:
    return {
        "issue_type": issue_type,
        "table": table,
        "legacy_id": row_id,
        "field": field,
        "value": value,
        "action": action,
    }


def normalize_users(rows: list[dict[str, Any]], couple_id: str, issues: list[dict[str, Any]]) -> tuple[list[dict], list[dict], dict]:
    users: list[dict[str, Any]] = []
    members: list[dict[str, Any]] = []
    mapping: dict[str, str] = {}
    for row in rows:
        source_id = legacy_id(row, "id", "dq_user")
        if str(row.get("cid")) != couple_id:
            issues.append(issue("user_scope", "dq_user", source_id, "cid", row.get("cid"), "excluded"))
            continue
        if source_id in mapping:
            raise MigrationError(f"dq_user.id 重复: {source_id}")
        nickname = clean_name(row.get("nickname"))
        if not nickname or len(nickname) > 32:
            raise MigrationError(f"dq_user.nickname 不合法: {source_id}")
        user_id = stable_id("users", source_id)
        created_at = to_utc_timestamp(row.get("create_time"), "dq_user.create_time")
        users.append({
            "id": user_id,
            "legacy_id": source_id,
            "nickname": nickname,
            "disabled": 1 if row.get("deleted") == "1" else 0,
            "created_at": created_at,
            "updated_at": created_at,
        })
        members.append({
            "ledger_id": LEDGER_ID,
            "user_id": user_id,
            "role": "member",
            "created_at": created_at,
        })
        mapping[source_id] = user_id
    return users, members, mapping


def system_categories() -> list[dict[str, Any]]:
    return [
        {
            "id": category_id,
            "legacy_id": None,
            "ledger_id": LEDGER_ID,
            "kind": kind,
            "name": "其他",
            "name_key": "其他",
            "color_key": "slate",
            "icon_key": "more",
            "sort_order": 9999,
            "is_active": 1,
            "is_system": 1,
            "created_at": SEED_TIMESTAMP,
            "updated_at": SEED_TIMESTAMP,
        }
        for kind, category_id in OTHER_CATEGORY_IDS.items()
    ]


def normalize_categories(rows: list[dict[str, Any]], couple_id: str,
                         issues: list[dict[str, Any]]) -> tuple[list[dict], dict, dict]:
    groups: dict[tuple[str, str], list[dict[str, Any]]] = {}
    source_meta: dict[str, dict[str, Any]] = {}
    for row in rows:
        source_id = legacy_id(row, "id", "dq_bill_type")
        if source_id in source_meta:
            raise MigrationError(f"dq_bill_type.id 重复: {source_id}")
        kind = bill_kind(row.get("amount_type"), "dq_bill_type.amount_type")
        name = re.sub(r"\s+", "", clean_name(row.get("name")))
        if not name or len(name) > 32:
            raise MigrationError(f"dq_bill_type.name 不合法: {source_id}")
        scope_valid = str(row.get("cid")) == couple_id
        source_meta[source_id] = {"kind": kind, "scope_valid": scope_valid}
        if not scope_valid:
            issues.append(issue("category_scope", "dq_bill_type", source_id, "cid", row.get("cid"), "preserved"))
        groups.setdefault((kind, name), []).append(row)

    categories = system_categories()
    mapping: dict[str, str] = {}
    ordered_groups = sorted(groups.items(), key=lambda item: min(int(row["id"]) for row in item[1]))
    sort_order = 0
    for (kind, name), group in ordered_groups:
        canonical_id = min(group, key=lambda row: int(row["id"]))["id"]
        if name == "其他":
            category_id = OTHER_CATEGORY_IDS[kind]
            for row in group:
                mapping[str(row["id"])] = category_id
            issues.append(issue("system_other_reused", "dq_bill_type", canonical_id, "name", name, "mapped_to_system_other"))
            continue
        category_id = stable_id("categories", canonical_id)
        for row in group:
            mapping[str(row["id"])] = category_id
        if len(group) > 1:
            issues.append(issue("category_duplicate_merged", "dq_bill_type", canonical_id, "name", name,
                                "merged:" + ",".join(str(row["id"]) for row in group)))
        timestamps = [to_utc_timestamp(row.get("update_time"), "dq_bill_type.update_time") for row in group]
        categories.append({
            "id": category_id,
            "legacy_id": canonical_id,
            "ledger_id": LEDGER_ID,
            "kind": kind,
            "name": name,
            "name_key": name,
            "color_key": map_color(group[0].get("color"), kind),
            "icon_key": map_icon(name),
            "sort_order": sort_order,
            "is_active": 1 if any(row.get("deleted") == "0" for row in group) else 0,
            "is_system": 0,
            "created_at": min(timestamps),
            "updated_at": max(timestamps),
        })
        sort_order += 1
    return categories, mapping, source_meta


def clean_note(value: str | None, row_id: str, issues: list[dict[str, Any]]) -> str | None:
    note = (value or "").strip()
    if note in PLACEHOLDER_NOTES:
        issues.append(issue("placeholder_note", "dq_bill", row_id, "detail", value, "cleaned_to_null"))
        return None
    if len(note) > 255:
        raise MigrationError(f"账单备注超过 255 字: {row_id}")
    return note or None


def duplicate_key(row: dict[str, Any]) -> tuple[Any, ...]:
    fields = ("cid", "type", "amount_type", "amount", "date", "detail", "pay_channel", "creator")
    return tuple(row.get(field) for field in fields)


def normalize_bills(rows: list[dict[str, Any]], couple_id: str, user_mapping: dict,
                    category_mapping: dict, category_meta: dict, reference_date: str,
                    issues: list[dict[str, Any]]) -> tuple[list[dict], dict, dict]:
    bills: list[dict[str, Any]] = []
    counts = {
        "source_bills": len(rows),
        "valid_bills": 0,
        "expense_bills": 0,
        "income_bills": 0,
        "recycled_bills": 0,
        "duplicate_excess": 0,
        "future_bills": 0,
        "placeholder_notes": 0,
        "bill_scope": 0,
        "category_scope_fallback": 0,
        "category_kind_mismatch": 0,
        "category_missing": 0,
    }
    amounts = {"expense_cents": 0, "income_cents": 0}
    seen: set[tuple[Any, ...]] = set()
    for row in rows:
        row_id = legacy_id(row, "id", "dq_bill")
        if row.get("recycled") == "1":
            counts["recycled_bills"] += 1
            issues.append(issue("recycled", "dq_bill", row_id, "recycled", 1, "excluded"))
            continue
        key = duplicate_key(row)
        if key in seen:
            counts["duplicate_excess"] += 1
            issues.append(issue("duplicate_excess", "dq_bill", row_id, None, None, "kept"))
        seen.add(key)
        kind = bill_kind(row.get("amount_type"), "dq_bill.amount_type")
        cents = amount_to_cents(row.get("amount"))
        occurred_on = parse_bill_date(row.get("date"))
        creator = str(row.get("creator"))
        if creator not in user_mapping:
            raise MigrationError(f"账单创建人未映射: {row_id} -> {creator}")
        if str(row.get("cid")) != couple_id:
            counts["bill_scope"] += 1
            issues.append(issue("bill_scope", "dq_bill", row_id, "cid", row.get("cid"), "mapped_to_shared_ledger"))
        category_id = resolve_category(row, row_id, kind, category_mapping, category_meta, issues, counts)
        note = clean_note(row.get("detail"), row_id, issues)
        if row.get("detail") is not None and (row.get("detail") or "").strip() in PLACEHOLDER_NOTES:
            counts["placeholder_notes"] += 1
        if occurred_on > reference_date:
            counts["future_bills"] += 1
            issues.append(issue("future_date", "dq_bill", row_id, "date", occurred_on, "kept_unchanged"))
        pay_channel = row.get("pay_channel")
        if pay_channel is not None and len(str(pay_channel)) > 10:
            raise MigrationError(f"账单支付渠道超过 10 字: {row_id}")
        bills.append({
            "id": stable_id("bills", row_id),
            "legacy_id": row_id,
            "ledger_id": LEDGER_ID,
            "creator_id": user_mapping[creator],
            "kind": kind,
            "category_id": category_id,
            "amount_cents": cents,
            "occurred_on": occurred_on,
            "note": note,
            "pay_channel": pay_channel,
            "source": "migration",
            "created_at": to_utc_timestamp(row.get("create_time"), "dq_bill.create_time"),
            "updated_at": to_utc_timestamp(row.get("update_time"), "dq_bill.update_time"),
        })
        counts["valid_bills"] += 1
        counts[f"{kind}_bills"] += 1
        amounts[f"{kind}_cents"] += cents
    return bills, counts, amounts


def resolve_category(row: dict[str, Any], row_id: str, kind: str, mapping: dict,
                     meta: dict, issues: list[dict], counts: dict) -> str:
    source_id = str(row.get("type"))
    category = meta.get(source_id)
    if category is None:
        counts["category_missing"] += 1
        issues.append(issue("category_missing", "dq_bill", row_id, "type", source_id, "fallback_to_other"))
    elif not category["scope_valid"]:
        counts["category_scope_fallback"] += 1
        issues.append(issue("category_scope_fallback", "dq_bill", row_id, "type", source_id, "fallback_to_other"))
    elif category["kind"] != kind:
        counts["category_kind_mismatch"] += 1
        issues.append(issue("category_kind_mismatch", "dq_bill", row_id, "type", source_id, "fallback_to_other"))
    else:
        return mapping[source_id]
    return OTHER_CATEGORY_IDS[kind]


def normalize_rows(source: dict[str, list[dict[str, Any]]], reference_date: str | None = None) -> dict[str, Any]:
    reference = parse_reference_date(reference_date)
    couples = source.get("dq_couple", [])
    if len(couples) != 1:
        raise MigrationError(f"dq_couple 必须且只能有一条共享账本记录，当前 {len(couples)} 条")
    couple = couples[0]
    couple_id = legacy_id(couple, "id", "dq_couple")
    couple_name = clean_name(couple.get("couple_name")) or "团子记账"
    issues: list[dict[str, Any]] = []
    users, members, user_mapping = normalize_users(source.get("dq_user", []), couple_id, issues)
    categories, category_mapping, category_meta = normalize_categories(source.get("dq_bill_type", []), couple_id, issues)
    bills, counts, amounts = normalize_bills(
        source.get("dq_bill", []), couple_id, user_mapping, category_mapping,
        category_meta, reference, issues,
    )
    counts.update({
        "source_categories": len(source.get("dq_bill_type", [])),
        "inactive_categories": sum(1 for row in source.get("dq_bill_type", []) if row.get("deleted") == "1"),
        "normalized_categories": len(categories),
        "merged_categories": sum(1 for item in issues if item["issue_type"] == "category_duplicate_merged"),
        "category_scope": sum(1 for item in issues if item["issue_type"] == "category_scope"),
    })
    return {
        "reference_date": reference,
        "ledger": {
            "id": LEDGER_ID,
            "legacy_id": couple_id,
            "name": couple_name,
            "created_at": to_utc_timestamp(couple.get("create_time"), "dq_couple.create_time"),
        },
        "users": users,
        "ledger_members": members,
        "identities": [],
        "categories": categories,
        "bills": bills,
        "mappings": {"users": user_mapping, "categories": category_mapping, "ledger": {couple_id: LEDGER_ID}},
        "counts": counts,
        "amounts": amounts,
        "issues": issues,
    }
