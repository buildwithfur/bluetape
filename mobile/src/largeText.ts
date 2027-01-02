import { useWindowDimensions } from 'react-native';

/** Whether text is set so large that a line has no room for anything beside it. */
export const useLargeText = () => useWindowDimensions().fontScale > 1.4;

/** How far text of a size may grow: to twice that at most, and less for what is large already. */
export const growth = (fontSize: number) => Math.min(2, Math.max(1.3, 32 / fontSize));
