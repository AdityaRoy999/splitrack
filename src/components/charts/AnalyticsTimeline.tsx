import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { CardReceiveIcon } from '@solar-icons/react-native/bold/card-receive';
import { CheckCircleIcon } from '@solar-icons/react-native/bold/check-circle';
import { CalendarDateIcon } from '@solar-icons/react-native/bold/calendar-date';
import { renderSolarIcon } from '../../constants/solarIconsCatalog';
import { useAsyncAction, FormError } from '../../hooks/useAsyncAction';
import { useSplitTrack } from '../../store/SplitTrackStore';
import { useLiquidGlass } from '../../theme/LiquidGlassContext';
import { buildSpendingTimeline, buildVerticalDune, SPENDING_PERIOD_DAYS, type SpendingDateRange, type SpendingPeriod } from '../../utils/spendingTimeline';
import { CalendarDatePickerModal, formatDisplayDate } from '../common/CalendarDatePickerModal';
import { JellyRadio } from '../common/JellyRadio';
import { AnimatedPressable } from '../common/MotionPrimitives';
import { GlassCard } from '../glass/GlassCard';
import { useTransactionActions } from '../transactions/TransactionActions';

const PERIODS = [
  { value: '1W', label: '1W', accessibilityLabel: 'Last 7 days' },
  { value: '1M', label: '1M', accessibilityLabel: 'Last 30 days' },
  { value: '3M', label: '3M', accessibilityLabel: 'Last 90 days' },
  { value: '1Y', label: '1Y', accessibilityLabel: 'Last 365 days' },
];
type SectionBox = { y: number; height: number };
const DAY_SECTION_GAP = 12;

export function AnalyticsTimeline() {
  const { transactions, categories, hasMoreTransactions, loadMoreTransactions } = useSplitTrack();
  const { palette, themeMode, formatAmount, hideAmounts } = useLiquidGlass();
  const actions = useTransactionActions();
  const loading = useAsyncAction();
  const [period, setPeriod] = useState<SpendingPeriod>('1W');
  const [customRange, setCustomRange] = useState<SpendingDateRange | null>(null);
  const [showCalendar, setShowCalendar] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [bodyWidth, setBodyWidth] = useState(320);
  const [controlsWidth, setControlsWidth] = useState(320);
  const [sectionBoxes, setSectionBoxes] = useState<Record<string, SectionBox>>({});
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  // A local day dependency keeps relative headings current when the screen rerenders after midnight.
  const timeline = useMemo(() => buildSpendingTimeline(transactions, period, new Date(`${today}T12:00:00`), customRange ?? undefined), [transactions, period, today, customRange]);
  const rangeKey = `${timeline.startDate}-${timeline.endDate}`;
  const rangeLabel = customRange
    ? customRange.startDate === customRange.endDate
      ? formatDisplayDate(customRange.startDate, true)
      : `${formatDisplayDate(customRange.startDate, true)} – ${formatDisplayDate(customRange.endDate, true)}`
    : `Last ${SPENDING_PERIOD_DAYS[period]} days`;
  const markedDates = useMemo(() => transactions.filter(tx => !tx.deletedAt).map(tx => tx.date), [transactions]);
  const graphWidth = Math.min(120, Math.max(64, bodyWidth * 0.24));
  const gap = 12;
  const dark = themeMode === 'dark';
  const accent = palette.warning;
  const activeDay = timeline.sections.find(section => section.kind === 'day' && section.date === selectedDate)
    ?? timeline.sections.find(section => section.kind === 'day');
  const positionedSections: { section: typeof timeline.sections[number]; box: SectionBox }[] = [];
  for (const section of timeline.sections) {
    const previous = positionedSections[positionedSections.length - 1];
    const measured = sectionBoxes[`${rangeKey}-${section.key}`];
    const box = measured ?? { y: previous ? previous.box.y + previous.box.height : 0, height: section.kind === 'gap' ? 64 : 72 + section.transactions.length * 72 + DAY_SECTION_GAP };
    positionedSections.push({ section, box });
  }
  const lastSection = positionedSections[positionedSections.length - 1];
  const graphHeight = Math.max(1, lastSection ? lastSection.box.y + lastSection.box.height : 0);
  const dune = buildVerticalDune(positionedSections.map(({ section, box }) => ({
    key: section.key,
    spend: hideAmounts ? 0 : section.spend,
    y: box.y + (box.height - (section.kind === 'day' ? DAY_SECTION_GAP : 0)) / 2,
  })), graphWidth, graphHeight);
  const selectedPoint = dune.points.find(point => point.key === activeDay?.key);
  const measureSection = (key: string, event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    setSectionBoxes(previous => {
      const current = previous[key];
      if (current && Math.abs(current.y - y) < 0.5 && Math.abs(current.height - height) < 0.5) return previous;
      return { ...previous, [key]: { y, height } };
    });
  };

  return <View>
    <GlassCard style={styles.card}>
    <View style={styles.summary}>
      <View style={styles.summaryMain}>
        <Text style={[styles.caption, { color: palette.textSecondary }]}>Total spent</Text>
        <Text style={[styles.total, { color: palette.textPrimary }]}>{formatAmount(timeline.totalSpend)}</Text>
        <Text style={[styles.periodLabel, { color: palette.textSecondary }]}>{rangeLabel}{hasMoreTransactions ? ' · loaded entries' : ''}</Text>
      </View>
      <View style={styles.summarySelection} accessibilityLiveRegion="polite">
        <Text style={[styles.selectionDate, { color: palette.textSecondary }]}>{activeDay?.title ?? 'Daily spend'}</Text>
        <Text style={[styles.selectionAmount, { color: palette.textPrimary }]}>{formatAmount(activeDay?.spend ?? 0)}</Text>
      </View>
    </View>

    <View style={styles.periodControls} onLayout={event => setControlsWidth(event.nativeEvent.layout.width)}>
      <JellyRadio items={PERIODS} value={customRange ? 'custom' : period}
        onChange={value => { setPeriod(value as SpendingPeriod); setCustomRange(null); setSelectedDate(null); setSectionBoxes({}); }}
        style={styles.periods} scrollable={controlsWidth < 300} size="lg" noWrap gap={6} radius={999} presentation="chips" chipColor={dark ? '#1C1C22' : '#F3F4F6'}
        fadeColor={palette.cardSolid} activeColor={dark ? '#F4F4F5' : '#18181B'} textColor={palette.textSecondary} activeTextColor={dark ? '#18181B' : '#FFFFFF'} />
      <AnimatedPressable nativeGlass onPress={() => setShowCalendar(true)}
        accessibilityLabel="Open timeline date range calendar"
        accessibilityState={{ selected: customRange !== null }}
        scaleTo={0.92} style={styles.calendarButtonWrap}
        contentStyle={[styles.calendarButton, { backgroundColor: customRange ? palette.accent : (dark ? '#1C1C22' : '#F3F4F6') }]}>
        <CalendarDateIcon size={20} color={customRange ? palette.background : palette.textPrimary} />
      </AnimatedPressable>
    </View>
    <Text style={[styles.explanation, { color: palette.textSecondary }]}>
      {hideAmounts ? 'Amounts and graph values are hidden.' : 'The curve moves further right on higher-spending days. Tap a day to inspect it.'}
    </Text>
    </GlassCard>

    {timeline.entryCount === 0 ? <GlassCard style={styles.empty}>
      <Text style={[styles.emptyTitle, { color: palette.textPrimary }]}>No {hasMoreTransactions ? 'loaded ' : ''}entries in this period</Text>
      <Text style={[styles.emptyHint, { color: palette.textSecondary }]}>Choose another date range{hasMoreTransactions ? ' or load older transactions below' : ' to explore other activity'}.</Text>
    </GlassCard> : <View style={styles.body} onLayout={event => setBodyWidth(event.nativeEvent.layout.width)}>
      <View style={[styles.graph, { width: graphWidth, height: graphHeight, marginRight: gap }]}>
        <Svg width={graphWidth} height={graphHeight} viewBox={`0 0 ${graphWidth} ${graphHeight}`} aria-hidden={true} pointerEvents="none">
          <Line x1={dune.baseline} x2={dune.baseline} y1={0} y2={graphHeight} stroke={palette.textMuted} strokeOpacity={0.28} strokeDasharray="3 5" />
          <Path d={dune.path} fill="none" stroke={accent} strokeWidth={2} strokeLinecap="round" />
          {!hideAmounts && dune.points.map(point => point.key.startsWith('gap-') ? null : <Circle key={point.key} cx={point.x} cy={point.y} r={3} fill={accent} />)}
          {selectedPoint && !hideAmounts ? <>
            <Circle cx={selectedPoint.x} cy={selectedPoint.y} r={9} fill={accent} fillOpacity={0.16} />
            <Circle cx={selectedPoint.x} cy={selectedPoint.y} r={4.5} fill={palette.cardSolid} stroke={accent} strokeWidth={2} />
          </> : null}
        </Svg>
        {positionedSections.map(({ section, box }) => section.kind === 'gap' ? null : <Pressable
          key={section.key} accessibilityRole="button" accessibilityLabel={`${section.title}, spent ${formatAmount(section.spend)}`}
          accessibilityState={{ selected: activeDay?.date === section.date }} accessibilityHint="Select this day's spending"
          onPress={() => setSelectedDate(section.date)}
          style={[styles.graphDayTarget, { top: box.y, height: box.height, width: graphWidth }]} />)}
      </View>

      <View style={styles.entries}>
        {timeline.sections.map(section => <View key={`${rangeKey}-${section.key}`} onLayout={event => measureSection(`${rangeKey}-${section.key}`, event)}
          style={section.kind === 'gap' ? styles.gapSection : styles.daySection}>
          {section.kind === 'gap' ? <Text style={[styles.gapText, { color: palette.textSecondary }]}>
            {hasMoreTransactions ? section.title.replace('entries', 'loaded entries') : section.title}
          </Text> : <GlassCard borderRadius={20} style={styles.dayCard}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${section.title}, spent ${formatAmount(section.spend)}`}
              accessibilityState={{ selected: activeDay?.date === section.date }} onPress={() => setSelectedDate(section.date)}
              style={({ pressed }) => [styles.dayHeading, { opacity: pressed ? 0.6 : 1 }]}>
              <Text style={[styles.dayTitle, { color: activeDay?.date === section.date ? palette.textPrimary : palette.textSecondary }]}>{section.title}</Text>
              <Text style={[styles.daySpend, { color: activeDay?.date === section.date ? accent : palette.textSecondary }]}>{formatAmount(section.spend)}</Text>
            </Pressable>
            <View style={[styles.divider, { backgroundColor: palette.textMuted }]} />
            {section.transactions.map((tx, index) => {
              const category = categories.find(item => item.name.toLowerCase() === tx.category.toLowerCase());
              const icon = tx.type === 'settlement' ? <CheckCircleIcon size={17} color={palette.success} />
                : tx.type === 'income' ? <CardReceiveIcon size={17} color={palette.success} />
                  : renderSolarIcon(category?.iconKey || tx.categoryIcon, 17, palette.textPrimary);
              return <React.Fragment key={tx.id}>
                {index > 0 ? <View style={[styles.divider, styles.rowDivider, { backgroundColor: palette.textMuted }]} /> : null}
                <Pressable accessibilityRole="button" onPress={() => actions.open(tx)}
                accessibilityLabel={`${tx.title}, ${tx.category}, ${formatAmount(tx.amount, true)}`}
                style={({ pressed }) => [styles.transaction, { opacity: pressed ? 0.6 : 1 }]}>
                <View style={[styles.icon, { backgroundColor: dark ? '#1B1B20' : '#F3F4F6' }]}>{icon}</View>
                <View style={styles.transactionInfo}>
                  <Text numberOfLines={2} style={[styles.transactionTitle, { color: palette.textPrimary }]}>{tx.title}</Text>
                  <Text numberOfLines={1} style={[styles.transactionCategory, { color: palette.textSecondary }]}>{tx.category}</Text>
                  <Text style={[styles.transactionAmount, { color: tx.amount > 0 ? palette.success : palette.textPrimary }]}>{formatAmount(tx.amount, true)}</Text>
                </View>
                </Pressable>
              </React.Fragment>;
            })}
          </GlassCard>}
        </View>)}
      </View>
    </View>}
    {hasMoreTransactions ? <Pressable accessibilityRole="button" disabled={loading.pending}
      accessibilityState={{ disabled: loading.pending }} onPress={() => { void loading.run(loadMoreTransactions); }}
      style={({ pressed }) => [styles.loadMore, { backgroundColor: dark ? '#1C1C22' : '#F3F4F6', opacity: pressed || loading.pending ? 0.6 : 1 }]}>
      {loading.pending ? <ActivityIndicator size="small" color={palette.textPrimary} /> : null}
      <Text style={[styles.loadMoreText, { color: palette.textPrimary }]}>{loading.pending ? 'Loading…' : 'Load older transactions'}</Text>
    </Pressable> : null}
    <FormError message={loading.error} />
    <CalendarDatePickerModal visible={showCalendar} selectedDate={timeline.startDate} onSelectDate={() => {}}
      onClose={() => setShowCalendar(false)} title="Timeline date range" allowClear={false} markedDates={markedDates}
      rangeSelection={{ startDate: timeline.startDate, endDate: timeline.endDate, onApply: range => {
        setCustomRange(range); setSelectedDate(null); setSectionBoxes({});
      } }} />
  </View>;
}

const styles = StyleSheet.create({
  card: { padding: 16, borderWidth: 0 },
  summary: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginBottom: 20 },
  summaryMain: { flex: 1, minWidth: 0 },
  caption: { fontSize: 13, marginBottom: 6 },
  total: { fontSize: 26, fontWeight: '600', letterSpacing: -0.8 },
  periodLabel: { fontSize: 11, marginTop: 6, lineHeight: 16 },
  summarySelection: { alignItems: 'flex-end', justifyContent: 'center', maxWidth: '46%' },
  selectionDate: { fontSize: 12, marginBottom: 5 },
  selectionAmount: { fontSize: 16, fontWeight: '500' },
  periodControls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  periods: { flex: 1, minWidth: 0 },
  calendarButtonWrap: { flexShrink: 0 },
  calendarButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  explanation: { fontSize: 11, lineHeight: 17, marginTop: 12 },
  body: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 16 },
  graph: { position: 'relative', overflow: 'hidden' },
  graphDayTarget: { position: 'absolute', left: 0, minHeight: 48 },
  entries: { flex: 1, minWidth: 0 },
  daySection: { paddingBottom: DAY_SECTION_GAP },
  dayCard: { padding: 12 },
  dayHeading: { minHeight: 48, justifyContent: 'center', gap: 4, paddingBottom: 12 },
  dayTitle: { fontSize: 13, fontWeight: '500' },
  daySpend: { fontSize: 11, fontWeight: '500' },
  divider: { height: StyleSheet.hairlineWidth, opacity: 0.25 },
  rowDivider: { marginLeft: 41 },
  transaction: { flexDirection: 'row', gap: 9, minHeight: 72, alignItems: 'center', paddingVertical: 10 },
  icon: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  transactionInfo: { flex: 1, minWidth: 0 },
  transactionTitle: { fontSize: 13, fontWeight: '500', lineHeight: 18 },
  transactionCategory: { fontSize: 11, lineHeight: 16, marginTop: 2 },
  transactionAmount: { fontSize: 13, fontWeight: '500', marginTop: 4 },
  gapSection: { minHeight: 64, justifyContent: 'center', paddingVertical: 12 },
  gapText: { fontSize: 11, lineHeight: 16 },
  empty: { paddingHorizontal: 16, paddingVertical: 28, marginTop: 16, gap: 7 },
  emptyTitle: { fontSize: 14, fontWeight: '500' },
  emptyHint: { fontSize: 12, lineHeight: 19 },
  loadMore: { minHeight: 44, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12, marginTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  loadMoreText: { fontSize: 12, fontWeight: '500' },
});
