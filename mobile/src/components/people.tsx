import type { FamilyMember } from '@bluetape/core/contracts';
import { StyleSheet, Text, View } from 'react-native';
import { byJoinDate } from '../day';
import { colors, fonts } from '../theme';

export interface Tape {
  color: string;
  /** Text colour that stays readable on the tape. */
  on: string;
}

const TAPES: Tape[] = [
  { color: colors.tapeBlue, on: colors.textOnAccent },
  { color: colors.tapeYellow, on: colors.ink },
  { color: colors.tapeCoral, on: colors.ink },
  { color: colors.tapeTeal, on: colors.textOnAccent },
  { color: colors.kraft, on: colors.ink },
];

/** Work that belongs to nobody in particular. */
export const PLAIN_TAPE: Tape = { color: colors.ink, on: colors.textOnAccent };

export interface Person {
  userId: string;
  name: string;
  you: boolean;
  role: FamilyMember['role'];
  tape: Tape;
}

export function toPeople(members: FamilyMember[]): Person[] {
  return byJoinDate(members).map((member, index) => ({
    userId: member.userId,
    name: member.displayName,
    you: member.you,
    role: member.role,
    tape: TAPES[index % TAPES.length] ?? PLAIN_TAPE,
  }));
}

/** A person drawn as a roll of their own tape. */
export function RollAvatar({ label, tape, size }: { label: string; tape: Tape; size: number }) {
  const band = Math.round(size * 0.16);
  return (
    <View
      accessible={false}
      style={[
        styles.roll,
        { width: size, height: size, borderRadius: size / 2, borderWidth: band, borderColor: tape.color },
      ]}
    >
      <View style={[styles.core, { borderRadius: size / 2, borderWidth: size > 36 ? 2 : 1 }]}>
        <Text allowFontScaling={false} style={[styles.initial, { fontSize: Math.round(size * 0.38) }]}>
          {label.trim().charAt(0).toUpperCase() || '?'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  roll: { backgroundColor: colors.background },
  core: { flex: 1, borderColor: colors.kraft, alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: fonts.sansBold, color: colors.ink, includeFontPadding: false },
});
