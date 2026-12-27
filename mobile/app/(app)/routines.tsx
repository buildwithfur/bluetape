import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRoutines } from '../../src/api';
import { DetailBar } from '../../src/components/DetailBar';
import { StateView } from '../../src/components/ui';
import { colors, hairline, spacing, type } from '../../src/theme';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function schedule(routine: { frequency: string; dayOfWeek: number | null; dayOfMonth: number | null }) {
  if (routine.frequency === 'weekly' && routine.dayOfWeek !== null) {
    return `Weekly · ${DAYS[routine.dayOfWeek] ?? ''}`;
  }
  if (routine.frequency === 'monthly' && routine.dayOfMonth !== null) {
    return `Monthly · Day ${routine.dayOfMonth}`;
  }
  return 'Daily';
}

export default function RoutinesScreen() {
  const routines = useRoutines();

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <DetailBar title="Routines" />
      {routines.isPending ? (
        <StateView kind="loading" />
      ) : routines.isError || !routines.data ? (
        <StateView
          kind="error"
          message={routines.error instanceof Error ? routines.error.message : undefined}
          onRetry={() => void routines.refetch()}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {routines.data.length === 0 ? (
            <StateView kind="empty" message="No routines yet." />
          ) : (
            routines.data.map((routine, index) => (
              <View key={routine.id}>
                {index > 0 ? <View style={styles.hairline} /> : null}
                <View style={styles.row}>
                  <View style={styles.rowText}>
                    <Text style={type.rowTitle}>{routine.title}</Text>
                    <Text style={styles.meta}>
                      {schedule(routine)}
                      {routine.description ? ` · ${routine.description}` : ''}
                    </Text>
                  </View>
                  {!routine.isActive ? <Text style={styles.inactive}>Inactive</Text> : null}
                </View>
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
  inactive: { ...type.meta, color: colors.textDisabled },
  hairline: { height: hairline, backgroundColor: colors.borderSubtle },
});
