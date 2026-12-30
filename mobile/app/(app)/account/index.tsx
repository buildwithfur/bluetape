import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DetailBar } from '../../../src/components/DetailBar';
import { PillButton } from '../../../src/components/form';
import { LanguageSheet } from '../../../src/components/LanguageSheet';
import { AskRow } from '../../../src/components/rows';
import { Tape } from '../../../src/components/Tape';
import { Text } from '../../../src/components/Text';
import { LinkRow, ui } from '../../../src/components/ui';
import { languageOptions } from '../../../src/i18n';
import { countParts, EMPTY } from '../../../src/onPhone/data';
import { clearPhone, usePhoneData } from '../../../src/onPhone/store';
import { colors, fonts, spacing } from '../../../src/theme';

function Count({ count, label }: { count: number; label: string }) {
  return (
    <View accessible style={styles.count}>
      <Text style={styles.number}>{count}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

/** What is on the phone of someone without an account, and the ways to get one. */
export default function AccountScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { tasks, shopping, notes } = countParts(usePhoneData() ?? EMPTY);
  const [languageOpen, setLanguageOpen] = useState(false);

  const deleteAll = () => {
    clearPhone();
    void queryClient.resetQueries();
    router.dismissTo('/');
  };

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <DetailBar title={t('account.title')} />
      <ScrollView contentContainerStyle={styles.content}>
        <Tape color={colors.tapeBlue} size="label">
          <View style={styles.slip}>
            <Text style={styles.where}>{t('account.onThisPhone')}</Text>
            <View style={styles.counts}>
              <Count count={tasks} label={t('account.taskCount', { count: tasks })} />
              <Count count={shopping} label={t('account.toBuyCount')} />
              <Count count={notes} label={t('account.noteCount', { count: notes })} />
            </View>
          </View>
        </Tape>
        <View style={styles.buttons}>
          <PillButton
            tone="accent"
            label={t('login.createAccount')}
            onPress={() => router.push('/sign-up')}
          />
          <PillButton
            tone="outline"
            label={t('login.submit')}
            onPress={() => router.push('/sign-in')}
          />
        </View>
        <View>
          <LinkRow label={t('task.all')} onPress={() => router.push('/tasks')} />
          <LinkRow
            label={t('settings.language')}
            value={languageOptions.find(({ locale }) => locale === i18n.language)?.nativeName}
            onPress={() => setLanguageOpen(true)}
          />
          <View style={ui.content}>
            <AskRow
              label={t('account.deleteAll')}
              question={t('account.deleteAllConfirm')}
              confirm={t('action.delete')}
              onConfirm={deleteAll}
            />
          </View>
        </View>
      </ScrollView>
      <LanguageSheet open={languageOpen} onClose={() => setLanguageOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.page, paddingTop: spacing.sm, paddingBottom: spacing.xxl },
  slip: { flex: 1, gap: 18, paddingVertical: 12 },
  where: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 17,
    lineHeight: 23,
    color: colors.textOnAccent,
  },
  counts: { flexDirection: 'row', gap: spacing.sm },
  count: { flex: 1 },
  number: {
    fontFamily: fonts.display,
    fontSize: 40,
    lineHeight: 44,
    color: colors.textOnAccent,
  },
  label: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.textOnAccent,
  },
  buttons: { gap: 10, paddingHorizontal: spacing.page },
});
