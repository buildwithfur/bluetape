import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Height of the tab bar and of the add button beside it. */
export const BAR = 64;

/** Taller than any gesture strip: Android's own three buttons. */
const BUTTONS = 40;

/** How far the bar floats above the bottom of the screen. */
export function useBarGap(): number {
  const { bottom } = useSafeAreaInsets();
  return bottom > BUTTONS ? bottom + 8 : 24;
}

/** The room a tab's list needs under its last row, so that the bar never covers it. */
export const useBarRoom = (): number => useBarGap() + BAR + 24;
