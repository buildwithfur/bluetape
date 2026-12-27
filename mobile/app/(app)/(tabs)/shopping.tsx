import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useState } from 'react';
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
  useMembers,
  useShopping,
  useSync,
  useToggleGroceryBought,
} from '../../../src/api';
import { LineIcon } from '../../../src/components/LineIcon';
import { CheckCircle, PageHeader, StateView, ui } from '../../../src/components/ui';
import { inListOrder, quantityOf } from '../../../src/shopping';
import { plainText } from '../../../src/text';
import { colors, fonts, spacing, type } from '../../../src/theme';

function ItemRow({
  item,
  addedBy,
  onToggle,
  onOpen,
}: {
  item: GroceryItem;
  addedBy?: string;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const bought = item.status === 'bought';
  const name = plainText(item.name);
  return (
    <View style={ui.row}>
      <CheckCircle
        checked={bought}
        label={t(bought ? 'today.markNotDone' : 'today.markDone', { title: name })}
        onPress={onToggle}
      />
      <Pressable accessibilityRole="button" onPress={onOpen} style={styles.open}>
        <View style={ui.rowText}>
          <Text style={[ui.rowTitle, bought && ui.done]}>{name}</Text>
          {addedBy ? <Text style={type.meta}>{t('shopping.addedBy', { name: addedBy })}</Text> : null}
        </View>
        <Text style={[styles.quantity, bought && ui.done]}>{quantityOf(item)}</Text>
      </Pressable>
    </View>
  );
}

export default function ShoppingScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const shopping = useShopping();
  const sync = useSync();
  const members = useMembers(sync.data?.family.id);
  const addItem = useAddGroceryItem();
  const toggleBought = useToggleGroceryBought();
  const [draft, setDraft] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const items = inListOrder(shopping.data ?? []);
  const toBuy = items.filter((item) => item.status === 'pending').length;
  const others = members.data?.filter((member) => !member.you) ?? [];
  const failure = addItem.isError
    ? t('shopping.addFailed')
    : toggleBought.isError
      ? t('shopping.updateFailed')
      : null;

  const add = async () => {
    const name = draft.trim();
    if (!name || addItem.isPending) return;
    try {
      await addItem.mutateAsync({ name, count: 1 });
      setDraft('');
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
          toBuy > 0 ? <Text style={styles.count}>{t('shopping.toBuy', { count: toBuy })}</Text> : null
        }
      />
      <View style={styles.add}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={() => void add()}
          submitBehavior="submit"
          placeholder={t('shopping.addItem')}
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel={t('shopping.addItem')}
          maxLength={200}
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
      {failure ? (
        <Text accessibilityRole="alert" style={ui.error}>
          {failure}
        </Text>
      ) : null}

      <ScrollView
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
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
              onToggle={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
                toggleBought.mutate(item);
              }}
              onOpen={() => router.push(`/shopping/${item.id}`)}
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
  open: { flex: 1, minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 12 },
  quantity: { fontFamily: fonts.display, fontSize: 20, lineHeight: 25, color: colors.ink },
});
