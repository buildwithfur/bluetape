import type { FamilyMember, NameRefusal } from '@bluetape/core/contracts';
import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAddPerson } from '../api';
import { nameTaken } from '../person';
import { tallText } from '../text';
import { colors, fonts, spacing } from '../theme';
import { FormError } from './form';
import { refusedBecause } from './LoginFields';
import { ui } from './ui';

/** A name with the button that saves it beside it. */
export function NameLine({
  value,
  onChange,
  action,
  tone = 'solid',
  busy,
  error,
  autoFocus,
  onSubmit,
}: {
  value: string;
  onChange: (value: string) => void;
  action: string;
  tone?: 'solid' | 'accent';
  busy: boolean;
  error: string | null;
  autoFocus?: boolean;
  /** From Return, gets the name as it stands in the field, which can be ahead of `value`. */
  onSubmit: (name?: string) => void;
}) {
  const { t } = useTranslation();
  const empty = !value.trim();
  const ink = empty ? colors.textSecondary : colors.textOnAccent;
  const fill = tone === 'accent' ? colors.accent : colors.ink;
  return (
    <View style={styles.block}>
      <View style={styles.line}>
        <TextInput
          value={value}
          onChangeText={onChange}
          onSubmitEditing={({ nativeEvent: { text } }) => {
            if (text.trim() && !busy) onSubmit(text);
          }}
          accessibilityLabel={t('login.name')}
          placeholder={t('login.name')}
          placeholderTextColor={colors.textSecondary}
          autoCapitalize="words"
          autoCorrect={false}
          autoFocus={autoFocus}
          maxLength={100}
          returnKeyType="done"
          submitBehavior="submit"
          style={[ui.input, styles.input]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action}
          accessibilityState={{ disabled: empty || busy, busy }}
          disabled={empty || busy}
          onPress={() => onSubmit()}
          style={[styles.button, { backgroundColor: empty ? colors.border : fill }]}
        >
          {busy ? (
            <ActivityIndicator color={ink} />
          ) : (
            <Text style={[styles.buttonText, { color: ink }, tallText(action, 17)]}>{action}</Text>
          )}
        </Pressable>
      </View>
      <FormError message={error} />
    </View>
  );
}

/** What is wrong with a name that was refused, as the family sees it. */
export function useNameProblem(members: FamilyMember[], except?: string) {
  const { t } = useTranslation();
  const taken = (name: string) => t('family.nameTakenError', { name: name.trim() });
  return {
    /** Found before sending it. */
    before: (name: string): string | null => {
      if (!name.trim()) return t('family.nameRequired');
      return nameTaken(members, name, except) ? taken(name) : null;
    },
    after: (name: string, error: unknown): string =>
      refusedBecause<NameRefusal>(error) === 'nameTaken' ? taken(name) : t('common.saveFailed'),
  };
}

/** A name being typed to add someone to the family. */
export function useNewPerson(familyId: string, members: FamilyMember[]) {
  const add = useAddPerson(familyId);
  const problem = useNameProblem(members);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  // What was typed last: a quick tap comes before the screen has drawn the final letters.
  // Trying again sends the same request, so nobody is added twice.
  const latest = useRef({ name: '', requestId: '' });

  const change = (next: string) => {
    latest.current = { name: next, requestId: randomUUID() };
    setName(next);
    setError(null);
  };
  return {
    typed: name.trim() !== '' || add.isPending,
    /** The same, asked at the moment of a tap. */
    hasName: () => latest.current.name.trim() !== '',
    clear: () => change(''),
    line: { value: name, onChange: change, busy: add.isPending, error },
    /** The person, or null when they could not be added and the line says why. */
    add: async (submitted?: string): Promise<FamilyMember | null> => {
      if (submitted !== undefined && submitted !== latest.current.name) change(submitted);
      const { name: typed, requestId } = latest.current;
      const wrong = problem.before(typed);
      setError(wrong);
      if (wrong) return null;
      // Empty at once: the next name may be typed while this one is being saved.
      change('');
      try {
        return await add.mutateAsync({ requestId, displayName: typed.trim() });
      } catch (cause) {
        if (!latest.current.name) {
          latest.current = { name: typed, requestId };
          setName(typed);
        }
        setError(problem.after(typed, cause));
        return null;
      }
    },
  };
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  line: { flexDirection: 'row', gap: spacing.sm },
  input: { flex: 1, minWidth: 0, fontFamily: fonts.sansSemiBold, fontSize: 18 },
  button: {
    minHeight: 52,
    minWidth: 72,
    paddingHorizontal: spacing.page,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontFamily: fonts.sansBold, fontSize: 17, lineHeight: 24 },
});
