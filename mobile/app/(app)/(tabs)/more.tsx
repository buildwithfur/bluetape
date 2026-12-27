import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiClient, useMembers, useSync } from '../../../src/api';
import { useSignOut } from '../../../src/auth';
import { Avatar, PageHeader, SectionLabel, StateView, ui } from '../../../src/components/ui';
import i18n, { setLocale, languageOptions, isSupportedLocale, type SupportedLocale } from '../../../src/i18n';
import { colors, hairline, radius, spacing, type } from '../../../src/theme';

function MoreRow({
  label,
  value,
  onPress,
  danger,
}: {
  label: string;
  value?: string;
  onPress?: () => void;
  danger?: boolean;
}) {
  const content = (
    <>
      <Text style={[styles.rowLabel, danger && { color: colors.errorText }]}>{label}</Text>
      <View style={styles.rowRight}>
        {value ? <Text style={styles.rowValue}>{value}</Text> : null}
        {onPress ? <Ionicons name="chevron-forward" size={16} color={colors.textDisabled} /> : null}
      </View>
    </>
  );

  if (!onPress) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.row}>
      {content}
    </Pressable>
  );
}

export default function MoreScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const sync = useSync();
  const signOut = useSignOut();
  const familyId = sync.data?.family.id;
  const members = useMembers(familyId);
  const [languageOpen, setLanguageOpen] = useState(false);

  if (sync.isPending) {
    return (
      <SafeAreaView edges={['top']} style={ui.screen}>
        <View style={ui.content}>
          <PageHeader title={t('nav.more', { defaultValue: 'More' })} />
          <StateView kind="loading" />
        </View>
      </SafeAreaView>
    );
  }

  if (sync.isError || !sync.data) {
    return (
      <SafeAreaView edges={['top']} style={ui.screen}>
        <View style={ui.content}>
          <PageHeader title={t('nav.more', { defaultValue: 'More' })} />
          <StateView
            kind="error"
            message={sync.error instanceof Error ? sync.error.message : undefined}
            onRetry={() => void sync.refetch()}
          />
        </View>
      </SafeAreaView>
    );
  }

  const { profile, family, role } = sync.data;
  const roleLabel = role.charAt(0).toUpperCase() + role.slice(1);
  const activeLocale: SupportedLocale = isSupportedLocale(i18n.language) ? i18n.language : 'en';
  const currentLanguage =
    languageOptions.find((option) => option.locale === activeLocale)?.nativeName ?? 'English';

  const chooseLanguage = async (locale: SupportedLocale) => {
    setLanguageOpen(false);
    try {
      await setLocale(locale);
      await apiClient.patch('/api/v1/profile', { locale });
    } catch {
      Alert.alert('Language not saved', 'The language changed on this device, but the account preference was not updated.');
    }
  };

  const confirmSignOut = () => {
    Alert.alert('Sign out?', 'You will need to sign in again to see your household.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);
  };

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <PageHeader kicker="Profile" title={t('nav.more', { defaultValue: 'More' })} />

        <View style={styles.profile}>
          <Avatar name={profile.displayName} size={44} />
          <View style={styles.profileText}>
            <Text style={styles.profileName}>{profile.displayName}</Text>
            <Text style={styles.profileRole}>
              {roleLabel} · {family.name}
            </Text>
          </View>
        </View>

        <SectionLabel>Household</SectionLabel>
        <View style={styles.rows}>
          <MoreRow
            label="Members"
            value={members.data ? `${members.data.length}` : undefined}
            onPress={() => router.push('/members')}
          />
          <View style={styles.divider} />
          <MoreRow label="Rules" onPress={() => router.push('/rules')} />
          <View style={styles.divider} />
          <MoreRow label="Routines" onPress={() => router.push('/routines')} />
        </View>

        <SectionLabel>Preferences</SectionLabel>
        <View style={styles.rows}>
          <MoreRow label="Language" value={currentLanguage} onPress={() => setLanguageOpen(true)} />
        </View>

        <SectionLabel>About</SectionLabel>
        <View style={styles.rows}>
          <MoreRow label="Privacy" onPress={() => router.push('/privacy')} />
        </View>

        <SectionLabel>Account</SectionLabel>
        <View style={styles.rows}>
          <MoreRow label="Sign out" onPress={confirmSignOut} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Delete account"
          onPress={() => router.push('/account/delete')}
          style={styles.deleteRow}
        >
          <Text style={styles.deleteText}>Delete account</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.errorText} />
        </Pressable>
        <Text style={styles.footer}>{t('app.name')}</Text>
      </ScrollView>

      <Modal
        visible={languageOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setLanguageOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setLanguageOpen(false)}>
          <Pressable style={styles.sheet} onPress={(event) => event.stopPropagation()}>
            <Text style={styles.sheetTitle}>Language</Text>
            {languageOptions.map((option) => {
              const active = activeLocale === option.locale;
              return (
                <Pressable
                  key={option.locale}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => void chooseLanguage(option.locale)}
                  style={styles.languageRow}
                >
                  <Text style={[styles.languageName, active && styles.languageActive]}>
                    {option.nativeName}
                  </Text>
                  {active ? <Ionicons name="checkmark" size={18} color={colors.accentText} /> : null}
                </Pressable>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: spacing.page, paddingBottom: spacing.xxl },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: spacing.md },
  profileText: { flex: 1, gap: 2 },
  profileName: { ...type.title, fontSize: 20 },
  profileRole: { ...type.meta, color: colors.textTertiary },
  rows: { borderTopWidth: hairline, borderTopColor: colors.borderSubtle },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 6,
  },
  rowLabel: { ...type.rowTitle, flex: 1 },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowValue: { ...type.meta, color: colors.textTertiary },
  divider: { height: hairline, backgroundColor: colors.borderSubtle },
  deleteRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    paddingHorizontal: 14,
    borderWidth: hairline,
    borderColor: colors.errorBg,
    borderRadius: radius.xs,
    backgroundColor: colors.errorBg,
  },
  deleteText: { ...type.rowTitle, color: colors.errorText },
  footer: { ...type.meta, color: colors.textDisabled, marginTop: spacing.xl, textAlign: 'center' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(10,41,80,0.28)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surfaceFloating,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    padding: spacing.page,
    paddingBottom: spacing.xxl,
  },
  sheetTitle: { ...type.title, fontSize: 20, marginBottom: spacing.md },
  languageRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: hairline, borderTopColor: colors.borderSubtle },
  languageName: { ...type.rowTitle, color: colors.ink },
  languageActive: { color: colors.accentText },
});
