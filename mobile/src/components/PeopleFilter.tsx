import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import { Text } from './Text';
import { EVERYONE, NOBODY } from '../dayView';
import { colors, fonts } from '../theme';
import { NOBODY_TAPE, PLAIN_TAPE, RollAvatar, type Person, type Tape } from './people';

const EDGE = 14;
/** Five fit across the screen; more scroll. */
const ACROSS = 5;

/** One of the people to choose from above a list. */
export function PersonTab({
  name,
  label = name,
  tape,
  waiting,
  on,
  width,
  onPress,
}: {
  name: string;
  /** What the initial is taken from. */
  label?: string;
  tape: Tape;
  waiting?: boolean;
  on: boolean;
  width: number;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[styles.person, { width }, on && styles.on]}
    >
      <RollAvatar label={label} tape={tape} waiting={waiting} size={40} />
      <Text numberOfLines={1} style={styles.name}>
        {name}
      </Text>
    </Pressable>
  );
}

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
    { id: EVERYONE, name: t('today.everyone'), label: String(people.length), tape: PLAIN_TAPE, waiting: false },
    ...people.map((person) => ({
      id: person.userId,
      name: person.you ? t('person.me') : person.name,
      label: person.name,
      tape: person.tape,
      waiting: person.waiting,
    })),
    ...(nobody
      ? [{ id: NOBODY, name: t('task.nobody'), label: '?', tape: NOBODY_TAPE, waiting: false }]
      : []),
  ];
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.row}
      contentContainerStyle={styles.content}
    >
      {options.map(({ id, ...option }) => (
        <PersonTab
          key={id}
          {...option}
          on={id === selected}
          width={(width - EDGE * 2) / ACROSS}
          onPress={() => onSelect(id)}
        />
      ))}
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
