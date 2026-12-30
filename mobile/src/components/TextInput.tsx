import type { ComponentProps } from 'react';
import { StyleSheet, TextInput as NativeTextInput } from 'react-native';
import { growth } from '../largeText';

/** Every field in the app. What is typed grows as far as the text around it. */
export function TextInput(props: ComponentProps<typeof NativeTextInput>) {
  const { fontSize = 14 } = StyleSheet.flatten(props.style) ?? {};
  return <NativeTextInput maxFontSizeMultiplier={growth(fontSize)} {...props} />;
}
