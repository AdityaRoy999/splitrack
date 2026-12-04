import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CloseCircleIcon } from '@solar-icons/react-native/bold/close-circle';
import { AltArrowLeftIcon } from '@solar-icons/react-native/bold/alt-arrow-left';
import { AltArrowRightIcon } from '@solar-icons/react-native/bold/alt-arrow-right';
import { AltArrowDownIcon } from '@solar-icons/react-native/bold/alt-arrow-down';
import { AltArrowUpIcon } from '@solar-icons/react-native/bold/alt-arrow-up';
import { CalendarDateIcon } from '@solar-icons/react-native/bold/calendar-date';
import { useLiquidGlass } from '../../theme/LiquidGlassContext';
import { triggerSelection } from '../../utils/haptics';
import { AnimatedPressable } from './MotionPrimitives';
import { JellyRadio } from './JellyRadio';
import { AppleGraphicalCalendar } from './AppleNativeControls';
import { SheetModal } from './SheetModal';
import { SheetCloseButton } from './SheetCloseButton';
import { ModalBackdrop } from './ModalBackdrop';
import { usePopupMotion } from './usePopupMotion';
import { COMPACT_BUTTON_HEIGHT, COMPACT_BUTTON_HIT_SLOP, COMPACT_ICON_BUTTON_STYLE } from '../../constants/buttonSizes';

interface CalendarDatePickerModalProps {
  visible: boolean;
  selectedDate: string | null;
  onSelectDate: (date: string | null) => void;
  onClose: () => void;
  markedDates?: string[];
  allowClear?: boolean;
  title?: string;
  rangeSelection?: {
    startDate: string;
    endDate: string;
    onApply: (range: { startDate: string; endDate: string }) => void;
  };
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const getTodayLocalISO = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const formatDisplayDate = (isoDate: string, includeYear = false): string => {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return isoDate;
  const [year, month, day] = parts;
  const monthLabel = SHORT_MONTHS[month - 1] || 'Jan';
  if (includeYear) {
    return `${monthLabel} ${day}, ${year}`;
  }
  return `${monthLabel} ${day}`;
};

const parseYearMonth = (isoDate: string | null): { year: number; month: number } => {
  if (isoDate) {
    const [y, m] = isoDate.split('-').map(Number);
    if (!isNaN(y) && !isNaN(m) && m >= 1 && m <= 12) {
      return { year: y, month: m - 1 };
    }
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
};

const toISODate = (year: number, monthIndex: number, day: number): string => {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
};

export const CalendarDatePickerModal: React.FC<CalendarDatePickerModalProps> = (props) => {
  // Native sheets retain their last open tree during dismissal. A new range
  // session must remount that tree so cancelled draft dates never reappear.
  const [session, setSession] = useState({ visible: props.visible, key: 0 });
  if (session.visible !== props.visible) {
    setSession({ visible: props.visible, key: session.key + (props.visible ? 1 : 0) });
  }
  return (
    <SheetModal visible={props.visible} statusBarTranslucent presentationStyle="overFullScreen" onRequestClose={props.onClose}>
      {props.visible ? <CalendarPresentation key={props.rangeSelection ? session.key : undefined} {...props} /> : null}
    </SheetModal>
  );
};

function CalendarPresentation(props: CalendarDatePickerModalProps) {
  const { selectedDate, rangeSelection } = props;
  const { progress: cardAnim, close: onClose } = usePopupMotion();
  const { themeMode } = useLiquidGlass();
  const isDark = themeMode === 'dark';
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const topGutter = Math.max(16, insets.top);
  const bottomGutter = Math.max(16, insets.bottom);
  const rangeMaxHeight = Math.max(1, windowHeight - topGutter - bottomGutter);
  const body = <CalendarDialogBody key={rangeSelection ? `${rangeSelection.startDate}-${rangeSelection.endDate}` : selectedDate || 'today'} {...props} onClose={onClose} />;

  const cardScale = cardAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.94, 1],
    extrapolate: 'clamp',
  });

  return (
      <View style={[styles.overlay, rangeSelection && { paddingTop: topGutter, paddingBottom: bottomGutter }]}>
        <ModalBackdrop label="Close calendar backdrop" onClose={onClose} shadeColor={isDark ? 'rgba(6, 7, 11, 0.44)' : 'rgba(15, 23, 42, 0.24)'} />

        <Animated.View
          style={[
            styles.modalWrap,
            rangeSelection && { maxHeight: rangeMaxHeight },
            {
              transform: [{ scale: cardScale }, { translateY: cardAnim.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
            },
          ]}
        >
          {rangeSelection ? <ScrollView style={[styles.rangeScroll, { maxHeight: rangeMaxHeight }]}
            keyboardShouldPersistTaps="handled" bounces={false}>
            {body}
          </ScrollView> : body}
        </Animated.View>
      </View>
  );
}

const CalendarDialogBody: React.FC<CalendarDatePickerModalProps> = ({
  selectedDate,
  onSelectDate,
  onClose,
  markedDates = [],
  allowClear = true,
  title = 'Select Date',
  rangeSelection,
}) => {
  const { themeMode, isLiquidGlassEnabled } = useLiquidGlass();
  const isDark = themeMode === 'dark';
  const nativeGlass = Platform.OS === 'ios' && isLiquidGlassEnabled;
  const useNativeAppleCalendar = nativeGlass && !rangeSelection;

  const initialYM = parseYearMonth(rangeSelection?.startDate || selectedDate || getTodayLocalISO());
  const [draftStart, setDraftStart] = useState(rangeSelection?.startDate || getTodayLocalISO());
  const [draftEnd, setDraftEnd] = useState(rangeSelection?.endDate || getTodayLocalISO());
  const [rangeTarget, setRangeTarget] = useState<'start' | 'end'>('start');
  const [viewYear, setViewYear] = useState<number>(initialYM.year);
  const [viewMonth, setViewMonth] = useState<number>(initialYM.month);
  const [pickerMode, setPickerMode] = useState<'days' | 'months' | 'years'>('days');
  const [yearRangeStart, setYearRangeStart] = useState<number>(initialYM.year - 5);
  const returnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (returnTimerRef.current) clearTimeout(returnTimerRef.current);
    };
  }, []);

  const scheduleReturnToDays = () => {
    if (returnTimerRef.current) clearTimeout(returnTimerRef.current);
    returnTimerRef.current = setTimeout(() => {
      setPickerMode('days');
    }, 260);
  };

  const cardBg = nativeGlass ? 'transparent' : isDark ? '#111114' : '#FFFFFF';
  const surfaceBg = isDark ? '#1B1B20' : '#F2F3F7';
  const textColor = isDark ? '#F4F4F5' : '#09090B';
  const mutedText = isDark ? '#8E8E93' : '#71717A';
  const activeBg = isDark ? '#F4F4F5' : '#18181B';
  const activeText = isDark ? '#18181B' : '#FFFFFF';
  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.07)';

  const todayISO = getTodayLocalISO();
  const markedSet = new Set(markedDates);

  // Compute days grid starting Monday
  const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
  const jsWeekday = firstDayOfMonth.getDay(); // 0=Sun..6=Sat
  const leadingEmpty = (jsWeekday + 6) % 7; // Convert so 0=Mon..6=Sun
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const cells: ({ day: number; iso: string } | null)[] = [];
  for (let i = 0; i < leadingEmpty; i++) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      day,
      iso: toISODate(viewYear, viewMonth, day),
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  const weeks: typeof cells[] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }

  const handlePrevNav = () => {
    triggerSelection();
    if (pickerMode === 'years') {
      setYearRangeStart((start) => start - 12);
      return;
    }
    if (pickerMode === 'months') {
      setViewYear((y) => y - 1);
      return;
    }
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextNav = () => {
    triggerSelection();
    if (pickerMode === 'years') {
      setYearRangeStart((start) => start + 12);
      return;
    }
    if (pickerMode === 'months') {
      setViewYear((y) => y + 1);
      return;
    }
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const toggleMonthMenu = () => {
    triggerSelection();
    setPickerMode((prev) => (prev === 'months' ? 'days' : 'months'));
  };

  const toggleYearMenu = () => {
    triggerSelection();
    setYearRangeStart(viewYear - 5);
    setPickerMode((prev) => (prev === 'years' ? 'days' : 'years'));
  };

  const yearsGrid = Array.from({ length: 12 }, (_, idx) => yearRangeStart + idx);

  const handlePickDay = (iso: string) => {
    triggerSelection();
    if (rangeSelection) {
      if (rangeTarget === 'start') {
        setDraftStart(iso);
        if (iso > draftEnd) setDraftEnd(iso);
        setRangeTarget('end');
      } else {
        setDraftStart(iso < draftStart ? iso : draftStart);
        setDraftEnd(iso < draftStart ? draftStart : iso);
        setRangeTarget('start');
      }
      return;
    }
    onSelectDate(iso);
    onClose();
  };

  const handleApplyRange = () => {
    if (!rangeSelection) return;
    triggerSelection();
    rangeSelection.onApply({ startDate: draftStart, endDate: draftEnd });
    onClose();
  };

  const handleToday = () => {
    triggerSelection();
    const today = getTodayLocalISO();
    onSelectDate(today);
    onClose();
  };

  const handleClear = () => {
    triggerSelection();
    onSelectDate(null);
    onClose();
  };

  if (useNativeAppleCalendar) {
    return (
      <View style={[styles.card, { backgroundColor: cardBg }]}>
        <View style={styles.headerRow}>
          <View style={styles.titleWrap}>
            <View style={[styles.iconBadge, { backgroundColor: surfaceBg }]}>
              <CalendarDateIcon size={18} color={textColor} />
            </View>
            <View>
              <Text style={[styles.titleText, { color: textColor }]}>{title}</Text>
              <Text style={[styles.subtitleText, { color: mutedText }]}>
                {selectedDate ? formatDisplayDate(selectedDate, true) : 'Showing all recorded dates'}
              </Text>
            </View>
          </View>
          <SheetCloseButton onClose={onClose} />
        </View>

        <View style={[styles.hairline, { backgroundColor: dividerColor }]} />

        <AppleGraphicalCalendar
          title={title}
          selectedDate={selectedDate}
          onSelectDate={(iso) => {
            triggerSelection();
            onSelectDate(iso);
            onClose();
          }}
          onToday={handleToday}
          onClear={allowClear ? handleClear : undefined}
          allowClear={allowClear}
          isDark={isDark}
        />
      </View>
    );
  }

  return (
    <View style={[styles.card, { backgroundColor: cardBg }]}>
        {/* Header */}
          <View style={styles.headerRow}>
            <View style={[styles.titleWrap, rangeSelection && styles.rangeTitleWrap]}>
              <View style={[styles.iconBadge, { backgroundColor: surfaceBg }]}>
                <CalendarDateIcon size={18} color={textColor} />
              </View>
              <View style={rangeSelection ? styles.rangeTitleText : undefined}>
                <Text style={[styles.titleText, { color: textColor }]}>{title}</Text>
                <Text accessibilityLiveRegion={rangeSelection ? 'polite' : undefined} style={[styles.subtitleText, { color: mutedText }]}>
                  {rangeSelection ? rangeTarget === 'start' ? 'Tap a start date, then an end date' : 'Tap an end date to complete the range' : selectedDate ? formatDisplayDate(selectedDate, true) : 'Showing all recorded dates'}
                </Text>
              </View>
            </View>
            <AnimatedPressable
              onPress={onClose}
              hitSlop={COMPACT_BUTTON_HIT_SLOP}
              scaleTo={0.9}
              accessibilityLabel="Close calendar modal"
              contentStyle={[styles.closeBtn, { backgroundColor: surfaceBg }]}
            >
              <CloseCircleIcon size={20} color={textColor} />
            </AnimatedPressable>
          </View>

          <View style={[styles.hairline, { backgroundColor: dividerColor }]} />

          {/* Month & Year Switcher with clickable Month & Year picker menus */}
          <View style={styles.monthBar}>
            <AnimatedPressable
              onPress={handlePrevNav}
              hitSlop={COMPACT_BUTTON_HIT_SLOP}
              scaleTo={0.9}
              accessibilityLabel="Previous period"
              contentStyle={[styles.navBtn, { backgroundColor: surfaceBg }]}
            >
              <AltArrowLeftIcon size={16} color={textColor} />
            </AnimatedPressable>

            <View style={styles.periodSelectorsRow}>
              <AnimatedPressable
                onPress={toggleMonthMenu}
                hitSlop={COMPACT_BUTTON_HIT_SLOP}
                scaleTo={0.94}
                accessibilityLabel="Open month picker"
                contentStyle={[
                  styles.periodChip,
                  { backgroundColor: pickerMode === 'months' ? activeBg : surfaceBg },
                ]}
              >
                <Text
                  style={[
                    styles.periodChipText,
                    { color: pickerMode === 'months' ? activeText : textColor },
                  ]}
                >
                  {MONTH_NAMES[viewMonth]}
                </Text>
                {pickerMode === 'months' ? (
                  <AltArrowUpIcon size={13} color={activeText} />
                ) : (
                  <AltArrowDownIcon size={13} color={mutedText} />
                )}
              </AnimatedPressable>

              <AnimatedPressable
                onPress={toggleYearMenu}
                hitSlop={COMPACT_BUTTON_HIT_SLOP}
                scaleTo={0.94}
                accessibilityLabel="Open year picker"
                contentStyle={[
                  styles.periodChip,
                  { backgroundColor: pickerMode === 'years' ? activeBg : surfaceBg },
                ]}
              >
                <Text
                  style={[
                    styles.periodChipText,
                    { color: pickerMode === 'years' ? activeText : textColor },
                  ]}
                >
                  {viewYear}
                </Text>
                {pickerMode === 'years' ? (
                  <AltArrowUpIcon size={13} color={activeText} />
                ) : (
                  <AltArrowDownIcon size={13} color={mutedText} />
                )}
              </AnimatedPressable>
            </View>

            <AnimatedPressable
              onPress={handleNextNav}
              hitSlop={COMPACT_BUTTON_HIT_SLOP}
              scaleTo={0.9}
              accessibilityLabel="Next period"
              contentStyle={[styles.navBtn, { backgroundColor: surfaceBg }]}
            >
              <AltArrowRightIcon size={16} color={textColor} />
            </AnimatedPressable>
          </View>

          {pickerMode === 'months' && (
            <JellyRadio
              items={MONTH_NAMES.map((monthName, idx) => ({
                value: String(idx),
                label: SHORT_MONTHS[idx],
                accessibilityLabel: `Select month ${monthName}`,
              }))}
              value={String(viewMonth)}
              onChange={(val) => {
                setViewMonth(Number(val));
                scheduleReturnToDays();
              }}
              columns={3}
              size="lg"
              gap={8}
              radius={999}
              chipColor={surfaceBg}
              activeColor={activeBg}
              textColor={textColor}
              activeTextColor={activeText}
              style={styles.pickerGrid}
            />
          )}

          {pickerMode === 'years' && (
            <JellyRadio
              items={yearsGrid.map((yearVal) => ({
                value: String(yearVal),
                label: String(yearVal),
                accessibilityLabel: `Select year ${yearVal}`,
              }))}
              value={String(viewYear)}
              onChange={(val) => {
                setViewYear(Number(val));
                scheduleReturnToDays();
              }}
              columns={3}
              size="lg"
              gap={8}
              radius={999}
              chipColor={surfaceBg}
              activeColor={activeBg}
              textColor={textColor}
              activeTextColor={activeText}
              style={styles.pickerGrid}
            />
          )}

          {pickerMode === 'days' && (
            <>
              {/* Weekday Headers */}
              <View style={styles.weekdayRow}>
                {WEEKDAYS.map((wd) => (
                  <Text key={wd} style={[styles.weekdayText, { color: mutedText }]}>
                    {wd}
                  </Text>
                ))}
              </View>

              {/* Calendar Grid */}
              <View style={styles.grid}>
                {weeks.map((week, wIdx) => (
                  <View key={wIdx} style={[styles.weekRow, rangeSelection && styles.rangeWeekRow]}>
                    {week.map((cell, cIdx) => {
                      if (!cell) {
                        return <View key={`empty-${wIdx}-${cIdx}`} style={[styles.dayCellSpacer, rangeSelection && styles.rangeDayCell]} />;
                      }

                      const isRangeStart = Boolean(rangeSelection && draftStart === cell.iso);
                      const isRangeEnd = Boolean(rangeSelection && draftEnd === cell.iso);
                      const isInRange = Boolean(rangeSelection && cell.iso >= draftStart && cell.iso <= draftEnd);
                      const isSelected = rangeSelection ? isRangeStart || isRangeEnd : selectedDate === cell.iso;
                      const isToday = todayISO === cell.iso;
                      const hasEntry = markedSet.has(cell.iso);

                      const dayButton = (
                        <AnimatedPressable
                          key={cell.iso}
                          scaleTo={0.9}
                          onPress={() => handlePickDay(cell.iso)}
                          accessibilityLabel={`Select ${cell.iso}${rangeSelection ? ` as ${rangeTarget} date` : ''}`}
                          accessibilityState={rangeSelection ? { selected: isInRange } : undefined}
                          style={[styles.dayCellOuter, rangeSelection && styles.rangeDayTarget]}
                          contentStyle={[
                            styles.dayCellPill,
                            rangeSelection && styles.rangeDayPill,
                            {
                              backgroundColor: isSelected
                                ? activeBg
                                : isToday
                                  ? surfaceBg
                                  : 'transparent',
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.dayText,
                              rangeSelection && styles.rangeDayText,
                              {
                                color: isSelected
                                  ? activeText
                                  : isToday
                                    ? textColor
                                    : isDark
                                      ? '#D4D4D8'
                                      : '#27272A',
                              },
                            ]}
                          >
                            {cell.day}
                          </Text>
                          <View
                            style={[
                              styles.entryDot,
                              rangeSelection && styles.rangeEntryDot,
                              {
                                backgroundColor: hasEntry
                                  ? isSelected
                                    ? activeText
                                    : '#10B981'
                                  : 'transparent',
                              },
                            ]}
                          />
                        </AnimatedPressable>
                      );
                      return rangeSelection ? <View key={cell.iso} style={styles.rangeDayCell}>
                        {isInRange ? <View pointerEvents="none" style={[styles.rangeBand, {
                          backgroundColor: surfaceBg,
                          left: isRangeStart ? '50%' : 0,
                          right: isRangeEnd ? '50%' : 0,
                          borderTopLeftRadius: !week[cIdx - 1] ? 20 : 0,
                          borderBottomLeftRadius: !week[cIdx - 1] ? 20 : 0,
                          borderTopRightRadius: !week[cIdx + 1] ? 20 : 0,
                          borderBottomRightRadius: !week[cIdx + 1] ? 20 : 0,
                        }]} /> : null}
                        {dayButton}
                      </View> : dayButton;
                    })}
                  </View>
                ))}
              </View>
            </>
          )}

          <View style={[styles.hairline, { backgroundColor: dividerColor }]} />

          {/* Quick Actions Footer */}
          {rangeSelection ? <View style={styles.footerRow}>
            <AnimatedPressable scaleTo={0.96} onPress={onClose} accessibilityLabel="Cancel date range"
              contentStyle={[styles.footerPill, styles.rangeFooterPill, { backgroundColor: surfaceBg }]}>
              <Text style={[styles.footerPillText, { color: textColor }]}>Cancel</Text>
            </AnimatedPressable>
            <AnimatedPressable scaleTo={0.96} onPress={handleApplyRange} accessibilityLabel="Apply date range"
              contentStyle={[styles.footerPill, styles.rangeFooterPill, { backgroundColor: activeBg }]}>
              <Text style={[styles.footerPillText, { color: activeText }]}>Apply range</Text>
            </AnimatedPressable>
          </View> : <View style={styles.footerRow}>
            <AnimatedPressable
              scaleTo={0.94}
              onPress={handleToday}
              hitSlop={COMPACT_BUTTON_HIT_SLOP}
              contentStyle={[styles.footerPill, { backgroundColor: surfaceBg }]}
            >
              <Text style={[styles.footerPillText, { color: textColor }]}>Today</Text>
            </AnimatedPressable>

            {allowClear && (
              <AnimatedPressable
                scaleTo={0.94}
                onPress={handleClear}
                hitSlop={COMPACT_BUTTON_HIT_SLOP}
                contentStyle={[styles.footerPill, { backgroundColor: activeBg }]}
              >
                <Text style={[styles.footerPillText, { color: activeText }]}>All Dates</Text>
              </AnimatedPressable>
            )}
          </View>}
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  backdropFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  modalWrap: {
    width: '100%',
    maxWidth: 400,
    alignItems: 'center',
    zIndex: 2,
  },
  card: {
    width: '100%',
    borderRadius: 26,
    padding: 18,
    borderWidth: 0,
    shadowOpacity: 0,
    elevation: 0,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rangeTitleWrap: { flex: 1 },
  rangeScroll: { width: '100%', borderRadius: 26, flexGrow: 0 },
  rangeTitleText: { flex: 1, minWidth: 0 },
  rangeWeekRow: { gap: 0 },
  rangeDayCell: { flex: 1, minWidth: 0, height: 44, alignItems: 'center', justifyContent: 'center' },
  rangeDayTarget: { width: '100%', height: 44 },
  rangeDayPill: { width: 40, height: 40, borderRadius: 20, alignSelf: 'center' },
  rangeDayText: { lineHeight: 20, textAlign: 'center', includeFontPadding: false },
  rangeEntryDot: { position: 'absolute', bottom: 5, marginTop: 0 },
  rangeBand: { position: 'absolute', top: 2, bottom: 2 },
  rangeFooterPill: { minHeight: 44, height: undefined },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 0,
  },
  titleText: {
    fontSize: 17,
    fontWeight: '500',
    letterSpacing: -0.2,
  },
  subtitleText: {
    fontSize: 12,
    fontWeight: '400',
    marginTop: 1,
  },
  closeBtn: {
    ...COMPACT_ICON_BUTTON_STYLE,
    borderRadius: COMPACT_BUTTON_HEIGHT / 2,
    borderWidth: 0,
  },
  hairline: {
    height: 1,
    width: '100%',
    marginBottom: 14,
  },
  monthBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  navBtn: {
    ...COMPACT_ICON_BUTTON_STYLE,
    borderRadius: COMPACT_BUTTON_HEIGHT / 2,
    borderWidth: 0,
  },
  periodSelectorsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  periodChip: {
    height: COMPACT_BUTTON_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 0,
  },
  periodChipText: {
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: -0.2,
  },
  pickerGrid: {
    marginBottom: 14,
  },
  weekdayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  weekdayText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '400',
  },
  grid: {
    gap: 4,
    marginBottom: 14,
  },
  weekRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 2,
  },
  dayCellSpacer: {
    flex: 1,
    height: 42,
  },
  dayCellOuter: {
    flex: 1,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCellPill: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 0,
  },
  dayText: {
    fontSize: 13,
    fontWeight: '400',
  },
  entryDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 2,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  footerPill: {
    height: COMPACT_BUTTON_HEIGHT,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: 0,
  },
  footerPillText: {
    fontSize: 13,
    fontWeight: '500',
  },
});
