import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMembers, useSync } from '../../src/api';
import { DetailBar } from '../../src/components/DetailBar';
import { Avatar, StateView } from '../../src/components/ui';
import { colors, hairline, spacing, type } from '../../src/theme';

export default function MembersScreen() {
  const sync = useSync();
  const familyId = sync.data?.family.id;
  const members = useMembers(familyId);

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <DetailBar title="Members" />
      {members.isPending ? (
        <StateView kind="loading" />
      ) : members.isError || !members.data ? (
        <StateView
          kind="error"
          message={members.error instanceof Error ? members.error.message : undefined}
          onRetry={() => void members.refetch()}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {members.data.map((member, index) => (
            <View key={member.id}>
              {index > 0 ? <View style={styles.hairline} /> : null}
              <View style={styles.row}>
                <Avatar name={member.displayName} size={36} />
                <View style={styles.rowText}>
                  <Text style={type.rowTitle}>
                    {member.displayName}
                    {member.you ? ' (you)' : ''}
                  </Text>
                  <Text style={styles.meta}>
                    {member.role.charAt(0).toUpperCase() + member.role.slice(1)}
                    {member.username ? ` · @${member.username}` : ''}
                  </Text>
                </View>
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.page, paddingVertical: spacing.sm, paddingBottom: spacing.xxl },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowText: { flex: 1, gap: 2 },
  meta: { ...type.meta, color: colors.textTertiary },
  hairline: { height: hairline, backgroundColor: colors.borderSubtle, marginLeft: 48 },
});
