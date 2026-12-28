import type { FamilyMember } from '@bluetape/core/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useMergePerson, useSettleMember } from '../api';
import { tallText } from '../text';
import { fonts, spacing, type } from '../theme';
import { FormError } from './form';
import { LineIcon } from './LineIcon';
import { DashedAvatar, type Person } from './people';
import { Tape, TapeButton } from './Tape';
import { ui } from './ui';

/**
 * Someone came by the family's own link while others were waited for. Asks
 * whether they are one of those, who then hands over their tasks and colour.
 */
export function SamePerson({
  member,
  waiting,
  tasksOf,
}: {
  member: FamilyMember;
  waiting: Person[];
  /** How many tasks they have; undefined while that is loading. */
  tasksOf: (userId: string) => number | undefined;
}) {
  const { t } = useTranslation();
  const merge = useMergePerson(member.familyId, member.userId);
  const settle = useSettleMember(member.familyId, member.userId);
  const [picked, setPicked] = useState<Person | null>(null);
  const { color, on } = (picked ?? waiting[0]!).tape;
  const ink = { color: on };
  const name = member.displayName;
  const button = { color, on };

  const count = picked ? (tasksOf(picked.userId) ?? 0) : 0;
  const question = !picked
    ? t('family.sameQuestion', { name })
    : count
      ? t('family.moveConfirm', { from: picked.name, to: name, count })
      : t('family.sameConfirm', { waiting: picked.name, name });

  return (
    <View style={styles.block}>
      <Tape color={color} size="label">
        <View style={styles.body} accessibilityLiveRegion="polite">
          <Text style={[type.title, ink, tallText(question, 24)]}>{question}</Text>
          {picked ? (
            <>
              <Text style={[styles.detail, ink, tallText(t('family.moveWarning'), 16)]}>
                {t('family.moveWarning')}
              </Text>
              <View style={styles.buttons}>
                <TapeButton
                  {...button}
                  label={t('action.cancel')}
                  onPress={() => {
                    merge.reset();
                    setPicked(null);
                  }}
                />
                <TapeButton
                  {...button}
                  filled
                  label={count ? t('family.move', { count }) : t('family.same')}
                  busy={merge.isPending}
                  onPress={() => merge.mutate(picked.userId)}
                />
              </View>
            </>
          ) : (
            <>
              <View>
                {waiting.map((person) => {
                  const tasks = tasksOf(person.userId);
                  const status = [
                    t('family.notJoined'),
                    tasks ? t('today.tasks', { count: tasks }) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <Pressable
                      key={person.userId}
                      accessibilityRole="button"
                      disabled={tasks === undefined}
                      onPress={() => setPicked(person)}
                      style={styles.person}
                    >
                      <DashedAvatar label={person.name} color={on} ink={on} size={48} />
                      <View style={ui.rowText}>
                        <Text style={[styles.name, ink, tallText(person.name, 18)]}>
                          {person.name}
                        </Text>
                        <Text style={[styles.status, ink, tallText(status, 15)]}>{status}</Text>
                      </View>
                      <LineIcon name="next" size={20} color={on} />
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.buttons}>
                <TapeButton
                  {...button}
                  label={t('family.different')}
                  busy={settle.isPending}
                  onPress={() => settle.mutate()}
                />
              </View>
            </>
          )}
        </View>
      </Tape>
      <View style={ui.content}>
        <FormError message={merge.isError || settle.isError ? t('common.saveFailed') : null} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Tape starts at the edge of the screen.
  block: { marginHorizontal: -spacing.page, gap: spacing.sm },
  body: { flex: 1, gap: 12, paddingVertical: 10 },
  detail: { fontFamily: fonts.sansMedium, fontSize: 16, lineHeight: 22 },
  buttons: { flexDirection: 'row', gap: 10 },
  person: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontFamily: fonts.sansBold, fontSize: 18, lineHeight: 24 },
  status: { fontFamily: fonts.sansMedium, fontSize: 15, lineHeight: 20 },
});
