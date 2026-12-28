import type { GroceryItem } from '@bluetape/core/contracts';
import { groceryCount, grocerySize, MAX_GROCERY_COUNT } from '@bluetape/core/contracts/grocery';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  useAdjustGroceryCount,
  useMembers,
  useSaveItemPhoto,
  useShopping,
  useSync,
} from '../../../src/api';
import { BigThing } from '../../../src/components/BigThing';
import { DetailBar } from '../../../src/components/DetailBar';
import { FormError } from '../../../src/components/form';
import { LinkCards } from '../../../src/components/LinkCards';
import { PhotoButtons } from '../../../src/components/PhotoField';
import { Rows, ValueRow } from '../../../src/components/rows';
import { StateView, Stepper, ui } from '../../../src/components/ui';
import { usePhotoUpload } from '../../../src/photoUpload';
import { usePictures } from '../../../src/pictures';
import { useReadGroceries } from '../../../src/reading';
import { colors, fonts, hairline } from '../../../src/theme';

function ShoppingItem({ item }: { item: GroceryItem }) {
  const { t } = useTranslation();
  const sync = useSync();
  const members = useMembers(sync.data?.family.id);
  const adjust = useAdjustGroceryCount();
  const savePhoto = useSaveItemPhoto();
  const photo = usePhotoUpload((uploaded) =>
    savePhoto.mutateAsync({ name: item.name, ...uploaded }),
  );
  const picture = usePictures('large').ofName(item.name);
  const [read] = useReadGroceries([item]);
  const { name, original } = read!;
  const by = members.data?.find((member) => member.userId === item.addedBy);

  return (
    <BigThing
      picture={picture}
      uploading={photo.uploading}
      height={330}
      name={name}
      original={original}
      size={grocerySize(item)}
    >
      <PhotoButtons take={photo.take} choose={photo.choose} />
      <FormError
        message={
          photo.failed
            ? t('page.photo.uploadFailed')
            : adjust.isError
              ? t('shopping.updateFailed')
              : null
        }
      />
      <LinkCards written={[item.name]} read={[item.name]} />
      <Rows>
        <View style={styles.count}>
          <Text style={styles.label}>{t('shopping.quantity')}</Text>
          <Stepper
            value={groceryCount(item)}
            name={name}
            min={1}
            max={MAX_GROCERY_COUNT}
            onChange={(delta) => adjust.mutate({ id: item.id, delta })}
          />
        </View>
        {by ? (
          <ValueRow label={t('task.addedBy')} value={by.you ? t('family.you') : by.displayName} />
        ) : null}
      </Rows>
    </BigThing>
  );
}

export default function ShoppingItemScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const shopping = useShopping();
  const item = shopping.data?.find((row) => row.id === id);

  return (
    <SafeAreaView edges={item ? [] : ['top']} style={ui.screen}>
      {item ? (
        <ShoppingItem item={item} />
      ) : (
        <>
          <DetailBar />
          <StateView
            kind={shopping.isPending ? 'loading' : 'error'}
            message={shopping.isPending ? undefined : t('page.loadFailed')}
            onRetry={() => void shopping.refetch()}
          />
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  count: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  label: { fontFamily: fonts.sansSemiBold, fontSize: 17, lineHeight: 23, color: colors.ink },
});
