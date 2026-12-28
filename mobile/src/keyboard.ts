import { useEffect, useState } from 'react';
import { Keyboard, Platform, type ScrollViewProps } from 'react-native';

/**
 * For every scroll view near a text field. The iPhone keyboard has no key of its own to close it,
 * so dragging the page or tapping an empty part does. Buttons still work on the first tap.
 */
export const closesKeyboard = {
  keyboardShouldPersistTaps: 'handled',
  keyboardDismissMode: 'on-drag',
} as const satisfies ScrollViewProps;

/** Return adds what was typed and keeps the keyboard for the next one. With nothing typed, it closes it. */
export const submitForMore = (text: string) => (text.trim() ? 'submit' : 'blurAndSubmit');

/** Whether the keyboard is up, for leaving out what there is no room for beside it. */
export function useKeyboardUp(): boolean {
  const [up, setUp] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setUp(true));
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setUp(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return up;
}
