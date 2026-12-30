import { Children, createContext, isValidElement, useContext, type ReactNode } from 'react';
import { Platform, StyleSheet, Text as NativeText, type TextProps } from 'react-native';
import { tallText } from '../text';

/** Text in a line of text grows with that line. */
const InText = createContext(false);

/** Text grows to twice its size at most, and what is large already grows less. */
const growth = (fontSize: number) => Math.min(2, Math.max(1.3, 32 / fontSize));

function wordsOf(children: ReactNode): string {
  return Children.toArray(children)
    .map((child) =>
      isValidElement<{ children?: ReactNode }>(child)
        ? wordsOf(child.props.children)
        : String(child),
    )
    .join('');
}

/** All text in the app. Burmese gets the room it needs, whatever the style says. */
export function Text({
  style,
  words,
  letter = false,
  ...props
}: TextProps & {
  /** What it says, when a component inside holds the words. */
  words?: string;
  /** A single letter in the middle of something. The added room pushes it down on Android only. */
  letter?: boolean;
}) {
  const inText = useContext(InText);
  const {
    fontSize,
    lineHeight = 0,
    paddingTop,
    paddingVertical,
    padding,
  } = StyleSheet.flatten(style) ?? {};
  const asIs = letter && Platform.OS === 'android';
  const room = fontSize && !asIs ? tallText(words ?? wordsOf(props.children), fontSize) : undefined;
  const top = paddingTop ?? paddingVertical ?? padding;
  const text = (
    <NativeText
      maxFontSizeMultiplier={inText ? undefined : growth(fontSize ?? 14)}
      {...props}
      style={
        room
          ? [
              style,
              {
                lineHeight: Math.max(lineHeight, room.lineHeight),
                paddingTop: Math.max(typeof top === 'number' ? top : 0, room.paddingTop),
              },
            ]
          : style
      }
    />
  );
  return inText ? text : <InText.Provider value>{text}</InText.Provider>;
}
