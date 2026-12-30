import type { FamilyMember } from '@bluetape/core/contracts';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import Svg, { Circle } from 'react-native-svg';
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
  /** The language they read in. */
  locale: string;
  tape: Tape;
  /** Added by name, and not here yet. */
  waiting: boolean;
}

/** The tape of whoever stands at this place in the family, by when they joined. */
export const tapeAt = (place: number): Tape => TAPES[place % TAPES.length] ?? PLAIN_TAPE;

export function toPeople(members: FamilyMember[]): Person[] {
  return byJoinDate(members).map((member, index) => ({
    userId: member.userId,
    name: member.displayName,
    you: member.you,
    role: member.role,
    tape: tapeAt(index),
    waiting: member.waiting,
    alwaysRings: member.alwaysRings,
    canRing: member.canRing,
    locale: member.locale,
  }));
}

/** You last: work is mostly set for the others. */
export const othersFirst = (people: Person[]): Person[] => [
  ...people.filter((person) => !person.you),
  ...people.filter((person) => person.you),
];

/** A dash and the gap after it, in line widths. */
const DASH = 1.9;
const GAP = 1.2;

/** A person who hasn't joined: only the outline of their roll. */
export function DashedAvatar({
  label,
  color,
  ink = colors.ink,
  size,
}: {
  label: string;
  color: string;
  ink?: string;
  size: number;
}) {
  const line = Math.max(2, size * 0.06);
  const radius = (size - line) / 2;
  const around = 2 * Math.PI * radius;
  // A whole number of dashes, so that the ends meet.
  const dash = around / Math.round(around / (line * (DASH + GAP)));
  return (
    <View accessible={false} style={[styles.dashed, { width: size, height: size }]}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={line}
          strokeDasharray={[(dash * DASH) / (DASH + GAP), (dash * GAP) / (DASH + GAP)]}
        />
      </Svg>
      <Initial label={label} size={size} color={ink} />
    </View>
  );
}

/** The first letter of a name, or the whole of a number. */
function Initial({ label, size, color }: { label: string; size: number; color: string }) {
  return (
    <Text allowFontScaling={false} letter style={[styles.initial, { color, fontSize: Math.round(size * 0.38) }]}>
      {/^\s*(\d+|\S)/.exec(label)?.[1]?.toUpperCase() ?? '?'}
    </Text>
  );
}

/** A person drawn as a roll of their own tape. */
export function RollAvatar({
  label,
  tape,
  size,
  waiting = false,
}: {
  label: string;
  tape: Tape;
  size: number;
  waiting?: boolean;
}) {
  if (waiting) return <DashedAvatar label={label} color={tape.color} size={size} />;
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
        <Initial label={label} size={size} color={colors.ink} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  roll: { backgroundColor: colors.background },
  core: { flex: 1, borderColor: colors.kraft, alignItems: 'center', justifyContent: 'center' },
  dashed: { alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: fonts.sansBold, includeFontPadding: false },
});
