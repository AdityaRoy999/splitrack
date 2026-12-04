import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { execFileSync } from 'node:child_process';

const asModule = source => `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(source, { mode: 'transform' })).toString('base64')}`;
const datesURL = asModule(await readFile(new URL('../src/utils/transactionTimeline.ts', import.meta.url), 'utf8'));
const source = (await readFile(new URL('../src/utils/spendingTimeline.ts', import.meta.url), 'utf8')).replace("'./transactionTimeline'", JSON.stringify(datesURL));
const moduleURL = asModule(source);
const { buildSpendingTimeline, buildVerticalDune } = await import(moduleURL);
const now = new Date(2026, 11, 4, 12);
const tx = (date, amount, type = 'expense', extra = {}) => ({ date, amount, type, ...extra });

test('the rolling window counts expense outflows only and preserves original transactions', () => {
  const todayExpense = Object.freeze(tx('2026-12-04', -90));
  const income = Object.freeze(tx('2026-12-04', 1000, 'income'));
  const oldest = Object.freeze(tx('2026-11-28', -10));
  const items = Object.freeze([
    todayExpense, income, tx('2026-12-04', -100, 'settlement'), tx('2026-12-04', -70, 'transfer'),
    tx('2026-12-04', 30), oldest, tx('2026-11-27', -999), tx('2026-12-05', -999),
    tx('2026-12-04', -500, 'expense', { deletedAt: '2026-12-04T12:00:00Z' }),
    tx('2026-02-30', -999), tx('invalid', -999),
  ]);
  const result = buildSpendingTimeline(items, '1W', now);
  assert.equal(result.startDate, '2026-11-28');
  assert.equal(result.endDate, '2026-12-04');
  assert.equal(result.entryCount, 6);
  assert.equal(result.totalSpend, 100);
  assert.equal(result.maxDailySpend, 90);
  assert.equal(result.sections[0].transactions[0], todayExpense);
  assert.equal(result.sections[0].transactions[1], income);
  assert.deepEqual(result.sections.map(section => [section.kind, section.dayCount, section.spend]), [
    ['day', 1, 90], ['gap', 5, 0], ['day', 1, 10],
  ]);
});

test('income-only days and missing runs stay on the zero baseline', () => {
  const result = buildSpendingTimeline([tx('2026-12-03', 50, 'income')], '1W', now);
  assert.equal(result.totalSpend, 0);
  assert.deepEqual(result.sections.map(section => [section.kind, section.title, section.spend]), [
    ['gap', 'No entries', 0], ['day', 'Yesterday', 0], ['gap', '5 days without entries', 0],
  ]);
  const empty = buildSpendingTimeline([], '1Y', now);
  assert.equal(empty.entryCount, 0);
  assert.equal(empty.sections.length, 1);
  assert.equal(empty.sections[0].dayCount, 365);
});

test('each range includes the advertised number of local calendar days', () => {
  for (const [period, days] of [['1W', 7], ['1M', 30], ['3M', 90], ['1Y', 365]]) {
    const result = buildSpendingTimeline([], period, new Date(2028, 2, 1, 0, 5));
    assert.equal(result.sections.reduce((sum, section) => sum + section.dayCount, 0), days);
    assert.equal(result.endDate, '2028-03-01');
  }
});

test('custom ranges include both endpoints and preserve real Today and Yesterday labels', () => {
  const result = buildSpendingTimeline([
    tx('2026-12-01', -999), tx('2026-12-02', -20), tx('2026-12-03', -30),
    tx('2026-12-04', -40), tx('2026-12-05', -50), tx('2026-12-06', -999),
  ], '1W', now, { startDate: '2026-12-02', endDate: '2026-12-05' });
  assert.equal(result.dayCount, 4);
  assert.equal(result.totalSpend, 140);
  assert.equal(result.entryCount, 4);
  assert.equal(result.startDate, '2026-12-02');
  assert.equal(result.endDate, '2026-12-05');
  assert.deepEqual(result.sections.map(section => section.title), ['5 Dec', 'Today', 'Yesterday', '2 Dec']);
  const past = buildSpendingTimeline([tx('2025-01-01', -5)], '1Y', now, { startDate: '2025-01-01', endDate: '2025-01-01' });
  assert.equal(past.dayCount, 1);
  assert.equal(past.sections.length, 1);
  assert.equal(past.sections[0].title, '1 Jan 2025');
  const future = buildSpendingTimeline([tx('2027-01-01', -7)], '1W', now, { startDate: '2027-01-01', endDate: '2027-01-01' });
  assert.equal(future.totalSpend, 7);
  assert.equal(future.sections[0].title, '1 Jan 2027');
});

test('invalid, impossible, and reversed custom ranges are rejected', () => {
  for (const range of [
    { startDate: '2026-12-05', endDate: '2026-12-04' },
    { startDate: '2026-02-29', endDate: '2026-03-01' },
    { startDate: '2028-02-29', endDate: '2028-02-30' },
    { startDate: '2026-13-01', endDate: '2027-01-01' },
    { startDate: '2026-12-1', endDate: '2026-12-04' },
    { startDate: '', endDate: '2026-12-04' },
    { startDate: 'invalid', endDate: '2026-12-04' },
  ]) assert.throws(() => buildSpendingTimeline([], '1W', now, range), RangeError);
});

test('sparse custom spans compress their gaps without visiting every calendar day', () => {
  const result = buildSpendingTimeline([tx('2028-02-29', -12), tx('2028-03-02', -30)], '1W', now, {
    startDate: '2028-02-28', endDate: '2028-03-03',
  });
  assert.equal(result.dayCount, 5);
  assert.deepEqual(result.sections.map(section => [section.kind, section.date, section.dayCount]), [
    ['gap', '2028-03-03', 1], ['day', '2028-03-02', 1], ['gap', '2028-03-01', 1],
    ['day', '2028-02-29', 1], ['gap', '2028-02-28', 1],
  ]);
  const emptyDay = buildSpendingTimeline([], '1W', now, { startDate: '2028-02-29', endDate: '2028-02-29' });
  assert.equal(emptyDay.dayCount, 1);
  assert.equal(emptyDay.sections[0].dayCount, 1);
  const millennia = buildSpendingTimeline([tx('0000-01-01', -1), tx('9999-12-31', -2)], '1W', now, {
    startDate: '0000-01-01', endDate: '9999-12-31',
  });
  assert.equal(millennia.dayCount, 3652425);
  assert.equal(millennia.sections.length, 3);
  assert.equal(millennia.sections[1].kind, 'gap');
  assert.equal(millennia.sections[1].dayCount, 3652423);
});

test('vertical dune amplitudes are proportional and control points do not invent spend peaks', () => {
  const curve = buildVerticalDune([
    { key: 'small', spend: 25, y: 60 },
    { key: 'large', spend: 100, y: 180 },
    { key: 'zero', spend: 0, y: 250 },
  ], 122, 300);
  assert.equal(curve.baseline, 10);
  assert.deepEqual(curve.points.map(point => [point.x, point.y]), [[35, 60], [110, 180], [10, 250]]);
  assert.match(curve.path, /^M 10 0 C 10 30, 35 30, 35 60/);
  assert.match(curve.fill, /L 10 0 Z$/);
  assert.ok(!curve.path.includes('NaN'));
  assert.ok(curve.points.every(point => point.x >= 10 && point.x <= 110));
  const zero = buildVerticalDune([{ key: 'none', spend: 0, y: 50 }], 100, 100);
  assert.equal(zero.points[0].x, zero.baseline);
  const nonfinite = buildVerticalDune([
    { key: 'valid', spend: 100, y: 20 },
    { key: 'nan', spend: NaN, y: 40 },
    { key: 'infinite', spend: Infinity, y: 60 },
    { key: 'negative-infinite', spend: -Infinity, y: 80 },
  ], 100, 100);
  assert.deepEqual(nonfinite.points.slice(1).map(point => point.x), [10, 10, 10]);
  assert.ok(!/NaN|Infinity/.test(nonfinite.path));
  assert.equal(buildVerticalDune([], 100, 100).path, '');
});

test('calendar ranges survive UTC offsets and daylight saving boundaries', () => {
  const script = `
    import assert from 'node:assert/strict';
    const { buildSpendingTimeline } = await import(${JSON.stringify(moduleURL)});
    const spring = buildSpendingTimeline([], '1W', new Date('2026-03-09T00:30:00-04:00'));
    assert.equal(spring.startDate, '2026-03-03');
    assert.equal(spring.endDate, '2026-03-09');
    const fall = buildSpendingTimeline([], '1W', new Date('2026-11-01T23:30:00-05:00'));
    assert.equal(fall.startDate, '2026-10-26');
    assert.equal(fall.endDate, '2026-11-01');
    const utc = buildSpendingTimeline([{ date: '2026-12-04', type: 'expense', amount: -20 }], '1W', new Date('2026-12-05T01:00:00Z'));
    assert.equal(utc.endDate, '2026-12-04');
    assert.equal(utc.sections[0].title, 'Today');
    const springRange = buildSpendingTimeline([], '1W', new Date('2026-03-09T00:30:00-04:00'), { startDate: '2026-03-07', endDate: '2026-03-09' });
    assert.equal(springRange.dayCount, 3);
    assert.equal(springRange.sections[0].dayCount, 3);
    const fallRange = buildSpendingTimeline([], '1W', new Date('2026-11-01T23:30:00-05:00'), { startDate: '2026-10-31', endDate: '2026-11-02' });
    assert.equal(fallRange.dayCount, 3);
    const selected = buildSpendingTimeline([{ date: '2026-12-04', type: 'expense', amount: -20 }], '1W', new Date('2026-12-05T01:00:00Z'), { startDate: '2026-12-03', endDate: '2026-12-05' });
    assert.equal(selected.sections[1].title, 'Today');
    assert.equal(selected.dayCount, 3);
  `;
  execFileSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, TZ: 'America/New_York' }, stdio: 'pipe' });
});
