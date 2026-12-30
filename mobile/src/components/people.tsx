import type { FamilyMember } from '@bluetape/core/contracts';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { byJoinDate } from '../day';
import { colors, fonts } from '../theme';

export interface Tape {
  color: string;
  /** Text colour that stays readable on the tape. */
  on: string;
  /** The tape thinned out, to light up a row. */
  glow: string;
}

const TAPES: Tape[] = [
  { color: colors.tapeBlue, on: colors.textOnAccent, glow: colors.accentGlow },
  { color: colors.tapeYellow, on: colors.ink, glow: '#FFC93359' },
  { color: colors.tapeCoral, on: colors.ink, glow: '#FF846644' },
  { color: colors.tapeTeal, on: colors.textOnAccent, glow: '#0B766C33' },
  { color: colors.kraft, on: colors.ink, glow: '#D9B27C55' },
];

/** Work that belongs to nobody in particular. */
export const PLAIN_TAPE: Tape = {
  color: colors.ink,
  on: colors.textOnAccent,
  glow: '#0C1A301F',
};

export const NOBODY_TAPE: Tape = { color: colors.border, on: colors.ink, glow: colors.border };

export interface Person {
  userId: string;
  name: string;
  you: boolean;
  role: FamilyMember['role'];
  /** Quiet hours don't count for them. */
  alwaysRings: boolean;
  /** Whether a phone of theirs may ring. */
  canRing: boolean;
  tape: Tape;
}

export function toPeople(members: FamilyMember[]): Person[] {
  return byJoinDate(members).map((member, index) => ({
    userId: member.userId,
    name: member.displayName,
    you: member.you,
    role: member.role,
    alwaysRings: member.alwaysRings,
    canRing: member.canRing,
    tape: TAPES[index % TAPES.length] ?? PLAIN_TAPE,
  }));
}

/** You last: work is mostly set for the others. */
export const othersFirst = (people: Person[]): Person[] => [
  ...people.filter((person) => !person.you),
  ...people.filter((person) => person.you),
];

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
        <Text allowFontScaling={false} letter style={[styles.initial, { fontSize: Math.round(size * 0.38) }]}>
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
