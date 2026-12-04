import { GlassPressable as Pressable } from '../common/GlassTouchable';
import { ACTION_COLORS } from '../../theme/actionColors';
import React, { createContext, useCallback, useContext, useEffect, useRef } from 'react';
import { Platform, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { Extrapolation, interpolate, interpolateColor, ReduceMotion, useAnimatedReaction, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { Pen2Icon } from '@solar-icons/react-native/bold/pen-2';
import { TrashBinTrashIcon } from '@solar-icons/react-native/bold/trash-bin-trash';
import type { Transaction } from '../../types';
import { useLiquidGlass } from '../../theme/LiquidGlassContext';
import { COMPACT_BUTTON_HEIGHT, COMPACT_BUTTON_HIT_SLOP } from '../../constants/buttonSizes';
import { useTransactionActions } from './TransactionActions';

let openRow: SwipeableMethods | null = null;
const ACTION_WIDTH = 180;
const SwipeGroupContext = createContext<SharedValue<Record<string, number>> | null>(null);

/** Share only gesture values, so both rows adjoining a divider can deform it. */
export function TransactionSwipeGroup({ children }: { children: React.ReactNode }) {
  const progressById = useSharedValue<Record<string, number>>({});
  return <SwipeGroupContext.Provider value={progressById}>{children}</SwipeGroupContext.Provider>;
}

const ROW_SPRING = { mass: 0.7, damping: 32, stiffness: 420, overshootClamping: true, reduceMotion: ReduceMotion.System };

function SwipeActions({ progress, translation, rowProgress, groupProgress, side, dark, transaction, requestAction }: {
  progress: SharedValue<number>; translation: SharedValue<number>; rowProgress: SharedValue<number>; side: 'left' | 'right'; dark: boolean;
  groupProgress?: SharedValue<Record<string, number>> | null;
  transaction: Transaction; requestAction(action: 'edit' | 'remove'): void;
}) {
  const { isLiquidGlassEnabled } = useLiquidGlass();
  const nativeGlass = Platform.OS === 'ios' && isLiquidGlassEnabled;
  // Both panels receive the same row translation. Use one writer for the card,
  // and each panel's own progress so the hidden panel stays still.
  const transactionId = transaction.id;
  useAnimatedReaction(() => Math.max(-1, Math.min(1, translation.get() / ACTION_WIDTH)), value => {
    if (side !== 'left') return;
    rowProgress.set(value);
    groupProgress?.modify(values => {
      'worklet';
      values[transactionId] = value;
      return values;
    });
  });
  const panelMotion = useAnimatedStyle(() => {
    const exposed = Math.max(0, Math.min(ACTION_WIDTH, side === 'left' ? translation.get() : -translation.get()));
    return nativeGlass ? { transform: [{ translateX: (side === 'left' ? -1 : 1) * (ACTION_WIDTH - exposed) }] } : {};
  });
  const editMotion = useAnimatedStyle(() => {
    const reveal = Math.max(0, Math.min(1, (progress.get() - 0.08) / 0.82));
    return nativeGlass ? { opacity: reveal, transform: [{ translateX: (side === 'right' ? 8 : -8) * (1 - reveal) }] } : { opacity: reveal, transform: [{ scale: 0.78 + 0.22 * reveal }, { translateX: (side === 'right' ? 8 : -8) * (1 - reveal) }] };
  });
  const deleteMotion = useAnimatedStyle(() => {
    const reveal = Math.max(0, Math.min(1, (progress.get() - 0.2) / 0.8));
    return nativeGlass ? { opacity: reveal, transform: [{ translateX: (side === 'right' ? 10 : -10) * (1 - reveal) }] } : { opacity: reveal, transform: [{ scale: 0.78 + 0.22 * reveal }, { translateX: (side === 'right' ? 10 : -10) * (1 - reveal) }] };
  });
  return <View style={[styles.actionViewport, nativeGlass && { overflow: 'hidden' }]}><Animated.View style={[styles.actions, panelMotion]}>
    <Animated.View style={editMotion}><Pressable nativeGlass={false} accessibilityRole="button" accessibilityLabel={`Edit ${transaction.title}`}
      hitSlop={COMPACT_BUTTON_HIT_SLOP} onPress={() => requestAction('edit')} style={[styles.action, { backgroundColor: dark ? '#1C1C22' : '#E5E5EA' }]}>
      <Pen2Icon size={16} color={dark ? '#FFFFFF' : '#18181B'} /><Text style={[styles.label, { color: dark ? '#FFFFFF' : '#18181B' }]}>Edit</Text>
    </Pressable></Animated.View>
    <Animated.View style={deleteMotion}><Pressable nativeGlass={false} accessibilityRole="button" accessibilityLabel={`Delete ${transaction.title}`}
      hitSlop={COMPACT_BUTTON_HIT_SLOP} onPress={() => requestAction('remove')} style={[styles.action, styles.delete]}>
      <TrashBinTrashIcon size={16} color="#FFFFFF" /><Text style={styles.label}>Delete</Text>
    </Pressable></Animated.View>
  </Animated.View></View>;
}

// The installed gesture library animates and tracks the row on the UI thread.
export function TransactionSwipeRow({
  transaction, children, borderRadius = 16, divider = false, dividerInset = 48,
  dividerColor, nextTransactionId,
}: {
  transaction: Transaction; children: React.ReactNode; borderRadius?: number;
  divider?: boolean; dividerInset?: number; dividerColor?: string; nextTransactionId?: string;
}) {
  const actions = useTransactionActions();
  const { themeMode, transactionActionStyle, isLiquidGlassEnabled } = useLiquidGlass();
  const groupProgress = useContext(SwipeGroupContext);
  const swipeable = useRef<SwipeableMethods>(null);
  const pendingAction = useRef<(() => void) | null>(null);
  const rowProgress = useSharedValue(0);
  const rowSize = useSharedValue({ width: 0, height: 0 });
  const dark = themeMode === 'dark';
  const nativeGlass = Platform.OS === 'ios' && isLiquidGlassEnabled;
  const lineColor = dividerColor ?? (dark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.07)');
  const revealedSurface = nativeGlass
    ? dark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(15, 23, 42, 0.06)'
    : dark ? '#29292E' : '#E5E5EA';
  const onLayout = useCallback(({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    rowSize.set({ width: layout.width, height: layout.height });
  }, [rowSize]);
  const surfaceMotion = useAnimatedStyle(() => {
    const reveal = interpolate(Math.abs(rowProgress.get()), [0, 0.38], [0, 1], Extrapolation.CLAMP);
    const nextProgress = nextTransactionId ? groupProgress?.get()[nextTransactionId] ?? 0 : 0;
    const neighborReveal = interpolate(Math.abs(nextProgress), [0, 0.38], [0, 1], Extrapolation.CLAMP);
    const merge = neighborReveal * (1 - reveal);
    const { width, height } = rowSize.get();
    const inset = Math.min(dividerInset, width);
    const lineScale = height > 0 ? 1 / height : 0;
    // This is the separator itself: a flattened rounded plane grows from its
    // bottom edge into the row surface. Nothing else paints a second card.
    return {
      backgroundColor: reveal === 0 ? lineColor : interpolateColor(reveal, [0, 1], [lineColor, revealedSurface]),
      opacity: (divider ? 1 : reveal) * (1 - merge),
      transform: [
        { translateX: (1 - reveal) * inset / 2 + nextProgress * ACTION_WIDTH * merge * 0.45 },
        { translateY: (1 - reveal) * (height / 2 - 0.5) + merge * 3 },
        { scaleX: (width > 0 ? 1 - inset / width * (1 - reveal) : 1) * (1 - merge * 0.18) },
        { scaleY: lineScale + (1 - lineScale) * reveal + lineScale * merge * 3 },
      ],
    };
  });
  // Text and icon layout stays fixed while the surface and content move on the UI thread.
  const contentMotion = useAnimatedStyle(() => ({ transform: [{ translateX: rowProgress.get() * 8 }] }));
  const staticDivider = divider ? <View style={[styles.staticDivider, { marginLeft: dividerInset, backgroundColor: lineColor }]} /> : null;
  useEffect(() => {
    const row = swipeable.current;
    return () => {
      if (openRow === row) openRow = null;
      pendingAction.current = null;
      rowProgress.set(0);
      groupProgress?.modify(values => {
        'worklet';
        delete values[transaction.id];
        return values;
      });
    };
  }, [groupProgress, rowProgress, transaction.id, transactionActionStyle]);
  const requestAction = useCallback((action: 'edit' | 'remove') => {
    if (Platform.OS === 'ios' && isLiquidGlassEnabled) {
      pendingAction.current = null;
      swipeable.current?.close();
      actions[action](transaction);
      return;
    }
    pendingAction.current = () => actions[action](transaction);
    swipeable.current?.close();
  }, [actions, isLiquidGlassEnabled, transaction]);
  const finishClose = useCallback(() => {
    if (openRow === swipeable.current) openRow = null;
    const action = pendingAction.current;
    pendingAction.current = null;
    action?.();
  }, []);
  const renderLeftActions = useCallback((progress: SharedValue<number>, translation: SharedValue<number>) =>
    <SwipeActions progress={progress} translation={translation} rowProgress={rowProgress} groupProgress={groupProgress} side="left" dark={dark} transaction={transaction} requestAction={requestAction} />,
  [dark, groupProgress, requestAction, rowProgress, transaction]);
  const renderRightActions = useCallback((progress: SharedValue<number>, translation: SharedValue<number>) =>
    <SwipeActions progress={progress} translation={translation} rowProgress={rowProgress} groupProgress={groupProgress} side="right" dark={dark} transaction={transaction} requestAction={requestAction} />,
  [dark, groupProgress, requestAction, rowProgress, transaction]);
  const closeOtherRow = () => {
    pendingAction.current = null;
    if (openRow !== swipeable.current) openRow?.close();
    openRow = swipeable.current;
  };

  const rowContent = <View onLayout={onLayout} style={[styles.card, { borderRadius, paddingBottom: divider ? 3 : 0 }]}>
    <Animated.View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
      testID={`transaction-divider-surface-${transaction.id}`}
      style={[StyleSheet.absoluteFill, { borderRadius }, surfaceMotion]} />
    <Animated.View style={contentMotion}>{children}</Animated.View>
  </View>;
  // A read-only row still owns a separator shared with the next manageable row.
  if (!actions.canManage(transaction)) return transactionActionStyle === 'buttons' ? <>{children}{staticDivider}</> : rowContent;
  if (transactionActionStyle === 'buttons') return <View>
    {children}
    <View style={styles.inlineActions}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${transaction.title}`} disabled={actions.busy} onPress={() => actions.edit(transaction)} style={[styles.action, { backgroundColor: dark ? '#1C1C22' : '#E5E5EA' }]}>
        <Pen2Icon size={16} color={dark ? '#FFFFFF' : '#18181B'} /><Text style={[styles.label, { color: dark ? '#FFFFFF' : '#18181B' }]}>Edit</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${transaction.title}`} disabled={actions.busy} onPress={() => actions.remove(transaction)} style={[styles.action, styles.delete]}>
        <TrashBinTrashIcon size={16} color="#FFFFFF" /><Text style={styles.label}>Delete</Text>
      </Pressable>
    </View>
    {staticDivider}
  </View>;
  return <ReanimatedSwipeable ref={swipeable} enabled={!actions.busy} friction={1}
    leftThreshold={48} rightThreshold={48} overshootLeft={false} overshootRight={false}
    dragOffsetFromLeft={10} dragOffsetFromRight={-10}
    animationOptions={ROW_SPRING}
    renderLeftActions={renderLeftActions} renderRightActions={renderRightActions}
    onSwipeableOpenStartDrag={closeOtherRow} onSwipeableWillOpen={closeOtherRow}
    onSwipeableClose={finishClose}
    containerStyle={[styles.row, { borderRadius }]}>
    {rowContent}
  </ReanimatedSwipeable>;
}

const styles = StyleSheet.create({
  row: { borderWidth: 0, backgroundColor: 'transparent' },
  card: { overflow: 'hidden', borderWidth: 0, backgroundColor: 'transparent' },
  staticDivider: { height: 1, marginVertical: 1 },
  actionViewport: { width: ACTION_WIDTH, justifyContent: 'center' },
  actions: { width: ACTION_WIDTH, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 4 },
  inlineActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, paddingHorizontal: 12, paddingBottom: 10 },
  action: { width: 66, height: COMPACT_BUTTON_HEIGHT, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 12, borderWidth: 0 },
  delete: { backgroundColor: ACTION_COLORS.danger },
  label: { fontSize: 11, fontWeight: '600', color: '#FFFFFF' },
});
