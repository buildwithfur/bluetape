import type { Tabs } from 'expo-router';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Text } from './Text';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { BAR, useBarGap } from '../bar';
import { useDayView } from '../dayView';
import { colors, fonts } from '../theme';
import { LineIcon, type LineIconName } from './LineIcon';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TABS: Record<string, { label: string; icon: LineIconName }> = {
  index: { label: 'nav.today', icon: 'today' },
  shopping: { label: 'nav.shopping', icon: 'shopping' },
  meals: { label: 'nav.meals', icon: 'meals' },
  notes: { label: 'nav.notes', icon: 'notes' },
};

/** Corners of the highlight. The bar's own run parallel to them. */
const CORNER = 16;
const INSET = 4;

/** How far the highlight goes past its tab before it settles. */
const PAST = 8;

/** The highlight behind the open tab. It slides there, a little too far, and back. */
function Highlight({ index, width }: { index: number; width: number }) {
  const x = useRef(new Animated.Value(index * width)).current;
  const at = useRef({ index, width });
  const still = useRef(false);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => {
      still.current = on;
    });
    const change = AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => {
      still.current = on;
    });
    return () => change.remove();
  }, []);

  useEffect(() => {
    const from = at.current;
    at.current = { index, width };
    const to = index * width;
    if (still.current || from.index === index) {
      x.setValue(to);
      return undefined;
    }
    const slide = Animated.sequence([
      Animated.timing(x, {
        toValue: to + Math.sign(index - from.index) * PAST,
        duration: 300,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(x, {
        toValue: to,
        duration: 160,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }),
    ]);
    slide.start();
    return () => slide.stop();
  }, [index, width, x]);

  return <Animated.View style={[styles.highlight, { width, transform: [{ translateX: x }] }]} />;
}

/** Lists fade out behind the bar. */
function Fade({ height }: { height: number }) {
  return (
    <View pointerEvents="none" style={[styles.fade, { height }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="tabBarFade" x1="0" y1="1" x2="0" y2="0">
            <Stop offset="0.38" stopColor={colors.background} stopOpacity={1} />
            <Stop offset="1" stopColor={colors.background} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#tabBarFade)" />
      </Svg>
    </View>
  );
}

function useKeyboardOpen() {
  // Not Keyboard.isVisible(): after signing in, the keyboard can still be on its way out, and
  // its "will hide" has already been sent. The bar would then stay away.
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const [show, hide] =
      Platform.OS === 'ios'
        ? (['keyboardWillShow', 'keyboardWillHide'] as const)
        : (['keyboardDidShow', 'keyboardDidHide'] as const);
    const shown = Keyboard.addListener(show, () => setOpen(true));
    const hidden = Keyboard.addListener(hide, () => setOpen(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return open;
}

/** The four tabs on a bar that floats over the list, and the button that adds a task beside it. */
export function TabBar({ state, emitter, navigateToTab }: TabBarProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const gap = useBarGap();
  // By hand: Android's own limit holds the letters back but not their line height.
  const grown = Math.min(useWindowDimensions().fontScale, 1.1);
  const { day, who } = useDayView();
  const [track, setTrack] = useState(0);
  const typing = useKeyboardOpen();
  if (typing) return null;

  const routes = state.routes.filter(({ name }) => TABS[name]);
  const open = state.routes[state.index];
  const onToday = open?.name === 'index';

  return (
    <View pointerEvents="box-none" style={styles.over}>
      <Fade height={gap + BAR + 24} />
      <View pointerEvents="box-none" style={[styles.row, { marginBottom: gap }]}>
        <View style={styles.pill}>
          <View style={styles.clip}>
            <View
              accessibilityRole="tablist"
              onLayout={({ nativeEvent }) => setTrack(nativeEvent.layout.width)}
              style={styles.track}
            >
              {track > 0 ? (
                <Highlight
                  index={routes.findIndex(({ key }) => key === open?.key)}
                  width={track / routes.length}
                />
              ) : null}
              {routes.map((route) => {
                const tab = TABS[route.name]!;
                const focused = route.key === open?.key;
                return (
                  <Pressable
                    key={route.key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: focused }}
                    accessibilityLabel={t(tab.label)}
                    onPress={() => {
                      const event = emitter.emit({
                        type: 'tabPress',
                        target: route.key,
                        canPreventDefault: true,
                      });
                      if (!focused && !event.defaultPrevented) navigateToTab(route.key);
                    }}
                    style={styles.tab}
                  >
                    <LineIcon
                      name={tab.icon}
                      size={24}
                      color={colors.textSecondary}
                      weight={focused ? 2.6 : 2}
                    />
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                      allowFontScaling={false}
                      style={[
                        styles.label,
                        { fontSize: 12 * grown, lineHeight: 17 * grown },
                        focused && styles.labelActive,
                      ]}
                    >
                      {t(tab.label)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('task.add')}
          onPress={() =>
            router.push({
              pathname: '/tasks/new',
              // Adding from a day starts on that day, for whoever is on show.
              params: onToday ? { day: day ?? undefined, who: who ?? undefined } : {},
            })
          }
          style={({ pressed }) => [styles.add, pressed && { backgroundColor: colors.accentHover }]}
        >
          <LineIcon name="add" size={30} color={colors.textOnAccent} weight={2.6} />
        </Pressable>
      </View>
    </View>
  );
}

const SHADE = '0 1px 2px rgba(12, 26, 48, 0.1), 0 10px 28px rgba(12, 26, 48, 0.18)';

const styles = StyleSheet.create({
  over: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  row: { flexDirection: 'row', gap: 8, marginHorizontal: 12 },
  pill: {
    flex: 1,
    height: BAR,
    borderRadius: CORNER + INSET,
    backgroundColor: colors.background,
    boxShadow: SHADE,
  },
  // Apart from the pill, whose shadow would be clipped as well.
  clip: { flex: 1, padding: INSET, borderRadius: CORNER + INSET, overflow: 'hidden' },
  track: { flex: 1, flexDirection: 'row' },
  highlight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: CORNER,
    backgroundColor: colors.tabTint,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 5,
  },
  label: {
    fontFamily: fonts.sansMedium,
    color: colors.textSecondary,
  },
  labelActive: { fontFamily: fonts.sansBold },
  add: {
    width: BAR,
    height: BAR,
    borderRadius: BAR / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
    boxShadow: SHADE,
  },
});
