import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiClient, useGroceryItem } from '../../../src/api';
import { DetailBar } from '../../../src/components/DetailBar';
import { FormError, PillButton } from '../../../src/components/form';
import { StateView, Stepper, ui } from '../../../src/components/ui';
import { plainText } from '../../../src/text';
import { spacing, type } from '../../../src/theme';

export default function ShoppingDetailScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const item = useGroceryItem(id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = async (action: string, body?: { delta: number }) => {
    setBusy(true);
    setError(null);
    try {
      await apiClient.post(`/api/v1/grocery-items/${encodeURIComponent(id)}/${action}`, body);
      await item.refetch();
    } catch {
      setError(t('shopping.updateFailed'));
    } finally {
      setBusy(false);
    }
  };

  const bought = item.data?.status === 'bought';

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <DetailBar title={item.data ? plainText(item.data.name) : t('nav.shopping')} />
      {!item.data ? (
        <StateView
          kind={item.isPending ? 'loading' : 'error'}
          message={item.isError ? t('shopping.loadFailed') : undefined}
          onRetry={() => void item.refetch()}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {bought ? null : (
            <View style={styles.quantity}>
              <Text style={type.section}>{t('shopping.quantity')}</Text>
              <Stepper
                count={item.data.count ?? 1}
                disabled={busy}
                onDecrease={() => void change('count', { delta: -1 })}
                onIncrease={() => void change('count', { delta: 1 })}
              />
            </View>
          )}
          <FormError message={error} />
          <PillButton
            tone="accent"
            label={t(bought ? 'shopping.unmarkBought' : 'shopping.markBought')}
            busy={busy}
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
              void change(bought ? 'unbought' : 'bought');
            }}
          />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.lg, paddingHorizontal: spacing.page, paddingVertical: spacing.lg },
  quantity: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
