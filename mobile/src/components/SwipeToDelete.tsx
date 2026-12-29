import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Animated,
  Dimensions,
  PanResponder,
  Pressable,
  StyleSheet,
  View,
  type PanResponderGestureState,
} from 'react-native';
import { Text } from './Text';
import { colors, fonts } from '../theme';

/** How far an open row has moved: the width of its Delete button. */
const OPEN = 104;
/** A quick flick, in pixels per millisecond, opens or closes a row however short it is. */
const FLICK = 0.3;
/** Android's own back gesture starts this close to the edge. */
const EDGE = 24;

/** Clearly sideways. Anything steeper is scrolling. */
function isSwipe(open: boolean, { dx, dy, moveX }: PanResponderGestureState) {
  if (Math.abs(dx) < 10 || Math.abs(dx) < 2 * Math.abs(dy)) return false;
  return open || (dx < 0 && moveX - dx < Dimensions.get('window').width - EDGE);
}

/** A row that a swipe to the left slides aside, to show its Delete button. */
export function SwipeToDelete({
  name,
  enabled,
  open,
  onOpen,
  onSwiping,
  onDelete,
  children,
}: {
  name: string;
  enabled: boolean;
  /** Held by the list, so that one row at a time is open. */
  open: boolean;
  onOpen: (open: boolean) => void;
  /** The list must not scroll during a swipe. */
  onSwiping: (swiping: boolean) => void;
  onDelete: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const x = useRef(new Animated.Value(0)).current;
  const [aside, setAside] = useState(false);

  const slide = (toOpen: boolean) =>
    Animated.timing(x, {
      toValue: toOpen ? -OPEN : 0,
      duration: 180,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !toOpen) setAside(false);
    });

  const latest = useRef({ enabled, open, onOpen, onSwiping, slide });
  latest.current = { enabled, open, onOpen, onSwiping, slide };

  useEffect(() => latest.current.slide(open), [open]);

  const responder = useRef<ReturnType<typeof PanResponder.create>>(null);
  if (!responder.current) {
    let start = 0;
    const place = (dx: number) => Math.max(-OPEN, Math.min(0, start + dx));
    const settle = (toOpen: boolean) => {
      const { open: wasOpen, onOpen: tell, onSwiping: swiping, slide: move } = latest.current;
      swiping(false);
      move(toOpen);
      if (toOpen === wasOpen) return;
      tell(toOpen);
      if (toOpen) void Haptics.selectionAsync().catch(() => undefined);
    };
    responder.current = PanResponder.create({
      // Claimed before the buttons in the row, so a swipe that starts on one doesn't press it.
      onMoveShouldSetPanResponderCapture: (_event, gesture) =>
        latest.current.enabled && isSwipe(latest.current.open, gesture),
      onPanResponderGrant: () => {
        start = latest.current.open ? -OPEN : 0;
        setAside(true);
        latest.current.onSwiping(true);
      },
      onPanResponderMove: (_event, { dx }) => x.setValue(place(dx)),
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_event, { dx, vx }) =>
        settle(Math.abs(vx) > FLICK ? vx < 0 : place(dx) < -OPEN / 2),
      onPanResponderTerminate: () => settle(latest.current.open),
    });
  }

  return (
    <View style={styles.row} {...responder.current.panHandlers}>
      {aside ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t('action.delete')}: ${name}`}
          onPress={onDelete}
          style={({ pressed }) => [styles.delete, pressed && { opacity: 0.85 }]}
        >
          <Text numberOfLines={1} adjustsFontSizeToFit style={styles.label}>
            {t('action.delete')}
          </Text>
        </Pressable>
      ) : null}
      <Animated.View style={[aside && styles.aside, { transform: [{ translateX: x }] }]}>
        {children}
        {open ? (
          // A tap on an open row closes it, and presses nothing in it.
          <Pressable
            accessible={false}
            importantForAccessibility="no"
            onPress={() => onOpen(false)}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { overflow: 'hidden' },
  // Hides the button behind it until the row has moved.
  aside: { backgroundColor: colors.background },
  delete: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: OPEN,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.errorText,
  },
  label: { fontFamily: fonts.sansBold, fontSize: 17, lineHeight: 23, color: colors.textOnAccent },
});
