import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { EMPTY_DRAWINGS } from '../drawings';
import { tallText } from '../text';
import { colors, fonts, spacing, type } from '../theme';

/** A flat drawing, cut to a rounded square. */
export function Drawing({ drawing, size }: { drawing: string; size: number }) {
  return (
    <View
      aria-hidden
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size / 4),
        overflow: 'hidden',
      }}
    >
      <SvgXml xml={`<svg viewBox="0 0 60 60">${drawing}</svg>`} width={size} height={size} />
    </View>
  );
}

/** A tab with nothing in it yet: a drawing, one line, and something to start with. */
export function Empty({
  drawing,
  title,
  detail,
  children,
}: {
  drawing: keyof typeof EMPTY_DRAWINGS;
  title: string;
  detail?: string;
  children?: ReactNode;
}) {
  return (
    <View style={styles.empty}>
      <Drawing drawing={EMPTY_DRAWINGS[drawing]} size={132} />
      <View style={styles.words}>
        <Text style={[styles.title, tallText(title, 24)]}>{title}</Text>
        {detail ? <Text style={[styles.detail, tallText(detail, 16)]}>{detail}</Text> : null}
      </View>
      {children}
    </View>
  );
}

/** A drawing that adds what it shows. */
export function DrawingButton({
  drawing,
  label,
  accessibilityLabel,
  disabled = false,
  onPress,
}: {
  drawing: string;
  label: string;
  accessibilityLabel: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, (pressed || disabled) && styles.faded]}
    >
      <Drawing drawing={drawing} size={68} />
      <Text style={[styles.label, tallText(label, 15)]}>{label}</Text>
    </Pressable>
  );
}

export function DrawingButtons({ children }: { children: ReactNode }) {
  return <View style={styles.buttons}>{children}</View>;
}

const styles = StyleSheet.create({
  empty: {
    alignItems: 'center',
    gap: 18,
    paddingHorizontal: spacing.page,
    paddingTop: spacing.xxl,
    paddingBottom: spacing.lg,
  },
  words: { alignItems: 'center', gap: spacing.sm },
  title: { ...type.title, textAlign: 'center' },
  detail: { ...type.body, color: colors.textSecondary, textAlign: 'center' },
  buttons: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    justifyContent: 'center',
  },
  // Four fit on the narrowest phone.
  button: {
    flex: 1,
    maxWidth: 86,
    paddingHorizontal: 1,
    alignItems: 'center',
    gap: 6,
  },
  label: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.ink,
    textAlign: 'center',
  },
  faded: { opacity: 0.6 },
});
