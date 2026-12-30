import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Keyboard,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { Text } from '../../../src/components/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { GroceryItem } from '@bluetape/core/contracts';
import { itemKey } from '@bluetape/core/items';
import { groceryCount, grocerySize, MAX_GROCERY_COUNT } from '@bluetape/core/contracts/grocery';
import {
  useAddGroceryItem,
  useAdjustGroceryCount,
  useDropGroceryItem,
  useGroceryNotDeleted,
  useShopping,
  useSync,
  useToggleGroceryBought,
} from '../../../src/api';
import { useBarRoom } from '../../../src/bar';
import { AddItem } from '../../../src/components/AddItem';
import { Segments } from '../../../src/components/Choices';
import { DrawingButton, DrawingButtons, Empty } from '../../../src/components/Empty';
import { LitView, type Lit } from '../../../src/components/Lit';
import { PantryList } from '../../../src/components/PantryList';
import { ActionRow } from '../../../src/components/rows';
import { SwipeToDelete } from '../../../src/components/SwipeToDelete';
import { RowPicture } from '../../../src/components/ThingPicture';
import { UndoBar } from '../../../src/components/UndoBar';
import { CheckCircle, PageHeader, StateView, Stepper, ui } from '../../../src/components/ui';
import { ITEM_ICONS } from '../../../src/itemIconDrawings';
import { useLargeText } from '../../../src/largeText';
import { useLinkedText } from '../../../src/linkedText';
import { useOnPhone } from '../../../src/onPhone/OnPhone';
import { usePictures, type Picture } from '../../../src/pictures';
import { useReadGroceries, type ReadGrocery } from '../../../src/reading';
import { inListOrder, mayDelete } from '../../../src/shopping';
import { useUndoable } from '../../../src/undo';
import { colors, fonts, hairline, spacing, type } from '../../../src/theme';
import { closesKeyboard } from '../../../src/keyboard';

/** Offered while the list is short. */
const QUICK = [
  { id: 'eggs', icon: 'eggs' },
  { id: 'milk', icon: 'milk' },
  { id: 'rice', icon: 'white-rice' },
  { id: 'fruit', icon: 'fruit' },
] as const;

/** The Undo bar and the space above it. */
const UNDO_ROOM = 68;

/** An iPhone SE is 375 wide. */
const NARROW = 380;

function ItemRow({
  read: { item, name, original },
  picture,
  counting,
  onCount,
  onOpen,
  canDelete,
  notDeleted,
  onDelete,
  aside,
  onAside,
  onSwiping,
  lit,
}: {
  read: ReadGrocery;
  picture: Picture;
  /** Its number is being changed. */
  counting: boolean;
  onCount: () => void;
  onOpen: () => void;
  canDelete: boolean;
  /** Deleting it was tried, and failed. */
  notDeleted: boolean;
  onDelete: (item: { id: string; name: string; bought: boolean }) => void;
  /** Slid to the left, with its Delete button showing. */
  aside: boolean;
  onAside: (aside: boolean) => void;
  onSwiping: (swiping: boolean) => void;
  lit?: Lit;
}) {
  const { t } = useTranslation();
  const toggleBought = useToggleGroceryBought();
  const adjust = useAdjustGroceryCount();
  const bought = item.status === 'bought';
  const drop = () => onDelete({ id: item.id, name, bought });
  const count = groceryCount(item);
  const about = [original, grocerySize(item)].filter(Boolean).join(' · ');
  // Beside the name it would break long words on a narrow phone, or when they are very large.
  const narrow = useWindowDimensions().width < NARROW;
  const below = useLargeText() || narrow;
  const stepper = (
    <Stepper
      value={count}
      name={name}
      min={1}
      max={MAX_GROCERY_COUNT}
      onChange={(delta) => adjust.mutate({ id: item.id, delta })}
    />
  );
  const failure = notDeleted
    ? t('shopping.deleteFailed')
    : toggleBought.isError || adjust.isError
      ? t('shopping.updateFailed')
      : null;

  return (
    <LitView lit={lit} style={styles.item}>
      <SwipeToDelete
        name={name}
        enabled={canDelete}
        open={aside}
        onOpen={onAside}
        onSwiping={onSwiping}
        onDelete={drop}
      >
        <View style={styles.line}>
          <CheckCircle
            checked={bought}
            label={t(bought ? 'today.markNotDone' : 'today.markDone', { title: name })}
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
              toggleBought.mutate(item);
            }}
          />
          <Pressable
            accessibilityRole="button"
            onPress={onOpen}
            // A swipe can't be made with a screen reader, so the row says it can be deleted.
            accessibilityActions={
              canDelete ? [{ name: 'delete', label: t('action.delete') }] : undefined
            }
            onAccessibilityAction={drop}
            style={styles.thing}
          >
            <RowPicture picture={picture} style={[styles.picture, bought && styles.faded]} />
            <View style={ui.rowText}>
              <Text style={[ui.rowTitle, bought && ui.done]}>{name}</Text>
              {about ? <Text style={type.meta}>{about}</Text> : null}
            </View>
          </Pressable>
          {bought ? (
            <Text style={[styles.count, styles.countBought]}>{count}</Text>
          ) : !counting ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t('shopping.quantity')}: ${name}, ${count}`}
              hitSlop={4}
              onPress={onCount}
              style={({ pressed }) => [
                styles.bubble,
                pressed && { backgroundColor: colors.border },
              ]}
            >
              <Text style={styles.count}>{count}</Text>
            </Pressable>
          ) : below ? null : (
            stepper
          )}
        </View>
        {counting && !bought && below ? <View style={styles.countBelow}>{stepper}</View> : null}
        {failure ? (
          <Text accessibilityRole="alert" style={styles.failure}>
            {failure}
          </Text>
        ) : null}
      </SwipeToDelete>
    </LitView>
  );
}

export default function ShoppingScreen() {
  const { t } = useTranslation();
  const shopping = useShopping();
  const sync = useSync();
  const addItem = useAddGroceryItem();
  const draft = useLinkedText('', 200, { common: false });
  const drop = useDropGroceryItem();
  const notDeleted = useGroceryNotDeleted();
  const [swiping, setSwiping] = useState(false);
  const [asideId, setAsideId] = useState<string | null>(null);
  const router = useRouter();
  const room = useBarRoom();
  const onPhone = useOnPhone();
  const undoable = useUndoable().length > 0;
  const pictures = usePictures();
  const [countingId, setCountingId] = useState<string | null>(null);
  const [tab, setTab] = useState<'buy' | 'home'>('buy');
  // Ids of what dishes just added, from the screen that did it.
  const { added } = useLocalSearchParams<{ added?: string }>();
  const [litIds, setLitIds] = useState<string[]>([]);
  useEffect(() => {
    if (!added) return;
    setTab('buy');
    setLitIds(added.split(','));
  }, [added]);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const [refreshing, setRefreshing] = useState(false);

  const items = useReadGroceries(inListOrder(shopping.data ?? []));
  const toBuy = items.filter(({ item }) => item.status === 'pending').length;
  const canDelete = (item: GroceryItem) => sync.data !== undefined && mayDelete(item, sync.data);
  const bought = items.filter(({ item }) => item.status === 'bought' && canDelete(item));

  const add = async () => {
    const name = draft.stored();
    if (!name || addItem.isPending) return;
    try {
      const added = await addItem.mutateAsync({ name, count: 1 });
      draft.clear();
      setLitIds([added.id]);
    } catch {
      // The failure shows under the field, with the text still there.
    }
  };

  const listed = new Set((shopping.data ?? []).map((item) => itemKey(item.name)));
  const quick = QUICK.map(({ id, icon }) => ({ id, icon, name: t(`shopping.quick.${id}`) })).filter(
    ({ name }) => !listed.has(itemKey(name)),
  );
  const addQuick = (name: string) =>
    addItem.mutate({ name, count: 1 }, { onSuccess: (added) => setLitIds([added.id]) });
  const quickItems = (
    <DrawingButtons>
      {quick.map(({ id, icon, name }) => (
        <DrawingButton
          key={id}
          drawing={ITEM_ICONS[icon]}
          label={name}
          accessibilityLabel={`${t('action.add')}: ${name}`}
          disabled={addItem.isPending}
          onPress={() => addQuick(name)}
        />
      ))}
    </DrawingButtons>
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await shopping.refetch();
    setRefreshing(false);
  };

  const toBuyList = (
    <>
      <AddItem
        field={draft}
        busy={addItem.isPending}
        failed={addItem.isError}
        onAdd={() => void add()}
      />
      {draft.asking ? null : (
        <ScrollView
          ref={list}
          scrollEnabled={!swiping}
          onScrollBeginDrag={() => setAsideId(null)}
          contentContainerStyle={[
            styles.list,
            { paddingBottom: room + (undoable ? UNDO_ROOM : 0) },
          ]}
          {...closesKeyboard}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void onRefresh()}
              tintColor={colors.textTertiary}
            />
          }
        >
          {!shopping.data ? (
            <StateView
              kind={shopping.isPending ? 'loading' : 'error'}
              onRetry={() => void shopping.refetch()}
            />
          ) : items.length === 0 ? (
            <Empty drawing="shopping" title={t('shopping.empty')}>
              {quickItems}
            </Empty>
          ) : (
            <>
              {items.map(({ item, ...names }) => (
                <ItemRow
                  key={item.id}
                  read={{ item, ...names }}
                  picture={pictures.ofName(item.name)}
                  counting={item.id === countingId}
                  onCount={() => setCountingId(item.id)}
                  onOpen={() => {
                    setCountingId(null);
                    setAsideId(null);
                    router.push({ pathname: '/shopping/[id]', params: { id: item.id } });
                  }}
                  canDelete={canDelete(item)}
                  notDeleted={notDeleted.includes(item.id)}
                  onDelete={(gone) => {
                    // Undo shows at the foot of the screen, where the keyboard would cover it.
                    Keyboard.dismiss();
                    setAsideId(null);
                    drop.mutate(gone);
                  }}
                  aside={item.id === asideId}
                  // A row that closes must not close the one opened after it.
                  onAside={(aside) =>
                    setAsideId((now) => (aside ? item.id : now === item.id ? null : now))
                  }
                  onSwiping={setSwiping}
                  lit={
                    litIds.includes(item.id)
                      ? {
                          color: colors.accentGlow,
                          onShow: () => list.current?.scrollTo({ y: 0, animated: true }),
                          onEnd: () => setLitIds((ids) => ids.filter((id) => id !== item.id)),
                        }
                      : undefined
                  }
                />
              ))}
              {items.length < QUICK.length && quick.length > 0 ? (
                <View style={styles.quick}>{quickItems}</View>
              ) : null}
              {bought.length > 0 ? (
                <View style={styles.clear}>
                  <ActionRow
                    danger
                    label={t('shopping.deleteBought', { count: bought.length })}
                    onPress={() => {
                      Keyboard.dismiss();
                      for (const { item, name } of bought) {
                        drop.mutate({ id: item.id, name, bought: true });
                      }
                    }}
                  />
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
      )}
    </>
  );

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <PageHeader title={t('nav.shopping')} />
      {/* What is at home only matters to recipes, which come with an account. */}
      {onPhone ? null : (
        <Segments
          options={[
            { value: 'buy', label: `${t('shopping.tabBuy')} ${toBuy}` },
            { value: 'home', label: t('shopping.atHome') },
          ]}
          value={tab}
          onChange={setTab}
        />
      )}
      {tab === 'home' ? <PantryList room={room + (undoable ? UNDO_ROOM : 0)} /> : toBuyList}
      <UndoBar />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  list: { paddingTop: 10 },
  quick: { paddingVertical: spacing.lg, paddingHorizontal: spacing.page },
  clear: { paddingHorizontal: spacing.page },
  item: { borderBottomWidth: hairline, borderBottomColor: colors.border },
  line: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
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
  faded: { opacity: 0.45 },
  // In line with the name, past the circle.
  failure: {
    ...type.button,
    fontSize: 15,
    color: colors.errorText,
    paddingLeft: spacing.page + 44,
    paddingBottom: 12,
  },
  bubble: {
    minWidth: 44,
    minHeight: 44,
    marginRight: -4,
    paddingHorizontal: 8,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.backgroundAlt,
  },
  countBelow: { alignItems: 'flex-end', paddingHorizontal: spacing.page, paddingBottom: 12 },
  countBought: { minWidth: 44, marginRight: -4, color: colors.textSecondary },
  count: {
    textAlign: 'center',
    fontFamily: fonts.display,
    fontSize: 20,
    lineHeight: 25,
    color: colors.ink,
  },
});
