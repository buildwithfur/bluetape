import { useEffect, useState } from "react";
import { Keyboard, Platform, type ScrollViewProps } from "react-native";

/**
 * For every scroll view near a text field. The iPhone keyboard has no key of its own to close it,
 * so dragging the page or tapping an empty part does. Buttons still work on the first tap.
 */
export const closesKeyboard = {
  keyboardShouldPersistTaps: "handled",
  keyboardDismissMode: "on-drag",
} as const satisfies ScrollViewProps;

/** Return adds what was typed and keeps the keyboard for the next one. With nothing typed, it closes it. */
export const submitForMore = (text: string) =>
  text.trim() ? "submit" : "blurAndSubmit";

/** Whether the keyboard is up, for leaving out what there is no room for beside it. */
export function useKeyboardUp(): boolean {
  // Starts at false: a screen that opens while the keyboard is closing hears no more of it.
  const [up, setUp] = useState(false);
  useEffect(() => {
    const show = () => setUp(true);
    const hide = () => setUp(false);
    const ios = Platform.OS === "ios";
    const listeners = [
      Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", show),
      ...(ios ? [Keyboard.addListener("keyboardWillHide", hide)] : []),
      Keyboard.addListener("keyboardDidHide", hide),
    ];
    return () => listeners.forEach((listener) => listener.remove());
  }, []);
  return up;
}
