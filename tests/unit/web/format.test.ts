import { describe, expect, it } from 'vitest';
import { formatMoney, lastDaysRange, thisYearRange } from '../../../apps/web/src/features/bills/format';

describe('money formatting', () => {
  it('keeps two decimals without thousands separators', () => {
    expect(formatMoney(88682275)).toBe('¥886822.75');
    expect(formatMoney(1234)).toBe('¥12.34');
  });
});

describe('date range shortcuts', () => {
  it('builds year-to-date and trailing-year ranges', () => {
    expect(thisYearRange('2026-12-03')).toEqual({ startDate: '2026-01-01', endDate: '2026-12-03' });
    expect(lastDaysRange(365, '2026-12-03')).toEqual({ startDate: '2025-12-04', endDate: '2026-12-03' });
  });
});
