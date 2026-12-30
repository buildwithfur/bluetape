import type { GroceryItem } from '@bluetape/core/contracts';
import { groceryCount, grocerySize, MAX_GROCERY_COUNT } from '@bluetape/core/contracts/grocery';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { Text } from '../../../src/components/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  useAdjustGroceryCount,
  useDropGroceryItem,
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
import { ActionRow, Rows, ValueRow } from '../../../src/components/rows';
import { StateView, Stepper, ui } from '../../../src/components/ui';
import { shortDate, todayInSingapore } from '../../../src/dates';
import { useOnPhone } from '../../../src/onPhone/OnPhone';
import { usePhotoUpload } from '../../../src/photoUpload';
import { usePictures } from '../../../src/pictures';
import { useReadGroceries } from '../../../src/reading';
import { mayDelete } from '../../../src/shopping';
import { colors, fonts, hairline } from '../../../src/theme';

function ShoppingItem({ item, onDelete }: { item: GroceryItem; onDelete: (name: string) => void }) {
  const { t, i18n } = useTranslation();
  const sync = useSync();
  const onPhone = useOnPhone();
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
        <ValueRow
          label={t(onPhone ? 'task.added' : 'task.addedBy')}
          value={[
            onPhone ? null : by?.you ? t('family.you') : by?.displayName,
            shortDate(todayInSingapore(new Date(item.createdAt)), i18n.language),
          ]
            .filter(Boolean)
            .join(', ')}
        />
        {sync.data && mayDelete(item, sync.data) ? (
          <ActionRow danger label={t('action.delete')} onPress={() => onDelete(name)} />
        ) : null}
      </Rows>
    </BigThing>
  );
}

export default function ShoppingItemScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const shopping = useShopping();
  const router = useRouter();
  const drop = useDropGroceryItem();
  /** Still shown while the page closes. */
  const [leaving, setLeaving] = useState<GroceryItem | null>(null);
  const item = shopping.data?.find((row) => row.id === id) ?? leaving;

  return (
    <SafeAreaView edges={item ? [] : ['top']} style={ui.screen}>
      {item ? (
        <ShoppingItem
          item={item}
          onDelete={(name) => {
            if (leaving) return;
            setLeaving(item);
            drop.mutate({ id: item.id, name, bought: item.status === 'bought' });
            // The list has the Undo.
            router.dismissTo('/shopping');
          }}
        />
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
