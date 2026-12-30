import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import { EVERYONE, NOBODY } from '../dayView';
import { colors, fonts } from '../theme';
import { NOBODY_TAPE, PLAIN_TAPE, RollAvatar, type Person } from './people';
import { PersonName } from './PersonName';

const EDGE = 14;
/** Five fit across the screen; more scroll. */
const ACROSS = 5;

export function PeopleFilter({
  people,
  nobody,
  selected,
  onSelect,
}: {
  people: Person[];
  /** Whether some work belongs to nobody. */
  nobody: boolean;
  selected: string;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const options = [
    { id: EVERYONE, name: t('today.everyone'), label: String(people.length), tape: PLAIN_TAPE },
    ...people.map((person) => ({
      id: person.userId,
      name: person.you ? t('person.me') : person.name,
      label: person.name,
      tape: person.tape,
    })),
    ...(nobody
      ? [{ id: NOBODY, name: t('task.nobody'), label: '?', tape: NOBODY_TAPE }]
      : []),
  ];
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.row}
      contentContainerStyle={styles.content}
    >
      {options.map((option) => {
        const on = option.id === selected;
        return (
          <Pressable
            key={option.id}
            accessibilityRole="button"
            accessibilityLabel={option.name}
            accessibilityState={{ selected: on }}
            onPress={() => onSelect(option.id)}
            style={[styles.person, { width: (width - EDGE * 2) / ACROSS }, on && styles.on]}
          >
            <RollAvatar label={option.label} tape={option.tape} size={40} />
            <PersonName name={option.name} style={styles.name} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexGrow: 0, flexShrink: 0, marginBottom: 12 },
  content: { paddingHorizontal: EDGE },
  person: {
    minHeight: 74,
    paddingHorizontal: 4,
    paddingVertical: 6,
    borderRadius: 16,
    // From the top, so that the rolls line up when some names are taller.
    alignItems: 'center',
    gap: 4,
  },
  on: { backgroundColor: colors.border },
  // As wide as there is room for: marks can reach past the last letter.
  name: {
    alignSelf: 'stretch',
    fontFamily: fonts.sansSemiBold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.ink,
    textAlign: 'center',
  },
});
