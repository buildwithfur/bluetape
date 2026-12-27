import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRules } from '../../../src/api';
import { DetailBar } from '../../../src/components/DetailBar';
import { StateView } from '../../../src/components/ui';
import { formatShortDateInSingapore } from '../../../src/dates';
import { colors, hairline, spacing, type } from '../../../src/theme';

export default function RulesScreen() {
  const router = useRouter();
  const rules = useRules();

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <DetailBar title="Rules" />
      {rules.isPending ? (
        <StateView kind="loading" />
      ) : rules.isError || !rules.data ? (
        <StateView
          kind="error"
          message={rules.error instanceof Error ? rules.error.message : undefined}
          onRetry={() => void rules.refetch()}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {rules.data.length === 0 ? (
            <StateView kind="empty" message="No household rules yet." />
          ) : (
            rules.data.map((rule, index) => (
              <View key={rule.id}>
                {index > 0 ? <View style={styles.hairline} /> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Open rule ${rule.title}`}
                  onPress={() => router.push(`/rules/${rule.id}`)}
                  style={styles.row}
                >
                  <View style={styles.rowText}>
                    <Text style={type.rowTitle}>{rule.title}</Text>
                    <Text style={styles.meta}>
                      Updated {formatShortDateInSingapore(rule.updatedAt)}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.textDisabled} />
                </Pressable>
              </View>
            ))
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.page, paddingBottom: spacing.xxl },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowText: { flex: 1, gap: 2 },
  meta: { ...type.meta, color: colors.textTertiary },
  hairline: { height: hairline, backgroundColor: colors.borderSubtle },
});
