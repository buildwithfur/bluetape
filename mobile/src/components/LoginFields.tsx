import { AppError } from '@bluetape/core/api';
import type { LoginRefusal } from '@bluetape/core/contracts';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { newPassword } from '../password';
import { colors, fonts, spacing } from '../theme';
import { Group } from './Choices';
import { DetailBar } from './DetailBar';
import { FormError, PillButton } from './form';
import { LineIcon } from './LineIcon';
import { ui } from './ui';
import { closesKeyboard } from '../keyboard';

/** What Clerk would not take, when that is why it failed. */
export function refusedBecause(error: unknown): LoginRefusal | null {
  if (!(error instanceof AppError)) return null;
  return (error.details as { reason?: LoginRefusal } | undefined)?.reason ?? null;
}

/** A page of fields with its one button always in reach. */
export function LoginPage({
  title,
  action,
  busy,
  error,
  onSubmit,
  children,
}: {
  title: string;
  action: string;
  busy: boolean;
  error: string | null;
  onSubmit: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <SafeAreaView style={ui.screen}>
      <KeyboardAvoidingView
        style={ui.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <DetailBar title={title} />
        <ScrollView contentContainerStyle={styles.content} {...closesKeyboard}>
          {children}
        </ScrollView>
        <View style={styles.footer}>
          <FormError message={error} />
          <PillButton
            tone="accent"
            label={error ? t('action.retry') : action}
            busy={busy}
            onPress={onSubmit}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function LoginField({
  label,
  error,
  trailing,
  ...input
}: TextInputProps & { label: string; error?: string | null; trailing?: ReactNode }) {
  return (
    <Group label={label}>
      <View>
        <TextInput
          accessibilityLabel={label}
          autoCorrect={false}
          {...input}
          style={[ui.input, styles.input, trailing ? styles.withButton : null]}
        />
        {trailing}
      </View>
      <FormError message={error ?? null} />
    </Group>
  );
}

/** A password made for someone else: shown, and easy to swap for another. */
export function MadePasswordField({
  label,
  value,
  error,
  onChange,
}: {
  label: string;
  value: string;
  error: string | null;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <LoginField
      label={label}
      value={value}
      error={error}
      onChangeText={onChange}
      autoCapitalize="none"
      autoComplete="off"
      maxLength={72}
      trailing={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('login.another')}
          onPress={() => onChange(newPassword())}
          style={styles.button}
        >
          <LineIcon name="refresh" />
        </Pressable>
      }
    />
  );
}

/** A password only its owner knows. */
export function OwnPasswordField(props: TextInputProps & { label: string; error?: string | null }) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  return (
    <LoginField
      {...props}
      secureTextEntry={!shown}
      autoCapitalize="none"
      trailing={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(shown ? 'auth.hidePassword' : 'auth.showPassword')}
          onPress={() => setShown((value) => !value)}
          style={styles.button}
        >
          <Ionicons
            name={shown ? 'eye-off-outline' : 'eye-outline'}
            size={22}
            color={colors.ink}
          />
        </Pressable>
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { gap: 22, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
  footer: { gap: 10, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
  input: { minHeight: 54, fontFamily: fonts.sansSemiBold, fontSize: 18 },
  withButton: { paddingRight: 56 },
  button: {
    position: 'absolute',
    right: 5,
    top: 5,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
