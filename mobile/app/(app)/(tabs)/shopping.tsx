import * as Haptics from 'expo-haptics';
import { useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { GroceryItem } from '@bluetape/core/contracts';
import {
  useAddGroceryItem,
  useAdjustGroceryCount,
  useMembers,
  useRemoveGroceryItem,
  useShopping,
  useSync,
  useToggleGroceryBought,
} from '../../../src/api';
import { LineIcon } from '../../../src/components/LineIcon';
import { Ask } from '../../../src/components/form';
import { LinkSuggestions } from '../../../src/components/LinkSuggestions';
import { LitView, type Lit } from '../../../src/components/Lit';
import { CheckCircle, PageHeader, StateView, Stepper, ui } from '../../../src/components/ui';
import { useLinkedText } from '../../../src/linkedText';
import { countOf, inListOrder, quantityOf } from '../../../src/shopping';
import { plainText, tallText } from '../../../src/text';
import { colors, fonts, hairline, spacing, type } from '../../../src/theme';
import { closesKeyboard, submitForMore } from '../../../src/keyboard';

function ItemRow({
  item,
  addedBy,
  canDelete,
  open,
  onOpen,
  lit,
}: {
  item: GroceryItem;
  addedBy?: string;
  canDelete: boolean;
  open: boolean;
  onOpen: (open: boolean) => void;
  lit?: Lit;
}) {
  const { t } = useTranslation();
  const toggleBought = useToggleGroceryBought();
  const adjust = useAdjustGroceryCount();
  const remove = useRemoveGroceryItem();
  const [asking, setAsking] = useState(false);
  const bought = item.status === 'bought';
  const name = plainText(item.name);
  const canOpen = canDelete || !bought;
  const isOpen = open && canOpen;
  const failed = toggleBought.isError || adjust.isError;
  const failure = remove.isError
    ? t('shopping.deleteFailed')
    : failed
      ? t('shopping.updateFailed')
      : null;

  return (
    <LitView lit={lit} style={styles.item}>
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
          accessibilityRole={canOpen ? 'button' : undefined}
          accessibilityState={canOpen ? { expanded: isOpen } : undefined}
          disabled={!canOpen}
          onPress={() => {
            setAsking(false);
            onOpen(!isOpen);
          }}
          style={styles.open}
        >
          <View style={ui.rowText}>
            <Text style={[ui.rowTitle, tallText(name, 17), bought && ui.done]}>{name}</Text>
            {addedBy ? (
              <Text style={type.meta}>{t('shopping.addedBy', { name: addedBy })}</Text>
            ) : null}
          </View>
          {isOpen && !bought ? null : (
            <Text style={[styles.quantity, bought && ui.done]}>{quantityOf(item)}</Text>
          )}
        </Pressable>
      </View>
      {isOpen && asking ? (
        <View style={styles.more}>
          <Ask
            question={t('task.deleteConfirm', { title: name })}
            confirm={t('action.delete')}
            busy={remove.isPending}
            onKeep={() => setAsking(false)}
            onConfirm={() => remove.mutate(item.id)}
          />
        </View>
      ) : isOpen ? (
        <View style={[styles.more, styles.tools]}>
          {bought ? (
            <View />
          ) : (
            <Stepper
              value={quantityOf(item)}
              atLeast={countOf(item) <= 1}
              onDecrease={() => adjust.mutate({ id: item.id, delta: -1 })}
              onIncrease={() => adjust.mutate({ id: item.id, delta: 1 })}
            />
          )}
          {canDelete ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t('action.delete')}: ${name}`}
              onPress={() => setAsking(true)}
              style={styles.delete}
            >
              <Text style={styles.deleteText}>{t('action.delete')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {failure ? (
        <Text accessibilityRole="alert" style={styles.failure}>
          {failure}
        </Text>
      ) : null}
    </LitView>
  );
}

export default function ShoppingScreen() {
  const { t } = useTranslation();
  const shopping = useShopping();
  const sync = useSync();
  const members = useMembers(sync.data?.family.id);
  const addItem = useAddGroceryItem();
  const draft = useLinkedText('', 200);
  const [openId, setOpenId] = useState<string | null>(null);
  const [litId, setLitId] = useState<string | null>(null);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const [refreshing, setRefreshing] = useState(false);

  const items = inListOrder(shopping.data ?? []);
  const toBuy = items.filter((item) => item.status === 'pending').length;
  const others = members.data?.filter((member) => !member.you) ?? [];
  const canDelete = (item: GroceryItem) =>
    sync.data !== undefined &&
    (sync.data.role !== 'user' || item.addedBy === sync.data.profile.userId);

  const add = async () => {
    const name = draft.stored();
    if (!name || addItem.isPending) return;
    try {
      const added = await addItem.mutateAsync({ name, count: 1 });
      draft.clear();
      setOpenId(null);
      setLitId(added.id);
    } catch {
      // The failure shows under the field, with the text still there.
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await shopping.refetch();
    setRefreshing(false);
  };

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <PageHeader
        title={t('nav.shopping')}
        right={
          shopping.data ? <Text style={styles.count}>{t('shopping.toBuy', { count: toBuy })}</Text> : null
        }
      />
      <View style={styles.add}>
        <TextInput
          {...draft.input}
          onSubmitEditing={() => void add()}
          submitBehavior={submitForMore(draft.text)}
          placeholder={t('shopping.addItem')}
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel={t('shopping.addItem')}
          returnKeyType="done"
          style={[ui.input, styles.input]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('action.add')}
          onPress={() => void add()}
          style={({ pressed }) => [styles.addButton, pressed && { backgroundColor: colors.accentHover }]}
        >
          {addItem.isPending ? (
            <ActivityIndicator color={colors.textOnAccent} />
          ) : (
            <LineIcon name="add" size={24} color={colors.textOnAccent} weight={2.5} />
          )}
        </Pressable>
      </View>
      {draft.suggestions.length > 0 ? (
        <View style={styles.suggestions}>
          <LinkSuggestions field={draft} />
        </View>
      ) : null}
      {addItem.isError ? (
        <Text accessibilityRole="alert" style={ui.error}>
          {t('shopping.addFailed')}
        </Text>
      ) : null}

      <ScrollView
        ref={list}
        contentContainerStyle={styles.list}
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
          <StateView kind="empty" message={t('shopping.empty')} />
        ) : (
          items.map((item) => (
            <ItemRow
              key={item.id}
              item={item}
              addedBy={others.find((member) => member.userId === item.addedBy)?.displayName}
              canDelete={canDelete(item)}
              open={item.id === openId}
              onOpen={(open) => setOpenId(open ? item.id : null)}
              lit={
                item.id === litId
                  ? {
                      color: colors.accentGlow,
                      onShow: () => list.current?.scrollTo({ y: 0, animated: true }),
                      onEnd: () => setLitId(null),
                    }
                  : undefined
              }
            />
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  count: { ...type.body, color: colors.textSecondary },
  add: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.page },
  suggestions: { paddingHorizontal: spacing.page, paddingTop: spacing.sm },
  input: { flex: 1, minWidth: 0 },
  addButton: {
    width: 52,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  list: { paddingTop: 10, paddingBottom: spacing.xl },
  item: {
    paddingHorizontal: spacing.page,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  line: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  open: { flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 },
  // In line with the name, past the circle.
  more: { paddingLeft: 44, paddingBottom: 14 },
  tools: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  delete: { minHeight: 48, paddingLeft: spacing.md, paddingRight: 4, justifyContent: 'center' },
  deleteText: { fontFamily: fonts.sansSemiBold, fontSize: 17, lineHeight: 23, color: colors.errorText },
  failure: { ...type.body, color: colors.errorText, paddingLeft: 44, paddingBottom: 12 },
  quantity: { fontFamily: fonts.display, fontSize: 20, lineHeight: 25, color: colors.ink },
});
