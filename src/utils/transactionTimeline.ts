const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Group by the recorded calendar date, preserving transaction order within each day. */
export function groupTransactionsByDate<T extends { date: string }>(
  transactions: readonly T[],
  now = new Date(),
): { date: string; title: string; transactions: T[] }[] {
  const today = localDateKey(now);
  const yesterdayDate = new Date(now);
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = localDateKey(yesterdayDate);
  const groups = new Map<string, T[]>();

  for (const transaction of transactions) {
    const entries = groups.get(transaction.date);
    if (entries) entries.push(transaction);
    else groups.set(transaction.date, [transaction]);
  }

  return [...groups.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, entries]) => {
      const [year, month, day] = date.split('-').map(Number);
      const monthLabel = SHORT_MONTHS[month - 1];
      const dateLabel = monthLabel && day
        ? `${day} ${monthLabel}${year !== now.getFullYear() ? ` ${year}` : ''}`
        : date;
      return {
        date,
        title: date === today ? 'Today' : date === yesterday ? 'Yesterday' : dateLabel,
        transactions: entries,
      };
    });
}
