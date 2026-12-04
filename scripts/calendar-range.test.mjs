import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const React = require('react');
const ts = require('typescript');
const source = await readFile(new URL('../src/components/common/CalendarDatePickerModal.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React } }).outputText;

function all(node, predicate) {
  if (!React.isValidElement(node)) return [];
  return [...(predicate(node) ? [node] : []), ...React.Children.toArray(node.props.children).flatMap(child => all(child, predicate))];
}

function calendar({ range = true, platform = 'web' } = {}) {
  let cursor = 0, selected = [], applied = [], closed = 0;
  const slots = [];
  const hooks = {
    ...React,
    useState(initial) {
      const index = cursor++;
      slots[index] ??= { value: typeof initial === 'function' ? initial() : initial };
      return [slots[index].value, next => { slots[index].value = typeof next === 'function' ? next(slots[index].value) : next; }];
    },
    useRef(value) { const index = cursor++; slots[index] ??= { current: value }; return slots[index]; },
    useEffect() {},
  };
  const modules = {
    react: hooks,
    'react-native': { Animated: { View: 'AnimatedView' }, Platform: { OS: platform }, ScrollView: 'ScrollView', useWindowDimensions: () => ({ width: 436, height: 600 }), StyleSheet: { create: value => value }, Text: 'Text', View: 'View' },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
    '../../theme/LiquidGlassContext': { useLiquidGlass: () => ({ themeMode: 'dark', isLiquidGlassEnabled: true }) },
    '../../utils/haptics': { triggerSelection() {} },
    './MotionPrimitives': { AnimatedPressable: 'Button' },
    './JellyRadio': { JellyRadio: 'JellyRadio' },
    './AppleNativeControls': { AppleGraphicalCalendar: 'AppleGraphicalCalendar' },
    './SheetModal': { SheetModal: 'SheetModal' },
    './SheetCloseButton': { SheetCloseButton: 'SheetCloseButton' },
    './ModalBackdrop': { ModalBackdrop: 'ModalBackdrop' },
    './usePopupMotion': { usePopupMotion() {} },
    '../../constants/buttonSizes': {},
  };
  const module = { exports: {} };
  vm.runInNewContext(`${compiled}\nmodule.exports.Dialog = CalendarDialogBody;`, {
    module, exports: module.exports, setTimeout, clearTimeout,
    require(name) {
      if (Object.hasOwn(modules, name)) return modules[name];
      if (name.startsWith('@solar-icons/')) return new Proxy({}, { get: (_, key) => String(key) });
      throw new Error(`Unexpected import ${name}`);
    },
  });
  const props = {
    visible: true, selectedDate: '2026-12-01', onSelectDate: date => selected.push(date), onClose: () => closed++,
    ...(range ? { rangeSelection: { startDate: '2026-12-01', endDate: '2026-12-05', onApply: value => applied.push(value) } } : {}),
  };
  const render = () => { cursor = 0; return module.exports.Dialog(props); };
  return {
    get selected() { return selected; }, get applied() { return applied; }, get closed() { return closed; }, render,
    press(label) {
      const button = all(render(), node => node.props.accessibilityLabel === label)[0];
      assert.ok(button, `Missing button: ${label}`);
      button.props.onPress();
    },
  };
}

test('range calendar keeps endpoint edits in a draft and applies both dates together', () => {
  const h = calendar();
  h.press('Select 2026-12-02 as start date');
  h.press('Select 2026-12-04 as end date');
  assert.equal(h.applied.length, 0);
  assert.equal(h.selected.length, 0);
  assert.equal(h.closed, 0);
  const selectedDays = all(h.render(), node => node.props.accessibilityLabel?.startsWith('Select 2026-12-') && node.props.accessibilityState?.selected);
  assert.equal(selectedDays.length, 3, 'the complete inclusive range is highlighted');
  h.press('Apply date range');
  assert.deepEqual(JSON.parse(JSON.stringify(h.applied)), [{ startDate: '2026-12-02', endDate: '2026-12-04' }]);
  assert.equal(h.closed, 1);
});

test('range endpoints can cover one day or be selected in reverse order safely', () => {
  const single = calendar();
  single.press('Select 2026-12-03 as start date');
  single.press('Select 2026-12-03 as end date');
  single.press('Apply date range');
  assert.equal(single.applied[0].startDate, '2026-12-03');
  assert.equal(single.applied[0].endDate, '2026-12-03');
  const reversed = calendar();
  reversed.press('Select 2026-12-05 as start date');
  reversed.press('Select 2026-12-02 as end date');
  reversed.press('Apply date range');
  assert.equal(reversed.applied[0].startDate, '2026-12-02');
  assert.equal(reversed.applied[0].endDate, '2026-12-05');
});

test('cancel discards the range draft and existing single-date selection still commits immediately', () => {
  const range = calendar();
  range.press('Select 2026-12-02 as start date');
  range.press('Cancel date range');
  assert.equal(range.applied.length, 0);
  assert.equal(range.closed, 1);
  const single = calendar({ range: false });
  single.press('Select 2026-12-03');
  assert.deepEqual(single.selected, ['2026-12-03']);
  assert.equal(single.closed, 1);
});

test('range selection stays open across a year boundary using only calendar navigation', () => {
  const h = calendar();
  assert.equal(all(h.render(), node => node.props.accessibilityLabel?.startsWith('Edit start date') || node.props.accessibilityLabel?.startsWith('Edit end date')).length, 0);
  h.press('Select 2026-12-30 as start date');
  h.press('Next period');
  h.press('Select 2027-01-03 as end date');
  assert.equal(h.closed, 0);
  h.press('Previous period');
  assert.ok(all(h.render(), node => node.props.accessibilityLabel === 'Select 2026-12-30 as start date').length);
  h.press('Next period');
  assert.ok(all(h.render(), node => node.props.accessibilityLabel === 'Select 2027-01-03 as start date').length);
  h.press('Apply date range');
  assert.equal(h.applied[0].startDate, '2026-12-30');
  assert.equal(h.applied[0].endDate, '2027-01-03');
});

test('iOS retains its native single calendar while range selection stays in the shared range calendar', () => {
  const single = calendar({ range: false, platform: 'ios' });
  assert.equal(all(single.render(), node => node.type === 'AppleGraphicalCalendar').length, 1);
  const range = calendar({ platform: 'ios' });
  assert.equal(all(range.render(), node => node.type === 'AppleGraphicalCalendar').length, 0);
  range.press('Select 2026-12-02 as start date');
  assert.equal(range.closed, 0);
});
