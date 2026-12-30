import { useWindowDimensions } from 'react-native';

/** Whether text is set so large that a line has no room for anything beside it. */
export const useLargeText = () => useWindowDimensions().fontScale > 1.4;
