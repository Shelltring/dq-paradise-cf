import type { DashboardSummary, Database, DateRange, Principal } from '@tuanzi/shared';
import { todayInShanghai } from '@tuanzi/shared';
import { HttpError } from '../http/errors';
import { BillRepository } from '../repositories/bills';
import { StatsRepository } from '../repositories/stats';
import { StatsService } from './stats';

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function ledgerIdFor(principal: Principal): string {
  const ledgerId = principal.ledgerIds[0];
  if (!ledgerId) throw new HttpError('FORBIDDEN', '当前用户不属于任何账本');
  return ledgerId;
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
  return {
    start: `${month}-01`,
    end: `${month}-${String(daysInMonth(year, monthNumber)).padStart(2, '0')}`,
  };
}

function addDays(value: string, amount: number): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export class DashboardService {
  private readonly statsRepository: StatsRepository;
  private readonly statsService: StatsService;
  private readonly billRepository: BillRepository;

  constructor(database: Database) {
    this.statsRepository = new StatsRepository(database);
    this.statsService = new StatsService(database);
    this.billRepository = new BillRepository(database);
  }

  async get(principal: Principal, month = todayInShanghai().slice(0, 7)): Promise<DashboardSummary> {
    const range = monthRange(month);
    const ledgerId = ledgerIdFor(principal);
    const [totals, recent] = await Promise.all([
      this.statsRepository.totalsForRange(ledgerId, range),
      this.billRepository.list(ledgerId, { month, page: 1, pageSize: 5 }),
    ]);
    const incomeCents = Number(totals?.income_cents ?? 0);
    const expenseCents = Number(totals?.expense_cents ?? 0);
    const today = todayInShanghai();
    const trendEnd = month === today.slice(0, 7) ? today : range.end;
    const trend = await this.statsService.trend(principal, {
      granularity: 'day',
      startDate: addDays(trendEnd, -6),
      endDate: trendEnd,
    });
    return {
      month,
      incomeCents,
      expenseCents,
      balanceCents: incomeCents - expenseCents,
      trend,
      recentBills: recent.items,
    };
  }
}
