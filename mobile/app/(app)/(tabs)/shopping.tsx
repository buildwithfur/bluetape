import { Ionicons } from '@expo/vector-icons';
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
import {
  useAddGroceryItem,
  useAdjustGroceryCount,
  useShopping,
  useSync,
  useToggleGroceryBought,
} from '../../../src/api';
import {
  CheckCircle,
  PageHeader,
  SectionLabel,
  StateView,
  Stepper,
  TextButton,
  ui,
} from '../../../src/components/ui';
import { formatTimeInSingapore, todayInSingapore } from '../../../src/dates';
import { colors, hairline, radius, spacing, type } from '../../../src/theme';

export default function ShoppingScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const currentDate = todayInSingapore();
  const shopping = useShopping(currentDate);
  const sync = useSync();
  const addItem = useAddGroceryItem();
  const toggleBought = useToggleGroceryBought();
  const adjustCount = useAdjustGroceryCount();
  const [draft, setDraft] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const haptic = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  };

  const submitDraft = async () => {
    const name = draft.trim();
    if (!name) return;
    setAddError(null);
    try {
      await addItem.mutateAsync({ name, count: 1 });
      setDraft('');
    } catch (cause) {
      setAddError(cause instanceof Error ? cause.message : 'Could not add the item.');
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([shopping.refetch(), sync.refetch()]);
    setRefreshing(false);
  };

  if (shopping.isPending) {
    return (
      <SafeAreaView edges={['top']} style={ui.screen}>
        <View style={ui.content}>
          <PageHeader title="Shopping" />
          <StateView kind="loading" />
        </View>
      </SafeAreaView>
    );
  }

  if (shopping.isError || !shopping.data) {
    return (
      <SafeAreaView edges={['top']} style={ui.screen}>
        <View style={ui.content}>
          <PageHeader title="Shopping" />
          <StateView
            kind="error"
            message={shopping.error instanceof Error ? shopping.error.message : undefined}
            onRetry={() => void shopping.refetch()}
          />
        </View>
      </SafeAreaView>
    );
  }

  const items = shopping.data;
  const pending = items.filter((item) => item.status === 'pending');
  const bought = items.filter((item) => item.status === 'bought');
  const profileUserId = sync.data?.profile.userId;
  const mutationError =
    (toggleBought.error instanceof Error && toggleBought.error.message) ||
    (adjustCount.error instanceof Error && adjustCount.error.message) ||
    null;

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.textTertiary} />
        }
      >
        <PageHeader
          kicker="Shared list"
          title={t('nav.shopping', { defaultValue: 'Shopping' })}
          subtitle={`${pending.length} to buy · ${bought.length} bought today`}
        />

        <View style={styles.addBar}>
          <Ionicons name="add" size={17} color={colors.textTertiary} />
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={submitDraft}
            placeholder={t('shopping.addItem', { defaultValue: 'Add an item' })}
            placeholderTextColor={colors.textTertiary}
            returnKeyType="done"
            accessibilityLabel="Add a shopping item"
            style={styles.addInput}
            editable={!addItem.isPending}
          />
          {addItem.isPending ? <ActivityIndicator size="small" color={colors.textTertiary} /> : null}
        </View>
        {addError ? <Text style={styles.inlineError}>{addError}</Text> : null}

        {mutationError ? (
          <Text accessibilityRole="alert" style={styles.inlineError}>
            {mutationError}
          </Text>
        ) : null}

        <SectionLabel>To buy</SectionLabel>
        {pending.length === 0 ? (
          <Text style={styles.empty}>Everything on the list is bought.</Text>
        ) : (
          pending.map((item, index) => (
            <View key={item.id}>
              {index > 0 ? <View style={styles.hairline} /> : null}
              <View style={ui.row}>
                <CheckCircle
                  checked={false}
                  label={`Mark ${item.name} bought`}
                  onPress={() => {
                    haptic();
                    toggleBought.mutate(item);
                  }}
                />
                <Pressable
                  style={styles.rowText}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${item.name}`}
                  onPress={() => router.push(`/shopping/${item.id}`)}
                >
                  <Text style={type.rowTitle}>{item.name}</Text>
                  <Text style={styles.rowMeta}>
                    {item.count ?? 1} ×
                    {item.addedBy && profileUserId && item.addedBy === profileUserId
                      ? ' · Added by you'
                      : ''}
                  </Text>
                </Pressable>
                <Stepper
                  count={item.count ?? 1}
                  disabled={adjustCount.isPending}
                  onDecrease={() => adjustCount.mutate({ itemId: item.id, delta: -1 })}
                  onIncrease={() => adjustCount.mutate({ itemId: item.id, delta: 1 })}
                />
              </View>
            </View>
          ))
        )}

        <SectionLabel>Bought today</SectionLabel>
        {bought.length === 0 ? (
          <Text style={styles.empty}>Nothing bought yet today.</Text>
        ) : (
          bought.map((item, index) => (
            <View key={item.id}>
              {index > 0 ? <View style={styles.hairline} /> : null}
              <View style={[ui.row, styles.boughtRow]}>
                <CheckCircle
                  checked
                  label={`Mark ${item.name} not bought`}
                  onPress={() => {
                    haptic();
                    toggleBought.mutate(item);
                  }}
                />
                <Pressable
                  style={styles.rowText}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${item.name}`}
                  onPress={() => router.push(`/shopping/${item.id}`)}
                >
                  <Text style={type.rowTitleDone}>{item.name}</Text>
                  <Text style={styles.rowMeta}>
                    {item.boughtAt ? `Bought ${formatTimeInSingapore(item.boughtAt)}` : 'Bought today'}
                  </Text>
                </Pressable>
                <TextButton
                  label="Undo"
                  tone="muted"
                  onPress={() => {
                    haptic();
                    toggleBought.mutate(item);
                  }}
                />
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: spacing.page, paddingBottom: spacing.xxl },
  addBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    backgroundColor: colors.surfaceFloating,
    borderWidth: hairline,
    borderColor: colors.border,
    borderRadius: radius.xs,
    paddingHorizontal: 12,
    marginBottom: spacing.xs,
  },
  addInput: {
    flex: 1,
    minHeight: 44,
    fontFamily: type.body.fontFamily,
    fontSize: 15,
    color: colors.ink,
  },
  inlineError: { ...type.meta, color: colors.errorText, marginTop: spacing.sm },
  empty: { ...type.body, color: colors.textTertiary, paddingVertical: spacing.md },
  rowText: { flex: 1, minWidth: 0, gap: 2, justifyContent: 'center' },
  rowMeta: { ...type.meta, color: colors.textTertiary },
  hairline: { height: hairline, backgroundColor: colors.borderSubtle, marginLeft: 34 },
  boughtRow: { minHeight: 52 },
});
