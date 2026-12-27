import type { FamilyDetail } from '@bluetape/core/contracts';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiBaseUrl, useFamily, useNewInviteCode, useSync } from '../../../src/api';
import { DetailBar } from '../../../src/components/DetailBar';
import { FormError, PillButton } from '../../../src/components/form';
import { AskRow, Rows, ValueRow } from '../../../src/components/rows';
import { Tape } from '../../../src/components/Tape';
import { StateView, ui } from '../../../src/components/ui';
import { colors, fonts, spacing, type } from '../../../src/theme';

function Invite({ family }: { family: FamilyDetail }) {
  const { t } = useTranslation();
  const replace = useNewInviteCode(family.id);
  const [copied, setCopied] = useState(false);
  const link = `${apiBaseUrl}/invite/${family.inviteToken}`;

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Tape color={colors.tapeBlue} size="label">
        <View style={styles.strip}>
          <Text style={styles.name}>{family.name}</Text>
          <Text numberOfLines={1} style={styles.link}>
            {link.replace(/^https?:\/\//, '')}
          </Text>
        </View>
      </Tape>
      <View style={styles.body}>
        <View style={styles.buttons}>
          <PillButton
            tone="accent"
            label={t('invite.share')}
            onPress={() =>
              void Share.share({
                message: t('family.inviteMessage', { family: family.name, code: link }),
              }).catch(() => undefined)
            }
          />
          <PillButton
            tone="outline"
            label={t(copied ? 'invite.copied' : 'invite.copy')}
            onPress={() => void Clipboard.setStringAsync(link).then(() => setCopied(true))}
          />
        </View>
        <Rows>
          <ValueRow label={t('invite.joinAs')} value={t('family.role.user')} />
          {family.role === 'owner' ? (
            <AskRow
              // Starts closed again once there is a new link.
              key={family.inviteToken}
              label={t('invite.replace')}
              danger={false}
              question={t('invite.replaceConfirm')}
              detail={t('invite.replaceWarning')}
              confirm={t('invite.replaceAction')}
              busy={replace.isPending}
              onConfirm={() => replace.mutate()}
            />
          ) : null}
        </Rows>
        <FormError message={replace.isError ? t('common.saveFailed') : null} />
      </View>
    </ScrollView>
  );
}

export default function InviteScreen() {
  const { t } = useTranslation();
  const sync = useSync();
  const family = useFamily(sync.data?.family.id);

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <DetailBar title={t('invite.title')} />
      {family.data?.inviteToken ? (
        <Invite family={family.data} />
      ) : (
        <StateView
          kind={family.isError || sync.isError ? 'error' : 'loading'}
          onRetry={() => void Promise.all([sync.refetch(), family.refetch()])}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.page, paddingTop: 6, paddingBottom: spacing.lg },
  strip: { flex: 1, gap: 4, paddingVertical: 14 },
  name: { ...type.largeTitle, fontSize: 32, lineHeight: 36, color: colors.textOnAccent },
  link: { fontFamily: fonts.sansMedium, fontSize: 16, lineHeight: 22, color: colors.textOnAccent },
  body: { gap: spacing.page, paddingHorizontal: spacing.page },
  buttons: { gap: 10 },
});
