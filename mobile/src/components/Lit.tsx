import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors } from '../theme';

const LIT_MS = 3000;
const FADE_MS = 900;

/** For rows that are nobody's in particular. */
export const LIT_COLOR = `${colors.accent}2E`;

/** Colour behind a row that was just saved. It stays a moment, then fades. */
function Glow({ color, onEnd }: { color: string; onEnd: () => void }) {
  const opacity = useRef(new Animated.Value(1)).current;
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    const fade = Animated.timing(opacity, {
      toValue: 0,
      delay: LIT_MS,
      duration: FADE_MS,
      useNativeDriver: true,
    });
    fade.start(({ finished }) => {
      if (finished) end.current();
    });
    return () => fade.stop();
  }, [opacity]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity }]}
    />
  );
}

export interface Lit {
  color: string;
  /** Called with the row once it is laid out, to bring it into view. */
  onShow: (row: ComponentRef<typeof View>) => void;
  onEnd: () => void;
}

/** Brings itself into view and glows while it holds what was just saved. */
export function LitView({
  lit,
  style,
  children,
}: {
  lit?: Lit;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const view = useRef<ComponentRef<typeof View>>(null);
  const isLit = Boolean(lit);
  const show = useRef(lit?.onShow);
  show.current = lit?.onShow;
  useEffect(() => {
    if (!isLit) return undefined;
    // The list has its final height one frame after the row appears.
    const frame = requestAnimationFrame(() => {
      if (view.current) show.current?.(view.current);
    });
    return () => cancelAnimationFrame(frame);
  }, [isLit]);
  return (
    <View ref={view} collapsable={false} style={style}>
      {lit ? <Glow color={lit.color} onEnd={lit.onEnd} /> : null}
      {children}
    </View>
  );
}
