import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { execFileSync } from 'node:child_process';

const source = await readFile(new URL('../src/utils/transactionTimeline.ts', import.meta.url), 'utf8');
const moduleURL = `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(source, { mode: 'transform' })).toString('base64')}`;
const { groupTransactionsByDate } = await import(moduleURL);

test('timeline groups days newest first, preserves each day order, and leaves its input unchanged', () => {
  const rows = Object.freeze([
    Object.freeze({ id: 'older-first', date: '2026-12-02' }),
    Object.freeze({ id: 'today-first', date: '2026-12-04' }),
    Object.freeze({ id: 'yesterday', date: '2026-12-03' }),
    Object.freeze({ id: 'older-second', date: '2026-12-02' }),
    Object.freeze({ id: 'today-second', date: '2026-12-04' }),
    Object.freeze({ id: 'last-year', date: '2025-12-02' }),
  ]);
  const before = [...rows];
  const groups = groupTransactionsByDate(rows, new Date(2026, 11, 4, 12));

  assert.deepEqual(groups.map(({ date, title, transactions }) => ({ date, title, ids: transactions.map(tx => tx.id) })), [
    { date: '2026-12-04', title: 'Today', ids: ['today-first', 'today-second'] },
    { date: '2026-12-03', title: 'Yesterday', ids: ['yesterday'] },
    { date: '2026-12-02', title: '2 Dec', ids: ['older-first', 'older-second'] },
    { date: '2025-12-02', title: '2 Dec 2025', ids: ['last-year'] },
  ]);
  assert.deepEqual(rows, before);
  assert.equal(groups[0].transactions[0], rows[1], 'grouping retains the original transaction objects');
});

test('an empty expense list has no date headings', () => {
  assert.deepEqual(groupTransactionsByDate([], new Date(2026, 11, 4)), []);
});

test('Yesterday follows calendar boundaries across months, years, and leap days', () => {
  const cases = [
    [new Date(2026, 11, 1, 0, 5), '2026-11-30'],
    [new Date(2026, 0, 1, 0, 5), '2025-12-31'],
    [new Date(2028, 2, 1, 0, 5), '2028-02-29'],
    [new Date(2026, 2, 1, 0, 5), '2026-02-28'],
  ];
  for (const [now, date] of cases) {
    assert.equal(groupTransactionsByDate([{ date }], now)[0].title, 'Yesterday', date);
  }
});

test('local headings survive UTC date differences and daylight saving changes', () => {
  const script = `
    import assert from 'node:assert/strict';
    const { groupTransactionsByDate } = await import(${JSON.stringify(moduleURL)});
    assert.equal(new Date('2026-12-05T01:00:00Z').getDate(), 4, 'timezone fixture uses the previous local date');
    assert.deepEqual(groupTransactionsByDate([
      { date: '2026-12-04' }, { date: '2026-12-03' }
    ], new Date('2026-12-05T01:00:00Z')).map(group => group.title), ['Today', 'Yesterday']);
    for (const [now, yesterday] of [
      ['2026-03-09T00:30:00-04:00', '2026-03-08'],
      ['2026-11-01T23:30:00-05:00', '2026-10-31']
    ]) {
      assert.equal(groupTransactionsByDate([{ date: yesterday }], new Date(now))[0].title, 'Yesterday', now);
    }
  `;
  execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    env: { ...process.env, TZ: 'America/New_York' },
    stdio: 'pipe',
  });
});
