import type { PantryItem } from '@bluetape/core/contracts/pantry';
import { commonNameFor } from '@bluetape/core/items';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import {
  useAddToPantry,
  useAddToShopping,
  useDropFromPantry,
  usePantry,
  usePantryNotDeleted,
  useRemoveGroceryItem,
  useShopping,
  useSync,
} from '../api';
import { readThing } from '../ingredient';
import { closesKeyboard } from '../keyboard';
import { useLinkedText } from '../linkedText';
import { usePictures } from '../pictures';
import { mayDelete } from '../shopping';
import { plainText } from '../text';
import { colors, fonts, hairline, spacing, type } from '../theme';
import { AddItem } from './AddItem';
import { Empty } from './Empty';
import { ShoppingToggle } from './ShoppingToggle';
import { SwipeToDelete } from './SwipeToDelete';
import { Text } from './Text';
import { PictureFrame } from './ThingPicture';
import { StateView, ui } from './ui';

/** Something at home. It has run out while it is on the shopping list. */
function PantryRow({
  item,
  notDeleted,
  aside,
  onAside,
  onSwiping,
}: {
  item: PantryItem;
  notDeleted: boolean;
  /** Slid to the left, with its Delete button showing. */
  aside: boolean;
  onAside: (aside: boolean) => void;
  onSwiping: (swiping: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const picture = usePictures().ofName(item.name);
  const sync = useSync().data;
  const shopping = useShopping().data ?? [];
  const add = useAddToShopping();
  const takeOff = useRemoveGroceryItem();
  const drop = useDropFromPantry();

  const written = plainText(item.name);
  const name = commonNameFor(item.name, item.nameLocale, i18n.language) ?? written;
  const waiting = shopping.filter(
    (row) => row.status === 'pending' && readThing(row.name).key === item.id,
  );
  // On its way to the server it already shows as on the list.
  const on = waiting.length > 0 || add.isPending;
  const mine = sync !== undefined && waiting.every((row) => mayDelete(row, sync));
  const failure = notDeleted
    ? t('shopping.deleteFailed')
    : add.isError || takeOff.isError
      ? t('shopping.updateFailed')
      : null;

  return (
    <View style={styles.item}>
      <SwipeToDelete
        name={name}
        enabled
        open={aside}
        onOpen={onAside}
        onSwiping={onSwiping}
        onDelete={() => {
          // Undo shows at the foot of the screen, where the keyboard would cover it.
          Keyboard.dismiss();
          onAside(false);
          drop.mutate({ id: item.id, name });
        }}
      >
        <View style={styles.line}>
          <View
            accessible
            accessibilityActions={[{ name: 'delete', label: t('action.delete') }]}
            onAccessibilityAction={() => drop.mutate({ id: item.id, name })}
            style={styles.thing}
          >
            <PictureFrame picture={picture} style={styles.picture} />
            <View style={ui.rowText}>
              <Text style={ui.rowTitle}>{name}</Text>
              {on ? (
                <Text style={styles.toBuy}>{t('shopping.tabBuy')}</Text>
              ) : name === written ? null : (
                <Text style={type.meta}>{written}</Text>
              )}
            </View>
          </View>
          <ShoppingToggle
            name={name}
            state={!on ? 'off' : mine ? 'on' : 'fixed'}
            onPress={() => {
              if (add.isPending) return;
              if (on) for (const { id } of waiting) takeOff.mutate({ id });
              else add.mutate([{ name: item.name }]);
            }}
          />
        </View>
        {failure ? (
          <Text accessibilityRole="alert" style={styles.failure}>
            {failure}
          </Text>
        ) : null}
      </SwipeToDelete>
    </View>
  );
}

/** What the family keeps at home, so recipes leave it off the shopping list. */
export function PantryList({ room }: { room: number }) {
  const { t } = useTranslation();
  const pantry = usePantry();
  const add = useAddToPantry();
  const notDeleted = usePantryNotDeleted();
  const draft = useLinkedText('', 200, { common: false });
  const [asideId, setAsideId] = useState<string | null>(null);
  const [swiping, setSwiping] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const addDraft = () => {
    const name = draft.stored();
    if (name && !add.isPending) add.mutate(name, { onSuccess: () => draft.clear() });
  };

  return (
    <>
      <AddItem field={draft} busy={add.isPending} failed={add.isError} onAdd={addDraft} />
      {draft.asking ? null : (
        <ScrollView
          scrollEnabled={!swiping}
          onScrollBeginDrag={() => setAsideId(null)}
          contentContainerStyle={[styles.list, { paddingBottom: room }]}
          {...closesKeyboard}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void pantry.refetch().finally(() => setRefreshing(false));
              }}
              tintColor={colors.textTertiary}
            />
          }
        >
          {!pantry.data ? (
            <StateView
              kind={pantry.isPending ? 'loading' : 'error'}
              onRetry={() => void pantry.refetch()}
            />
          ) : pantry.data.length === 0 ? (
            <Empty drawing="shopping" title={t('shopping.pantryEmpty')} />
          ) : (
            pantry.data.map((item) => (
              <PantryRow
                key={item.id}
                item={item}
                notDeleted={notDeleted.includes(item.id)}
                aside={item.id === asideId}
                // A row that closes must not close the one opened after it.
                onAside={(aside) =>
                  setAsideId((now) => (aside ? item.id : now === item.id ? null : now))
                }
                onSwiping={setSwiping}
              />
            ))
          )}
        </ScrollView>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  list: { paddingTop: 10 },
  item: { borderBottomWidth: hairline, borderBottomColor: colors.border },
  line: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.page,
  },
  thing: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 8,
  },
  picture: { width: 60, height: 60, borderRadius: 14 },
  toBuy: { ...type.meta, fontFamily: fonts.sansSemiBold, color: colors.accent },
  failure: {
    ...type.button,
    fontSize: 15,
    color: colors.errorText,
    paddingHorizontal: spacing.page,
    paddingBottom: 12,
  },
});
