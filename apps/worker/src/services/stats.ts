import type {
  BillKind,
  CategoryBillDetail,
  CategoryBillsQuery,
  CategoryStat,
  CompareValue,
  Database,
  DateRange,
  ManualCompare,
  ManualCompareQuery,
  MonthCompare,
  MonthCompareQuery,
  PeriodCompare,
  PeriodCompareQuery,
  PeriodMetric,
  Principal,
  TrendPoint,
  TrendQuery,
} from '@tuanzi/shared';
import { isIsoDate, todayInShanghai } from '@tuanzi/shared';
import { HttpError } from '../http/errors';
import { StatsRepository } from '../repositories/stats';

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const GRANULARITIES = ['day', 'month', 'year'] as const;

type Totals = { income: number; expense: number };

function ledgerIdFor(principal: Principal): string {
  const ledgerId = principal.ledgerIds[0];
  if (!ledgerId) throw new HttpError('FORBIDDEN', '当前用户不属于任何账本');
  return ledgerId;
}

function requireKind(kind: BillKind): void {
  if (kind !== 'expense' && kind !== 'income') throw new HttpError('VALIDATION_ERROR', '收支方向不合法');
}

function daysInMonth(year: number, month: number): number {
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  if (month === 2) return leapYear ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function monthRange(month: string): DateRange {
  if (!MONTH_PATTERN.test(month)) throw new HttpError('VALIDATION_ERROR', '月份格式不合法');
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5, 7));
  const end = `${month}-${String(daysInMonth(year, monthNumber)).padStart(2, '0')}`;
  return { start: `${month}-01`, end };
}

function yearRange(year: string): DateRange {
  if (!/^\d{4}$/.test(year)) throw new HttpError('VALIDATION_ERROR', '年份格式不合法');
  return { start: `${year}-01-01`, end: `${year}-12-31` };
}

function requireDateRange(startDate: string, endDate: string): DateRange {
  if (!isIsoDate(startDate) || !isIsoDate(endDate) || startDate > endDate) {
    throw new HttpError('VALIDATION_ERROR', '日期区间不合法');
  }
  const earliest = new Date(`${endDate}T00:00:00.000Z`);
  earliest.setUTCFullYear(earliest.getUTCFullYear() - 5);
  if (startDate < earliest.toISOString().slice(0, 10)) {
    throw new HttpError('VALIDATION_ERROR', '日期区间不能超过五年');
  }
  return { start: startDate, end: endDate };
}

function addDays(value: string, amount: number): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function nextMonth(value: string): string {
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  return month === 12
    ? `${String(year + 1).padStart(4, '0')}-01`
    : `${value.slice(0, 4)}-${String(month + 1).padStart(2, '0')}`;
}

function previousMonth(value: string): string {
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  return month === 1
    ? `${year - 1}-12`
    : `${value.slice(0, 4)}-${String(month - 1).padStart(2, '0')}`;
}

function bucketKeys(range: DateRange, granularity: TrendQuery['granularity']): string[] {
  const keys: string[] = [];
  if (granularity === 'day') {
    for (let cursor = range.start; cursor <= range.end; cursor = addDays(cursor, 1)) keys.push(cursor);
    return keys;
  }

  const end = range.end.slice(0, granularity === 'month' ? 7 : 4);
  let cursor = range.start.slice(0, granularity === 'month' ? 7 : 4);
  while (cursor <= end) {
    keys.push(cursor);
    cursor = granularity === 'month'
      ? nextMonth(cursor)
      : String(Number(cursor) + 1).padStart(4, '0');
  }
  return keys;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function allocatePercentages(amounts: number[], total: number): number[] {
  const exact = amounts.map((amount) => amount / total * 10000);
  const allocated = exact.map(Math.floor);
  let remaining = 10000 - allocated.reduce((sum, value) => sum + value, 0);
  const order = exact
    .map((value, index) => ({ index, remainder: value - (allocated[index] ?? 0) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const item of order) {
    if (remaining <= 0) break;
    const current = allocated[item.index];
    if (current === undefined) continue;
    allocated[item.index] = current + 1;
    remaining -= 1;
  }
  return allocated.map((value) => value / 100);
}

function compareValue(a: number, b: number): CompareValue {
  return {
    a,
    b,
    difference: a - b,
    higher: a > b ? 'a' : (b > a ? 'b' : 'tie'),
    percentage: b === 0 ? null : round2((a - b) / b * 100),
  };
}

function periodMetric(current: number, previous: number): PeriodMetric {
  return {
    current,
    previous,
    difference: current - previous,
    higher: current > previous ? 'current' : (previous > current ? 'previous' : 'tie'),
    percentage: previous === 0 ? null : round2((current - previous) / previous * 100),
  };
}

function readTotals(row: { income_cents: number | null; expense_cents: number | null } | null): Totals {
  return {
    income: Number(row?.income_cents ?? 0),
    expense: Number(row?.expense_cents ?? 0),
  };
}

function periodRanges(granularity: PeriodCompareQuery['granularity'], today: string) {
  if (granularity === 'month') {
    const currentPeriod = today.slice(0, 7);
    const previousPeriod = previousMonth(currentPeriod);
    const previousEnd = monthRange(previousPeriod).end;
    const day = Math.min(Number(today.slice(8, 10)), Number(previousEnd.slice(8, 10)));
    return {
      currentPeriod,
      previousPeriod,
      currentRange: { start: `${currentPeriod}-01`, end: today },
      previousRange: { start: `${previousPeriod}-01`, end: `${previousPeriod}-${String(day).padStart(2, '0')}` },
    };
  }

  const currentPeriod = today.slice(0, 4);
  const previousPeriod = String(Number(currentPeriod) - 1).padStart(4, '0');
  const month = Number(today.slice(5, 7));
  const day = Math.min(Number(today.slice(8, 10)), daysInMonth(Number(previousPeriod), month));
  return {
    currentPeriod,
    previousPeriod,
    currentRange: { start: `${currentPeriod}-01-01`, end: today },
    previousRange: {
      start: `${previousPeriod}-01-01`,
      end: `${previousPeriod}-${today.slice(5, 7)}-${String(day).padStart(2, '0')}`,
    },
  };
}

export class StatsService {
  private readonly repository: StatsRepository;

  constructor(private readonly database: Database) {
    this.repository = new StatsRepository(database);
  }

  async trend(principal: Principal, query: TrendQuery): Promise<TrendPoint[]> {
    if (!GRANULARITIES.includes(query.granularity)) throw new HttpError('VALIDATION_ERROR', '趋势粒度不合法');
    if (query.kind) requireKind(query.kind);
    const range = requireDateRange(query.startDate, query.endDate);
    const bucketLength = query.granularity === 'day' ? 10 : (query.granularity === 'month' ? 7 : 4);
    const repositoryQuery: {
      startDate: string;
      endDate: string;
      kind?: BillKind;
      bucketLength: number;
    } = { startDate: range.start, endDate: range.end, bucketLength };
    if (query.kind) repositoryQuery.kind = query.kind;

    const rows = await this.repository.trend(ledgerIdFor(principal), repositoryQuery);
    const byBucket = new Map(rows.map((row) => [row.bucket, row]));
    return bucketKeys(range, query.granularity).map((date) => {
      const row = byBucket.get(date);
      const incomeCents = Number(row?.income_cents ?? 0);
      const expenseCents = Number(row?.expense_cents ?? 0);
      return { date, incomeCents, expenseCents, balanceCents: incomeCents - expenseCents };
    });
  }

  async categories(principal: Principal, query: {
    startDate: string;
    endDate: string;
    kind: BillKind;
  }): Promise<CategoryStat[]> {
    requireKind(query.kind);
    const range = requireDateRange(query.startDate, query.endDate);
    const rows = await this.repository.categoryStats(ledgerIdFor(principal), range, query.kind);
    const total = rows.reduce((sum, row) => sum + row.amountCents, 0);
    if (total === 0) return [];
    const percentages = allocatePercentages(rows.map((row) => row.amountCents), total);
    return rows.map((row, index) => ({
      category: row.category,
      amountCents: row.amountCents,
      percentage: percentages[index] ?? 0,
    }));
  }

  private async compareRanges(
    principal: Principal,
    kind: BillKind,
    ranges: { a: DateRange; b: DateRange },
  ): Promise<Pick<ManualCompare, 'totals' | 'categories'>> {
    const ledgerId = ledgerIdFor(principal);
    const [totalsA, totalsB, categoryRows] = await Promise.all([
      this.repository.totalsForRange(ledgerId, ranges.a),
      this.repository.totalsForRange(ledgerId, ranges.b),
      this.repository.compareCategories(ledgerId, kind, ranges),
    ]);
    const a = readTotals(totalsA);
    const b = readTotals(totalsB);
    return {
      totals: {
        income: compareValue(a.income, b.income),
        expense: compareValue(a.expense, b.expense),
        balance: compareValue(a.income - a.expense, b.income - b.expense),
      },
      categories: categoryRows.map((row) => ({
        category: row.category,
        value: compareValue(row.aCents, row.bCents),
      })),
    };
  }

  async categoryBills(principal: Principal, query: CategoryBillsQuery): Promise<CategoryBillDetail[]> {
    requireKind(query.kind);
    const range = requireDateRange(query.startDate, query.endDate);
    const rows = await this.repository.categoryBills(
      ledgerIdFor(principal),
      range,
      query.kind,
      query.categoryId,
    );
    return rows.map((row) => ({
      id: row.id,
      occurredOn: row.occurred_on,
      amountCents: Number(row.amount_cents),
      note: row.note,
    }));
  }

  async compare(principal: Principal, query: MonthCompareQuery): Promise<MonthCompare> {
    requireKind(query.kind);
    if (query.monthA === query.monthB) throw new HttpError('VALIDATION_ERROR', '不能比较相同月份');
    const compared = await this.compareRanges(principal, query.kind, {
      a: monthRange(query.monthA),
      b: monthRange(query.monthB),
    });
    return { monthA: query.monthA, monthB: query.monthB, kind: query.kind, ...compared };
  }

  async comparePeriods(principal: Principal, query: ManualCompareQuery): Promise<ManualCompare> {
    requireKind(query.kind);
    if (query.periodA === query.periodB) throw new HttpError('VALIDATION_ERROR', '不能比较相同期间');
    const toRange = query.granularity === 'month' ? monthRange : yearRange;
    const compared = await this.compareRanges(principal, query.kind, {
      a: toRange(query.periodA),
      b: toRange(query.periodB),
    });
    return {
      granularity: query.granularity,
      periodA: query.periodA,
      periodB: query.periodB,
      kind: query.kind,
      ...compared,
    };
  }

  async periodCompare(principal: Principal, query: PeriodCompareQuery): Promise<PeriodCompare> {
    if (query.granularity !== 'month' && query.granularity !== 'year') {
      throw new HttpError('VALIDATION_ERROR', '对比粒度不合法');
    }
    const periods = periodRanges(query.granularity, todayInShanghai());
    const ledgerId = ledgerIdFor(principal);
    const [currentRow, previousRow] = await Promise.all([
      this.repository.totalsForRange(ledgerId, periods.currentRange),
      this.repository.totalsForRange(ledgerId, periods.previousRange),
    ]);
    const current = readTotals(currentRow);
    const previous = readTotals(previousRow);
    return {
      granularity: query.granularity,
      ...periods,
      totals: {
        income: periodMetric(current.income, previous.income),
        expense: periodMetric(current.expense, previous.expense),
        balance: periodMetric(current.income - current.expense, previous.income - previous.expense),
      },
    };
  }
}
