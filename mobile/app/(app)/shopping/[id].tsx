import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiClient, useGroceryItem } from '../../../src/api';
import { DetailBar } from '../../../src/components/DetailBar';
import { PrimaryButton, StateView, Stepper } from '../../../src/components/ui';
import { formatTimeInSingapore } from '../../../src/dates';
import { colors, spacing, type } from '../../../src/theme';

export default function ShoppingDetailScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const item = useGroceryItem(id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await item.refetch();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('shopping.updateFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <DetailBar title="Shopping item" />
      {item.isPending ? (
        <StateView kind="loading" />
      ) : item.isError || !item.data ? (
        <StateView
          kind="error"
          message={item.error instanceof Error ? item.error.message : t('shopping.loadFailed')}
          onRetry={() => void item.refetch()}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={item.data.status === 'bought' ? styles.titleDone : styles.title}>
            {item.data.name}
          </Text>
          <Text style={styles.meta}>
            {item.data.status === 'bought'
              ? item.data.boughtAt
                ? `Bought ${formatTimeInSingapore(item.data.boughtAt)}`
                : 'Bought today'
              : 'To buy'}
          </Text>

          {item.data.status === 'pending' ? (
            <View style={styles.stepperRow}>
              <Text style={styles.label}>Quantity</Text>
              <Stepper
                count={item.data.count ?? 1}
                disabled={busy}
                onDecrease={() =>
                  void run(() =>
                    apiClient.post(`/api/v1/grocery-items/${encodeURIComponent(item.data!.id)}/count`, { delta: -1 }),
                  )
                }
                onIncrease={() =>
                  void run(() =>
                    apiClient.post(`/api/v1/grocery-items/${encodeURIComponent(item.data!.id)}/count`, { delta: 1 }),
                  )
                }
              />
            </View>
          ) : null}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <PrimaryButton
            label={item.data.status === 'bought' ? 'Mark not bought' : 'Mark bought'}
            loading={busy}
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
              void run(() =>
                apiClient.post(
                  `/api/v1/grocery-items/${encodeURIComponent(item.data!.id)}/${item.data!.status === 'bought' ? 'unbought' : 'bought'}`,
                ),
              );
            }}
            style={styles.action}
          />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.page, paddingTop: spacing.lg, paddingBottom: spacing.xxl },
  title: { ...type.title, fontSize: 28, lineHeight: 34 },
  titleDone: { ...type.title, fontSize: 28, lineHeight: 34, color: colors.textTertiary, textDecorationLine: 'line-through' },
  meta: { ...type.meta, marginTop: spacing.sm },
  stepperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xl },
  label: { ...type.section },
  error: { ...type.meta, color: colors.errorText, marginTop: spacing.md },
  action: { marginTop: spacing.xl },
});
