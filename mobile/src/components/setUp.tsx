import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { useKeyboardUp } from '../keyboard';
import { tallText } from '../text';
import { colors, fonts, spacing, type } from '../theme';
import type { useSetUp } from '../useSetUp';
import { AgeSwitch } from './AgeSwitch';
import { Group } from './Choices';
import { FormError } from './form';
import { tapeAt, type Tape as PersonTape } from './people';
import { Tape } from './Tape';

const STEPS = 3;

/** The steps so far as pieces of tape, with room for a button beside them. */
export function StepBar({ step, children }: { step: number; children?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <View style={styles.bar}>
      <View
        accessible
        accessibilityLabel={t('start.step', { step, count: STEPS })}
        style={styles.pieces}
      >
        {Array.from({ length: STEPS }, (_, index) =>
          index < step ? (
            <Svg key={index} width={34} height={12} viewBox="0 0 34 12">
              <Polygon
                points="0,0 34,0 31,2 33.5,4 30.5,6 33.5,8 31,10 34,12 0,12"
                fill={colors.tapeBlue}
              />
            </Svg>
          ) : (
            <View key={index} style={styles.ahead} />
          ),
        )}
      </View>
      {children}
    </View>
  );
}

/** The large strip a screen opens with. */
export function TitleTape({ title, tape = tapeAt(0) }: { title: string; tape?: PersonTape }) {
  return (
    <Tape color={tape.color} size="label">
      <Text accessibilityRole="header" style={[styles.title, { color: tape.on }, tallText(title, 34), styles.titleRoom]}>
        {title}
      </Text>
    </Tape>
  );
}

export function TextField({
  label,
  error,
  ...input
}: TextInputProps & { label: string; error: string | null }) {
  return (
    <Group label={label}>
      <TextInput
        accessibilityLabel={label}
        autoCorrect={false}
        maxLength={100}
        {...input}
        style={styles.input}
      />
      <FormError message={error} />
    </Group>
  );
}

export function NameField({ setUp }: { setUp: ReturnType<typeof useSetUp> }) {
  const { t } = useTranslation();
  if (!setUp.asks?.name) return null;
  return (
    <TextField
      label={t('login.yourName')}
      value={setUp.name}
      onChangeText={setUp.setName}
      autoCapitalize="words"
      autoComplete="name"
      error={setUp.nameMissing ? t('family.nameRequired') : null}
    />
  );
}

/** The foot of a set-up screen. The age rule stands above the button, so its error is in sight. */
export function SetUpFooter({
  setUp,
  error,
  button,
  children,
}: {
  setUp: ReturnType<typeof useSetUp>;
  error: string | null;
  button: ReactNode;
  /** Other ways on, left out while typing. */
  children: ReactNode;
}) {
  const typing = useKeyboardUp();
  return (
    <View style={styles.footer}>
      {setUp.asks?.age && !typing ? (
        <AgeSwitch value={setUp.agreed} onChange={setUp.setAgreed} missing={setUp.ageMissing} />
      ) : null}
      <FormError message={error} />
      {button}
      {typing ? null : children}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: 48,
    marginTop: spacing.md,
    paddingHorizontal: spacing.page,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pieces: { flexDirection: 'row', gap: 5 },
  ahead: { width: 34, height: 12, borderRadius: 2, backgroundColor: colors.border },
  titleRoom: { flex: 1, paddingTop: spacing.lg, paddingBottom: spacing.lg },
  title: {
    ...type.largeTitle,
    fontSize: 34,
    lineHeight: 40,
  },
  input: {
    minHeight: 54,
    paddingHorizontal: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.outline,
    borderRadius: 14,
    backgroundColor: colors.background,
    fontFamily: fonts.sansSemiBold,
    fontSize: 18,
    color: colors.ink,
  },
  footer: { gap: 10, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
});
