import { Children, isValidElement, type ReactNode } from 'react';
import { Platform, StyleSheet, Text as NativeText, type TextProps } from 'react-native';
import { tallText } from '../text';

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
  return (
    <NativeText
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
}
