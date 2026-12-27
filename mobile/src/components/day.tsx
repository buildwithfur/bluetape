import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { shortDate } from '../dates';
import { clockParts, type DayItem } from '../day';
import { colors, fonts, hairline, spacing, type } from '../theme';
import { PLAIN_TAPE, RollAvatar, type Person } from './people';

function Check({
  item,
  onToggle,
  color = colors.accent,
  ring = colors.outline,
  tick = colors.textOnAccent,
}: {
  item: DayItem;
  onToggle: (item: DayItem) => void;
  color?: string;
  ring?: string;
  tick?: string;
}) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: item.done }}
      accessibilityLabel={t(item.done ? 'today.markNotDone' : 'today.markDone', { title: item.title })}
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        onToggle(item);
      }}
      style={styles.checkTouch}
    >
      <View
        style={[
          styles.check,
          { borderColor: item.done ? color : ring },
          item.done && { backgroundColor: color },
        ]}
      >
        {item.done ? <Ionicons name="checkmark" size={18} color={tick} /> : null}
      </View>
    </Pressable>
  );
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

export function DaySection({ title, aside }: { title: string; aside?: string }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={type.section}>
        {title}
      </Text>
      {aside ? <Text style={styles.aside}>{aside}</Text> : null}
    </View>
  );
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
  const time = item.time ? clockParts(item.time) : null;
  return (
    <View style={styles.row}>
      <Check item={item} onToggle={onToggle} />
      <Pressable
        accessibilityRole={onOpen ? 'button' : 'text'}
        disabled={!onOpen}
        onPress={() => onOpen?.(item)}
        style={styles.rowText}
      >
        <Text style={[styles.title, item.done && styles.titleDone]}>{item.title}</Text>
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
  onToggle,
}: {
  item: DayItem;
  person?: Person;
  onToggle: (item: DayItem) => void;
}) {
  const detail = useDetail()(item);
  const tape = person?.tape ?? PLAIN_TAPE;
  const time = clockParts(item.time ?? '00:00');
  const text = { color: tape.on };
  return (
    <View style={[styles.strip, item.done && styles.stripDone]}>
      <View style={[styles.stripBody, { backgroundColor: tape.color }]}>
        <Text style={[styles.stripTime, text]}>
          {time.clock}
          <Text style={styles.stripHalf}> {time.half}</Text>
        </Text>
        <View style={styles.rowText}>
          <Text style={[styles.stripTitle, text, item.done && styles.struck]}>{item.title}</Text>
          {detail ? (
            <Text numberOfLines={2} style={[styles.stripDetail, text]}>
              {detail}
            </Text>
          ) : null}
        </View>
        <Check item={item} onToggle={onToggle} color={tape.on} ring={tape.on} tick={tape.color} />
      </View>
      <Svg width={8} height="100%" viewBox="0 0 8 100" preserveAspectRatio="none" style={styles.torn}>
        <Polygon
          points="0,0 8,0 3,9 7,20 1,31 6,43 0,55 5,66 1,78 7,89 3,100 0,100"
          fill={tape.color}
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.page,
    marginTop: spacing.page,
    marginBottom: 2,
  },
  aside: { ...type.meta, fontSize: 15 },
  row: {
    minHeight: 56,
    marginHorizontal: spacing.page,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  rowText: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.sansMedium, fontSize: 17, lineHeight: 22, color: colors.ink },
  titleDone: { color: colors.textSecondary, textDecorationLine: 'line-through' },
  struck: { textDecorationLine: 'line-through' },
  time: { fontFamily: fonts.display, fontSize: 19, lineHeight: 24, color: colors.ink },
  half: { fontFamily: fonts.sansMedium, fontSize: 13 },
  checkTouch: { width: 44, height: 44, marginLeft: -8, alignItems: 'center', justifyContent: 'center' },
  check: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  strip: { flexDirection: 'row', marginRight: 14, marginTop: spacing.sm },
  stripDone: { opacity: 0.55 },
  stripBody: {
    flex: 1,
    minHeight: 68,
    paddingVertical: 10,
    paddingLeft: spacing.page,
    paddingRight: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stripTime: { width: 84, fontFamily: fonts.display, fontSize: 26, lineHeight: 30, letterSpacing: -0.5 },
  stripHalf: { fontFamily: fonts.sansSemiBold, fontSize: 14, letterSpacing: 0 },
  stripTitle: { fontFamily: fonts.sansBold, fontSize: 18, lineHeight: 22 },
  stripDetail: { fontFamily: fonts.sansMedium, fontSize: 14, lineHeight: 19 },
  torn: { marginLeft: -0.5 },
});
