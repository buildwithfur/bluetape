import * as Haptics from 'expo-haptics';
import { useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Animated,
  Dimensions,
  PanResponder,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type PanResponderGestureState,
} from 'react-native';
import { colors, fonts, spacing } from '../theme';

/** How far left a row is dragged before letting go deletes it. */
const FAR = 150;
/** Android's own back gesture starts this close to the edge. */
const EDGE = 24;

/** Clearly sideways, and to the left. Anything steeper is scrolling. */
function isSwipe(_event: GestureResponderEvent, { dx, dy, moveX }: PanResponderGestureState) {
  const startX = moveX - dx;
  return dx < -10 && -dx > 2 * Math.abs(dy) && startX < Dimensions.get('window').width - EDGE;
}

/** A row that a swipe to the left deletes. */
export function SwipeAway({
  enabled,
  onSwiping,
  onAway,
  children,
}: {
  enabled: boolean;
  /** The list must not scroll during a swipe. */
  onSwiping: (swiping: boolean) => void;
  onAway: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const x = useRef(new Animated.Value(0)).current;
  const latest = useRef({ enabled, onSwiping, onAway });
  latest.current = { enabled, onSwiping, onAway };

  const responder = useRef<ReturnType<typeof PanResponder.create>>(null);
  if (!responder.current) {
    let far = false;
    const settle = () => {
      latest.current.onSwiping(false);
      Animated.timing(x, { toValue: 0, duration: 180, useNativeDriver: true }).start();
    };
    responder.current = PanResponder.create({
      // Claimed before the buttons in the row, so a swipe that starts on one doesn't press it.
      onMoveShouldSetPanResponderCapture: (event, gesture) =>
        latest.current.enabled && isSwipe(event, gesture),
      onPanResponderGrant: () => {
        far = false;
        latest.current.onSwiping(true);
      },
      onPanResponderMove: (_event, { dx }) => {
        x.setValue(Math.min(0, dx));
        if (far === dx < -FAR) return;
        far = !far;
        void Haptics.selectionAsync().catch(() => undefined);
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_event, { dx }) => {
        if (dx < -FAR) {
          latest.current.onSwiping(false);
          latest.current.onAway();
        } else {
          settle();
        }
      },
      onPanResponderTerminate: settle,
    });
  }

  const { width } = Dimensions.get('window');
  return (
    <View style={styles.row} {...responder.current.panHandlers}>
      {children}
      {enabled ? (
        <Animated.View
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={[styles.cover, { left: width, width, transform: [{ translateX: x }] }]}
        >
          <Animated.Text
            style={[styles.label, { transform: [{ translateX: Animated.multiply(x, -1) }] }]}
          >
            {t('action.delete')}
          </Animated.Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { overflow: 'hidden' },
  cover: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: colors.errorText,
  },
  // Stays at the right edge of the row while the red slides in under it.
  label: {
    position: 'absolute',
    left: -100,
    width: 100 - spacing.lg,
    textAlign: 'right',
    fontFamily: fonts.sansBold,
    fontSize: 17,
    lineHeight: 23,
    color: colors.textOnAccent,
  },
});
