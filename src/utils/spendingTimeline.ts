import { groupTransactionsByDate } from './transactionTimeline';

export type SpendingPeriod = '1W' | '1M' | '3M' | '1Y';
export const SPENDING_PERIOD_DAYS: Record<SpendingPeriod, number> = { '1W': 7, '1M': 30, '3M': 90, '1Y': 365 };
export interface SpendingDateRange { startDate: string; endDate: string }

interface TimelineTransaction {
  date: string;
  type: string;
  amount: number;
  deletedAt?: string;
}

export interface SpendingTimelineSection<T> {
  key: string;
  date: string;
  title: string;
  kind: 'day' | 'gap';
  dayCount: number;
  transactions: T[];
  spend: number;
}

function dateKey(date: Date): string {
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function localDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  date.setHours(12, 0, 0, 0);
  date.setFullYear(year, month - 1, day);
  return date;
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return dateKey(localDate(value)) === value;
}

// Compare calendar dates independently of the elapsed hours across a DST change.
function calendarDayNumber(value: string): number {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getTime() / 86400000;
}

function previousDate(value: string): string {
  const date = localDate(value);
  date.setDate(date.getDate() - 1);
  return dateKey(date);
}

/** An inclusive calendar window; work scales with recorded days, not an empty date span. */
export function buildSpendingTimeline<T extends TimelineTransaction>(
  transactions: readonly T[],
  period: SpendingPeriod,
  now = new Date(),
  range?: SpendingDateRange,
) {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const start = new Date(end);
  start.setDate(start.getDate() - SPENDING_PERIOD_DAYS[period] + 1);
  const startDate = range?.startDate ?? dateKey(start), endDate = range?.endDate ?? dateKey(end);
  if (!validDate(startDate) || !validDate(endDate) || startDate > endDate) {
    throw new RangeError('The timeline range must contain valid dates with the start on or before the end.');
  }
  const startDay = calendarDayNumber(startDate), endDay = calendarDayNumber(endDate);
  const entries = transactions.filter(tx => !tx.deletedAt && validDate(tx.date) && tx.date >= startDate && tx.date <= endDate);
  const grouped = groupTransactionsByDate(entries, now);
  const sections: SpendingTimelineSection<T>[] = [];
  let totalSpend = 0, maxDailySpend = 0;
  let cursorDate = endDate, cursorDay = endDay;
  const appendGap = (date: string, dayCount: number) => {
    if (dayCount > 0) sections.push({
      key: `gap-${date}`, date, title: dayCount === 1 ? 'No entries' : `${dayCount} days without entries`,
      kind: 'gap', dayCount, transactions: [], spend: 0,
    });
  };

  for (const group of grouped) {
    const groupDay = calendarDayNumber(group.date);
    appendGap(cursorDate, cursorDay - groupDay);
    const spend = group.transactions.reduce((sum, tx) => sum + (tx.type === 'expense' && Number.isFinite(tx.amount) && tx.amount < 0 ? -tx.amount : 0), 0);
    totalSpend += spend;
    maxDailySpend = Math.max(maxDailySpend, spend);
    sections.push({ key: group.date, date: group.date, title: group.title, kind: 'day', dayCount: 1, transactions: group.transactions, spend });
    cursorDate = previousDate(group.date);
    cursorDay = groupDay - 1;
  }
  appendGap(cursorDate, cursorDay - startDay + 1);
  return { sections, startDate, endDate, dayCount: endDay - startDay + 1, totalSpend, maxDailySpend, entryCount: entries.length };
}

export interface DuneSample { key: string; spend: number; y: number }
export interface DunePoint extends DuneSample { x: number }

/** Vertical Bézier segments stay within their endpoints, so spend never overshoots. */
export function buildVerticalDune(samples: readonly DuneSample[], width: number, height: number) {
  const baseline = 10;
  const usableWidth = Math.max(0, width - baseline - 12);
  const maxSpend = Math.max(0, ...samples.map(point => Number.isFinite(point.spend) ? point.spend : 0));
  const points: DunePoint[] = samples.map(point => ({
    ...point,
    x: baseline + (maxSpend > 0 && Number.isFinite(point.spend) ? Math.max(0, point.spend) / maxSpend * usableWidth : 0),
    y: Math.max(0, Math.min(height, point.y)),
  }));
  if (!points.length || width <= 0 || height <= 0) return { path: '', fill: '', points, baseline };
  const anchors = [{ x: baseline, y: 0 }, ...points, { x: baseline, y: height }];
  let path = `M ${baseline} 0`;
  for (let index = 1; index < anchors.length; index++) {
    const previous = anchors[index - 1], current = anchors[index];
    const midY = (previous.y + current.y) / 2;
    path += ` C ${previous.x} ${midY}, ${current.x} ${midY}, ${current.x} ${current.y}`;
  }
  return { path, fill: `${path} L ${baseline} 0 Z`, points, baseline };
}
