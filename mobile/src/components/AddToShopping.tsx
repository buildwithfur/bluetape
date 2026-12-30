import { STARTER_PANTRY } from '@bluetape/core/contracts/pantry';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAddToShopping, usePantry, useShopping } from '../api';
import { useLargeText } from '../largeText';
import { usePictures } from '../pictures';
import { shoppingChoices, type Choice, type SavedLine } from '../shoppingChoices';
import { colors, fonts, hairline, radius, spacing, type } from '../theme';
import { FormError, PillButton } from './form';
import { LineIcon } from './LineIcon';
import { Text } from './Text';
import { RowPicture } from './ThingPicture';
import { StateView } from './ui';

function ChoiceRow({
  choice: { name, amount, place, item },
  picked,
  onPress,
}: {
  choice: Choice;
  picked: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const picture = usePictures().ofName(item.name);
  const listed = place === 'listed';
  const about = listed ? t('shopping.listed') : amount;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={[name, about].filter(Boolean).join(', ')}
      accessibilityState={{ checked: picked || listed, disabled: listed }}
      disabled={listed}
      onPress={onPress}
      style={styles.row}
    >
      <View
        style={[
          styles.box,
          picked && { borderColor: colors.accent, backgroundColor: colors.accent },
          listed && { borderColor: colors.borderStrong, backgroundColor: colors.borderStrong },
        ]}
      >
        {picked || listed ? (
          <LineIcon name="check" size={18} color={colors.textOnAccent} weight={3} />
        ) : null}
      </View>
      <RowPicture picture={picture} style={styles.picture} />
      <View style={styles.words}>
        <Text style={[styles.name, listed && { color: colors.textSecondary }]}>{name}</Text>
        {about ? <Text style={styles.amount}>{about}</Text> : null}
      </View>
    </Pressable>
  );
}

/**
 * What dishes need, to pick from before it goes on the shopping list. All of it is picked, except
 * what the family has at home.
 */
export function AddToShopping({
  lines,
  onClose,
  onAdded,
}: {
  lines: SavedLine[];
  onClose: () => void;
  /** Opens the list, with the IDs of what was added for its `added` parameter. */
  onAdded: (added: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  // Very large words leave little room, so the title scrolls away with the list.
  const large = useLargeText();
  const shopping = useShopping();
  const pantry = usePantry();
  const add = useAddToShopping();
  const [changed, setChanged] = useState<Record<string, boolean>>({});

  const choices = shoppingChoices(lines, {
    items: shopping.data ?? [],
    pantry: pantry.data ?? [...STARTER_PANTRY],
    reader: i18n.language,
  });
  const isPicked = ({ key, place }: Choice) =>
    place !== 'listed' && (changed[key] ?? place === 'buy');
  const picked = choices.filter(isPicked);
  const rows = (home: boolean) =>
    choices
      .filter(({ place }) => (place === 'home') === home)
      .map((choice) => (
        <ChoiceRow
          key={choice.key}
          choice={choice}
          picked={isPicked(choice)}
          onPress={() => setChanged((now) => ({ ...now, [choice.key]: !isPicked(choice) }))}
        />
      ));
  const home = rows(true);
  const title = (
    <Text accessibilityRole="header" style={styles.title}>
      {t('shopping.addThing')}
    </Text>
  );

  const addPicked = () =>
    add.mutate(
      picked.map(({ item }) => item),
      {
        onSuccess: (added) => {
          onClose();
          onAdded(added.map(({ id }) => id).join(','));
        },
      },
    );

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel={t('action.close')} style={styles.backdrop} onPress={onClose} />
      <View style={[styles.sheet, { maxHeight: height - insets.top - 40 }]}>
        {large ? null : <View style={styles.fixedTitle}>{title}</View>}
        {shopping.isPending || pantry.isPending ? (
          <StateView kind="loading" />
        ) : (
          <ScrollView style={styles.list} contentContainerStyle={styles.rows}>
            {large ? title : null}
            {rows(false)}
            {home.length > 0 ? (
              <Text accessibilityRole="header" style={styles.home}>
                {t('shopping.atHome')}
              </Text>
            ) : null}
            {home}
          </ScrollView>
        )}
        <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
          <FormError message={add.isError ? t('recipe.addToCartFailed') : null} />
          <View style={styles.buttons}>
            <View style={styles.cancel}>
              <PillButton tone="outline" label={t('action.cancel')} onPress={onClose} />
            </View>
            <View style={styles.add}>
              <PillButton
                tone="accent"
                label={
                  picked.length > 0
                    ? t('shopping.addCount', { count: picked.length })
                    : t('action.add')
                }
                disabled={picked.length === 0}
                busy={add.isPending}
                onPress={addPicked}
              />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(12,26,48,0.4)' },
  sheet: {
    marginTop: -radius.md,
    paddingTop: spacing.lg,
    borderTopLeftRadius: radius.md,
    borderTopRightRadius: radius.md,
    backgroundColor: colors.background,
  },
  title: { ...type.title, paddingBottom: spacing.sm },
  fixedTitle: { paddingHorizontal: spacing.page },
  list: { flexShrink: 1 },
  rows: { paddingHorizontal: spacing.page, paddingBottom: spacing.md },
  row: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  box: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  picture: { width: 44, height: 44, borderRadius: 10 },
  // The amount goes under a name that needs the whole line.
  words: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 12,
  },
  name: {
    maxWidth: '100%',
    fontFamily: fonts.sansSemiBold,
    fontSize: 17,
    lineHeight: 23,
    color: colors.ink,
  },
  amount: { ...type.body, maxWidth: '100%', color: colors.textSecondary },
  home: { ...type.section, paddingTop: spacing.page, paddingBottom: spacing.xs },
  footer: {
    gap: spacing.sm,
    paddingTop: 12,
    paddingHorizontal: spacing.page,
    borderTopWidth: hairline,
    borderTopColor: colors.border,
  },
  // Each is as wide as its words need. They stand on two lines when one is too short.
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cancel: { flexGrow: 1 },
  add: { flexGrow: 3 },
});
