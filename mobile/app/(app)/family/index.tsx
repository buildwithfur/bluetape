import type { SyncResponse } from '@bluetape/core/contracts';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAiPermission } from '../../../src/aiPermission';
import {
  apiClient,
  useAllWork,
  useFamilies,
  useFamily,
  useLeaveFamily,
  useMembers,
  useRenameFamily,
  useSetAiConsent,
  useSwitchFamily,
  useSync,
} from '../../../src/api';
import { useSignOut } from '../../../src/auth';
import { DetailBar } from '../../../src/components/DetailBar';
import { FormError, PillButton, SmallButton } from '../../../src/components/form';
import { LineIcon } from '../../../src/components/LineIcon';
import { RollAvatar, toPeople } from '../../../src/components/people';
import { AskRow, SwitchRow } from '../../../src/components/rows';
import { LinkRow, RoundButton, StateView, ui } from '../../../src/components/ui';
import {
  isSupportedLocale,
  languageOptions,
  setLocale,
  type SupportedLocale,
} from '../../../src/i18n';
import { useNotesView } from '../../../src/notesView';
import { colors, fonts, radius, spacing, type } from '../../../src/theme';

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

/** The family's name, which the owner can change in place. */
function FamilyName({ id, name, isOwner }: { id: string; name: string; isOwner: boolean }) {
  const { t } = useTranslation();
  const rename = useRenameFamily(id);
  const [draft, setDraft] = useState<string | null>(null);

  if (draft === null) {
    return (
      <DetailBar
        title={name}
        right={
          isOwner ? (
            <SmallButton label={t('family.rename')} onPress={() => setDraft(name)} />
          ) : null
        }
      />
    );
  }

  const save = () => {
    if (!draft.trim()) return;
    rename.mutate(draft.trim(), { onSuccess: () => setDraft(null) });
  };
  return (
    <View style={styles.naming}>
      <Text style={styles.namingLabel}>{t('family.name')}</Text>
      <View style={styles.namingRow}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={save}
          accessibilityLabel={t('family.name')}
          autoFocus
          maxLength={100}
          returnKeyType="done"
          style={[ui.input, styles.nameInput]}
        />
        <PillButton
          tone="accent"
          label={t('action.save')}
          disabled={!draft.trim()}
          busy={rename.isPending}
          onPress={save}
        />
        <RoundButton
          icon="close"
          label={t('action.close')}
          onPress={() => {
            rename.reset();
            setDraft(null);
          }}
        />
      </View>
      <FormError message={rename.isError ? t('common.saveFailed') : null} />
    </View>
  );
}

function FamilyContent({ data }: { data: SyncResponse }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const signOut = useSignOut();
  const { showTab } = useNotesView();
  const { withAi } = useAiPermission();
  const members = useMembers(data.family.id);
  const family = useFamily(data.family.id);
  const families = useFamilies();
  const work = useAllWork(data.role);
  const setAiConsent = useSetAiConsent();
  const switchFamily = useSwitchFamily();
  const leave = useLeaveFamily();
  const [languageOpen, setLanguageOpen] = useState(false);

  const isOwner = data.role === 'owner';
  const locale = isSupportedLocale(i18n.language) ? i18n.language : 'en';
  const others = families.data?.filter(({ id }) => id !== data.family.id) ?? [];
  const myTasks =
    work.data?.filter((item) => item.assigneeId === data.profile.userId).length ?? 0;

  const confirmSignOut = () => {
    Alert.alert(t('account.signOutConfirm'), undefined, [
      { text: t('action.cancel'), style: 'cancel' },
      { text: t('action.signOut'), style: 'destructive', onPress: () => void signOut() },
    ]);
  };
  const open = async (familyId: string) => {
    try {
      await switchFamily.mutateAsync(familyId);
      router.dismissTo('/');
    } catch {
      // The failure shows under the row.
    }
  };
  const leaveNow = async () => {
    try {
      await leave.mutateAsync(data.family.id);
      // With no family left, the app goes to joining one by itself.
      if (others.length > 0) router.dismissTo('/');
    } catch {
      // The failure shows under the question.
    }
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
          toPeople(members.data).map((person) => {
            const canOpen = isOwner && !person.you;
            return (
              <Pressable
                key={person.userId}
                accessibilityRole={canOpen ? 'button' : undefined}
                disabled={!canOpen}
                onPress={() =>
                  router.push({ pathname: '/family/[userId]', params: { userId: person.userId } })
                }
                style={[ui.row, styles.member]}
              >
                <RollAvatar label={person.name} tape={person.tape} size={48} />
                <View style={ui.rowText}>
                  <Text style={styles.name}>{person.you ? t('family.you') : person.name}</Text>
                  <Text style={styles.role}>{t(`family.role.${person.role}`)}</Text>
                </View>
                {canOpen ? <LineIcon name="next" size={20} /> : null}
              </Pressable>
            );
          })
        )}
        {family.data?.inviteToken ? (
          <LinkRow label={t('family.invite')} onPress={() => router.push('/family/invite')} />
        ) : null}
        {others.map((other) => (
          <LinkRow
            key={other.id}
            plain
            label={t('family.switchTo', { family: other.name })}
            onPress={() => void open(other.id)}
          />
        ))}
        <View style={ui.content}>
          <FormError message={switchFamily.isError ? t('common.loadFailed') : null} />
        </View>

        <View style={styles.links}>
          <LinkRow label={t('task.all')} onPress={() => router.push('/tasks')} />
          <LinkRow
            label={t('rule.all')}
            onPress={() => {
              showTab('rule');
              router.navigate('/notes');
            }}
          />
          <LinkRow
            label={t('settings.language')}
            value={languageOptions.find((option) => option.locale === locale)?.nativeName}
            onPress={() => setLanguageOpen(true)}
          />
          <View style={ui.content}>
            <SwitchRow
              label={t('ai.features')}
              value={
                setAiConsent.isPending ? setAiConsent.variables : data.profile.aiConsent === true
              }
              onChange={(on) => (on ? withAi(() => undefined) : setAiConsent.mutate(false))}
            />
            <FormError message={setAiConsent.isError ? t('common.saveFailed') : null} />
          </View>
          <LinkRow label={t('account.privacy')} onPress={() => router.push('/privacy')} />
          <LinkRow label={t('action.signOut')} plain onPress={confirmSignOut} />
          {isOwner ? (
            <LinkRow
              danger
              plain
              label={t('family.delete')}
              onPress={() => router.push('/family/delete')}
            />
          ) : (
            <View style={ui.content}>
              <AskRow
                label={t('family.leave')}
                last={false}
                question={t('family.leaveConfirm', { family: data.family.name })}
                detail={
                  myTasks > 0 ? t('family.leaveTasksConfirm', { count: myTasks }) : undefined
                }
                keep={t('action.stay')}
                confirm={t('action.leave')}
                busy={leave.isPending}
                onConfirm={() => void leaveNow()}
              />
              <FormError message={leave.isError ? t('family.leaveFailed') : null} />
            </View>
          )}
          <LinkRow
            danger
            plain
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
  const sync = useSync();

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      {sync.data ? (
        <>
          <FamilyName
            id={sync.data.family.id}
            name={sync.data.family.name}
            isOwner={sync.data.role === 'owner'}
          />
          <FamilyContent data={sync.data} />
        </>
      ) : (
        <>
          <DetailBar />
          <StateView
            kind={sync.isPending ? 'loading' : 'error'}
            onRetry={() => void sync.refetch()}
          />
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxl },
  naming: { gap: spacing.sm, paddingHorizontal: spacing.page, paddingVertical: 12 },
  namingLabel: { fontFamily: fonts.sansSemiBold, fontSize: 15, lineHeight: 20, color: colors.ink },
  namingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  nameInput: { flex: 1, minWidth: 0, fontFamily: fonts.sansSemiBold, fontSize: 18 },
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
