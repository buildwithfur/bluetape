import { commonItem, commonTitle, itemKey, type CommonItem } from '@bluetape/core/items';
import { COMMON_ITEM } from '@bluetape/core/wiki';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAddLinesToShopping, useShopping } from '../../../src/api';
import { BigThing } from '../../../src/components/BigThing';
import { DetailBar } from '../../../src/components/DetailBar';
import { FormError, PillButton } from '../../../src/components/form';
import { StateView, ui } from '../../../src/components/ui';
import { usePictures } from '../../../src/pictures';
import { spacing } from '../../../src/theme';

function CommonThing({ item }: { item: CommonItem }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const shopping = useShopping();
  const add = useAddLinesToShopping();

  const name = commonTitle(item, i18n.language);
  const english = commonTitle(item, 'en');
  const key = itemKey(english);
  const listed =
    shopping.data?.some((row) => row.status === 'pending' && itemKey(row.name) === key) ?? false;

  return (
    <>
      <View style={styles.fill}>
        <BigThing
          picture={usePictures('large').ofThing({ id: item.id, title: name, type: COMMON_ITEM })}
          height={390}
          name={name}
          original={name === english ? null : english}
        />
      </View>
      <View style={styles.footer}>
        <FormError message={add.isError ? t('shopping.addFailed') : null} />
        <PillButton
          tone="outline"
          label={t(listed ? 'recipe.seeShopping' : 'shopping.addThing')}
          busy={add.isPending}
          onPress={() => (listed ? router.dismissTo('/shopping') : add.mutate([name]))}
        />
      </View>
    </>
  );
}

/** A common item that a task or note links to. */
export default function ThingScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const item = commonItem(id);

  return (
    <SafeAreaView edges={item ? ['bottom'] : ['top', 'bottom']} style={ui.screen}>
      {item ? (
        <CommonThing item={item} />
      ) : (
        <>
          <DetailBar />
          <StateView kind="empty" message={t('page.loadFailed')} />
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  footer: { gap: spacing.sm, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
});
