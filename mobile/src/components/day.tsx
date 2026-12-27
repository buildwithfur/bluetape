import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { shortDate } from '../dates';
import { clockParts, type DayItem } from '../day';
import { colors, fonts, type } from '../theme';
import { PLAIN_TAPE, RollAvatar, type Person } from './people';
import { Tape } from './Tape';
import { CheckCircle, ui } from './ui';

function useToggle(item: DayItem, onToggle: (item: DayItem) => void) {
  const { t } = useTranslation();
  return {
    checked: item.done,
    label: t(item.done ? 'today.markNotDone' : 'today.markDone', { title: item.title }),
    onPress: () => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      onToggle(item);
    },
  };
}

function useDetail() {
  const { t, i18n } = useTranslation();
  return (item: DayItem): string | null => {
    if (item.overdueSince) {
      return t('task.due', { date: shortDate(item.overdueSince, i18n.language) });
    }
    if (item.detail) return item.detail;
    return item.frequency ? t(`routine.section.${item.frequency}`) : null;
  };
}

export function DayRow({
  item,
  person,
  onToggle,
  onOpen,
}: {
  item: DayItem;
  person?: Person;
  onToggle: (item: DayItem) => void;
  onOpen?: (item: DayItem) => void;
}) {
  const detail = useDetail()(item);
  const toggle = useToggle(item, onToggle);
  const time = item.time ? clockParts(item.time) : null;
  return (
    <View style={ui.row}>
      <CheckCircle {...toggle} />
      <Pressable
        accessibilityRole={onOpen ? 'button' : 'text'}
        disabled={!onOpen}
        onPress={() => onOpen?.(item)}
        style={ui.rowText}
      >
        <Text style={[ui.rowTitle, item.done && ui.done]}>{item.title}</Text>
        {detail ? (
          <Text numberOfLines={2} style={type.meta}>
            {detail}
          </Text>
        ) : null}
      </Pressable>
      {time ? (
        <Text style={[styles.time, item.done && { color: colors.textSecondary }]}>
          {time.clock}
          <Text style={styles.half}> {time.half}</Text>
        </Text>
      ) : null}
      {person ? (
        <View accessible accessibilityLabel={person.name}>
          <RollAvatar label={person.name} tape={person.tape} size={32} />
        </View>
      ) : null}
    </View>
  );
}

/** A set time as a strip of the person's tape, torn at the right-hand end. */
export function TapeStrip({
  item,
  person,
  next = false,
  onToggle,
}: {
  item: DayItem;
  person?: Person;
  /** The next one to do reaches furthest across the screen. */
  next?: boolean;
  onToggle: (item: DayItem) => void;
}) {
  const detail = useDetail()(item);
  const toggle = useToggle(item, onToggle);
  const tape = person?.tape ?? PLAIN_TAPE;
  const time = clockParts(item.time ?? '00:00');
  const text = { color: tape.on };
  return (
    <View style={[styles.strip, item.done && styles.stripDone]}>
      <Tape color={tape.color} short={!next}>
        <Text style={[styles.stripTime, text]}>
          {time.clock}
          <Text style={styles.stripHalf}> {time.half}</Text>
        </Text>
        <View style={ui.rowText}>
          <Text style={[styles.stripTitle, text, item.done && styles.struck]}>{item.title}</Text>
          {detail ? (
            <Text numberOfLines={2} style={[styles.stripDetail, text]}>
              {detail}
            </Text>
          ) : null}
        </View>
        <CheckCircle {...toggle} color={tape.on} ring={tape.on} tick={tape.color} />
      </Tape>
    </View>
  );
}

const styles = StyleSheet.create({
  time: { fontFamily: fonts.display, fontSize: 19, lineHeight: 24, color: colors.ink },
  half: { fontFamily: fonts.sansMedium, fontSize: 13 },
  strip: { marginTop: 8 },
  stripDone: { opacity: 0.55 },
  stripTime: { width: 80, fontFamily: fonts.display, fontSize: 26, lineHeight: 30, letterSpacing: -0.5 },
  stripHalf: { fontFamily: fonts.sansSemiBold, fontSize: 14, letterSpacing: 0 },
  stripTitle: { fontFamily: fonts.sansBold, fontSize: 18, lineHeight: 22 },
  stripDetail: { fontFamily: fonts.sansMedium, fontSize: 14, lineHeight: 19 },
  struck: { textDecorationLine: 'line-through' },
});
