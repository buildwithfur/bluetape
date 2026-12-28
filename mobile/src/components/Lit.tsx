import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import {
  Animated,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollView,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

const LIT_MS = 3000;
const FADE_MS = 900;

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

/** Lets a scrolling page bring a lit row on screen. `list` goes on the ScrollView, `content` on the view in it. `covered` is how much of its foot lies behind the tab bar. */
export function useBringIntoView(covered = 0) {
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const content = useRef<ComponentRef<typeof View>>(null);
  const seen = useRef({ top: 0, height: 0 });
  return {
    content,
    list: {
      ref: list,
      scrollEventThrottle: 32,
      onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        seen.current.top = event.nativeEvent.contentOffset.y;
      },
      onLayout: (event: LayoutChangeEvent) => {
        seen.current.height = event.nativeEvent.layout.height;
      },
    },
    bringIntoView: (row: ComponentRef<typeof View>) => {
      if (!content.current) return;
      row.measureLayout(content.current, (_x, top, _width, height) => {
        const from = seen.current.top;
        const tall = seen.current.height - covered;
        if (top >= from && top + height <= from + tall) return;
        list.current?.scrollTo({ y: Math.max(0, top - tall / 3), animated: true });
      });
    },
  };
}
