export function formatMoney(cents: number): string {
  return `¥${(cents / 100).toFixed(2)}`;
}

export function formatShortDate(value: string): string {
  return value.slice(5).replace('-', '月') + '日';
}

export function lastDaysRange(days: number, today: string): { startDate: string; endDate: string } {
  const end = new Date(`${today}T00:00:00.000Z`);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - Math.max(days - 1, 0));
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: today,
  };
}

export function thisYearRange(today: string): { startDate: string; endDate: string } {
  return { startDate: `${today.slice(0, 4)}-01-01`, endDate: today };
}
