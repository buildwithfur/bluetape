import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SLOW_TIME_LIMIT_MS, apiClient, useAccountDeletion } from '../../../src/api';
import { useSignOut } from '../../../src/auth';
import { DeletePage, LossList, useContentRows } from '../../../src/components/DeletePage';
import { DetailBar } from '../../../src/components/DetailBar';
import { PLAIN_TAPE, RollAvatar } from '../../../src/components/people';
import { StateView, ui } from '../../../src/components/ui';
import { type } from '../../../src/theme';

export default function DeleteAccountScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const signOut = useSignOut();
  const deletion = useAccountDeletion();
  const contentRows = useContentRows();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const deleteNow = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await apiClient.delete('/api/v1/account', { timeLimitMs: SLOW_TIME_LIMIT_MS });
      // The Clerk identity is gone already, so signing out may fail.
      await signOut().catch(() => undefined);
      router.replace('/sign-in');
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  const title = t('account.delete');
  if (!deletion.data) {
    return (
      <SafeAreaView edges={['top']} style={ui.screen}>
        <DetailBar title={title} />
        <StateView
          kind={deletion.isPending ? 'loading' : 'error'}
          onRetry={() => void deletion.refetch()}
        />
      </SafeAreaView>
    );
  }

  const { ownedFamilies, tasks } = deletion.data;
  return (
    <DeletePage
      title={title}
      warning={t('account.deleteWarning')}
      word="DELETE"
      error={failed ? t('account.deleteFailed') : null}
      busy={busy}
      onDelete={() => void deleteNow()}
    >
      <LossList
        title={t('delete.deleted')}
        rows={[
          { label: t('account.removedSignIn') },
          { label: t('account.removedName') },
        ]}
      />
      {ownedFamilies.map(({ id, name, contents }) =>
        contents ? <LossList key={id} title={name} rows={contentRows(contents)} /> : null,
      )}
      {tasks > 0 ? (
        <LossList
          title={t('delete.kept')}
          rows={[{ label: t('account.yourTasks', { count: tasks }), value: t('delete.nobodys') }]}
        />
      ) : null}
      {ownedFamilies.map(({ id, name, newOwner }) =>
        newOwner ? (
          <View key={id}>
            <Text accessibilityRole="header" style={type.section}>
              {t('account.newOwner', { family: name })}
            </Text>
            <View style={styles.owner}>
              <RollAvatar label={newOwner} tape={PLAIN_TAPE} size={44} />
              <Text style={ui.rowTitle}>{newOwner}</Text>
            </View>
          </View>
        ) : null,
      )}
    </DeletePage>
  );
}

const styles = StyleSheet.create({
  owner: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12 },
});
