import { useCallback, useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import {
  Keyboard,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { closesKeyboard } from '../keyboard';

/** Kept clear around a field, so its label or border shows as well. */
const CLEAR = 12;
/** Kept clear under a field when there is room, so the links found for it show as well. */
const UNDER = 68;
/** A line of text and the finger on it. */
const LINE = 36;

/**
 * The scrolling part of a form. It keeps the field being typed in above the keyboard, and follows
 * a long note as it grows. Goes in a KeyboardScreen, which makes room for the keyboard.
 */
export function FormScroll({
  children,
  style,
  contentStyle,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const content = useRef<ComponentRef<typeof View>>(null);
  const offset = useRef(0);
  /** Where an unfinished scroll is going. The next one counts from there, not from halfway. */
  const target = useRef<number | null>(null);
  const height = useRef(0);
  const contentHeight = useRef(0);
  const touchInField = useRef(0);

  /** `moved` is how far the text went down, or the room at the bottom shrank, since the last call. */
  const showField = useCallback((moved: number | null) => {
    if (!content.current) return;
    TextInput.State.currentlyFocusedInput()?.measureLayout(
      content.current,
      (_left, top, _width, fieldHeight) => {
        const from = target.current ?? offset.current;
        const end = from + height.current;
        const under = Math.min(UNDER, height.current - fieldHeight - CLEAR);
        const bottom = top + fieldHeight + under;
        let to = from;
        if (fieldHeight + 2 * CLEAR <= height.current) {
          if (bottom > end) to = bottom - height.current;
          else if (top - CLEAR < from) to = top - CLEAR;
        } else if (moved !== null) {
          // Too tall to show whole: the line being typed stays where it was.
          to = from + moved;
        } else {
          const line = top + touchInField.current + LINE;
          if (line > end) to = line - height.current;
        }
        const lowest = Math.max(0, contentHeight.current - height.current);
        to = Math.min(Math.max(0, to), lowest);
        if (to === from) return;
        target.current = to;
        scroll.current?.scrollTo({ y: to, animated: true });
      },
    );
  }, []);

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      target.current = null;
      showField(null);
    });
    return () => shown.remove();
  }, [showField]);

  return (
    <ScrollView
      {...closesKeyboard}
      ref={scroll}
      style={style}
      contentContainerStyle={styles.page}
      scrollEventThrottle={16}
      onScroll={(event) => {
        offset.current = event.nativeEvent.contentOffset.y;
        if (target.current !== null && Math.abs(offset.current - target.current) < 1) {
          target.current = null;
        }
      }}
      onScrollBeginDrag={() => {
        target.current = null;
      }}
      onLayout={(event) => {
        const shrank = height.current - event.nativeEvent.layout.height;
        height.current = event.nativeEvent.layout.height;
        if (shrank !== 0 && Keyboard.isVisible()) showField(shrank);
      }}
      onContentSizeChange={(_width, next) => {
        const grew = next - contentHeight.current;
        contentHeight.current = next;
        if (grew !== 0 && Keyboard.isVisible()) showField(grew);
      }}
    >
      <View
        ref={content}
        collapsable={false}
        style={contentStyle}
        onTouchStart={(event) => {
          touchInField.current = event.nativeEvent.locationY;
        }}
        onFocus={() => {
          if (Keyboard.isVisible()) showField(null);
        }}
      >
        {children}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({ page: { flexGrow: 1 } });
