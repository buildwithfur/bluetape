import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme';

/**
 * A screen that ends where the keyboard begins, so the button at its foot stays in sight.
 *
 * On iPhone, KeyboardAvoidingView measures from its parent, not from the glass. A form that opens
 * as a sheet starts lower down, and the keyboard covered its button by that much. Every screen here
 * reaches the bottom of the glass, so the keyboard's own height is the room it needs.
 */
export function KeyboardScreen({ children }: { children: ReactNode }) {
  return (
    <SafeAreaView edges={Platform.OS === 'ios' ? ['top'] : undefined} style={styles.screen}>
      {Platform.OS === 'ios' ? (
        <AboveKeyboard>{children}</AboveKeyboard>
      ) : (
        <KeyboardAvoidingView style={styles.screen} behavior="height">
          {children}
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

function AboveKeyboard({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [keyboard, setKeyboard] = useState(() => Keyboard.metrics()?.height ?? 0);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', (event) => {
      Keyboard.scheduleLayoutAnimation(event);
      setKeyboard(event.endCoordinates.height);
    });
    const hide = Keyboard.addListener('keyboardWillHide', (event) => {
      Keyboard.scheduleLayoutAnimation(event);
      setKeyboard(0);
    });
    // A keyboard that was already closing when this screen opened sends only this.
    const hidden = Keyboard.addListener('keyboardDidHide', () => setKeyboard(0));
    return () => {
      show.remove();
      hide.remove();
      hidden.remove();
    };
  }, []);

  return (
    <View style={[styles.screen, { paddingBottom: Math.max(insets.bottom, keyboard) }]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
});
