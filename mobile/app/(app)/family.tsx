import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Modal, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SyncResponse } from '@bluetape/core/contracts';
import { apiClient, useFamily, useMembers, useSync } from '../../src/api';
import { useSignOut } from '../../src/auth';
import { DetailBar } from '../../src/components/DetailBar';
import { LineIcon } from '../../src/components/LineIcon';
import { RollAvatar, toPeople } from '../../src/components/people';
import { LinkRow, StateView, ui } from '../../src/components/ui';
import {
  isSupportedLocale,
  languageOptions,
  setLocale,
  type SupportedLocale,
} from '../../src/i18n';
import { colors, fonts, radius, spacing, type } from '../../src/theme';

function LanguageSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();

  const choose = async (locale: SupportedLocale) => {
    onClose();
    try {
      await setLocale(locale);
      await apiClient.patch('/api/v1/profile', { locale });
    } catch {
      Alert.alert(t('settings.languageFailed'));
    }
  };

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        accessibilityLabel={t('action.close')}
        style={styles.backdrop}
        onPress={onClose}
      />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]}>
        <Text accessibilityRole="header" style={styles.sheetTitle}>
          {t('settings.language')}
        </Text>
        {languageOptions.map((option) => {
          const selected = i18n.language === option.locale;
          return (
            <Pressable
              key={option.locale}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => void choose(option.locale)}
              style={ui.row}
            >
              <Text style={[ui.rowTitle, ui.rowText]}>{option.nativeName}</Text>
              {selected ? <LineIcon name="check" color={colors.accent} weight={2.8} /> : null}
            </Pressable>
          );
        })}
      </View>
    </Modal>
  );
}

function FamilyContent({ data }: { data: SyncResponse }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const signOut = useSignOut();
  const members = useMembers(data.family.id);
  const family = useFamily(data.family.id);
  const [languageOpen, setLanguageOpen] = useState(false);
  const inviteToken = family.data?.inviteToken;
  const locale = isSupportedLocale(i18n.language) ? i18n.language : 'en';

  const confirmSignOut = () => {
    Alert.alert(t('account.signOutConfirm'), undefined, [
      { text: t('action.cancel'), style: 'cancel' },
      { text: t('action.signOut'), style: 'destructive', onPress: () => void signOut() },
    ]);
  };

  return (
    <>
      <ScrollView contentContainerStyle={styles.content}>
        {!members.data ? (
          <StateView
            kind={members.isPending ? 'loading' : 'error'}
            onRetry={() => void members.refetch()}
          />
        ) : (
          toPeople(members.data).map((person) => (
            <View key={person.userId} style={[ui.row, styles.member]}>
              <RollAvatar label={person.name} tape={person.tape} size={48} />
              <View style={ui.rowText}>
                <Text style={styles.name}>{person.you ? t('family.you') : person.name}</Text>
                <Text style={styles.role}>{t(`family.role.${person.role}`)}</Text>
              </View>
            </View>
          ))
        )}

        <View style={styles.links}>
          <LinkRow label={t('task.all')} onPress={() => router.push('/tasks')} />
          <LinkRow label={t('rule.all')} onPress={() => router.navigate('/notes')} />
          <LinkRow
            label={t('settings.language')}
            value={languageOptions.find((option) => option.locale === locale)?.nativeName}
            onPress={() => setLanguageOpen(true)}
          />
          {inviteToken ? (
            <LinkRow
              label={t('family.invite')}
              onPress={() =>
                void Share.share({
                  message: t('family.inviteMessage', { family: data.family.name, code: inviteToken }),
                }).catch(() => undefined)
              }
            />
          ) : null}
        </View>

        <View style={styles.links}>
          <LinkRow label={t('account.privacy')} onPress={() => router.push('/privacy')} />
          <LinkRow label={t('action.signOut')} onPress={confirmSignOut} />
          <LinkRow
            danger
            label={t('account.delete')}
            onPress={() => router.push('/account/delete')}
          />
        </View>
      </ScrollView>
      <LanguageSheet open={languageOpen} onClose={() => setLanguageOpen(false)} />
    </>
  );
}

export default function FamilyScreen() {
  const { t } = useTranslation();
  const sync = useSync();

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <DetailBar title={t('family.title')} />
      {sync.data ? (
        <FamilyContent data={sync.data} />
      ) : (
        <StateView
          kind={sync.isPending ? 'loading' : 'error'}
          onRetry={() => void sync.refetch()}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxl },
  member: { minHeight: 74, gap: 14 },
  name: { fontFamily: fonts.sansBold, fontSize: 18, lineHeight: 24, color: colors.ink },
  role: { ...type.meta, fontSize: 15, lineHeight: 20 },
  links: { marginTop: spacing.lg },
  backdrop: { flex: 1, backgroundColor: 'rgba(12,26,48,0.4)' },
  sheet: {
    paddingTop: spacing.lg,
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.md,
    borderTopRightRadius: radius.md,
    marginTop: -radius.md,
  },
  sheetTitle: { ...type.title, paddingHorizontal: spacing.page, paddingBottom: spacing.sm },
});
