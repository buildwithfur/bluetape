import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { inviteLink, useInvitePerson } from '../api';
import { tallText } from '../text';
import { colors, fonts, radius, spacing, type } from '../theme';
import { useCopy } from '../useCopy';
import { useShareInvite } from '../useShareInvite';
import { LineIcon, type LineIconName } from './LineIcon';

/** The link of someone who hasn't joined. It can't be read again, so each use makes one. */
export function usePersonLink(family: { id: string; name: string }, userId: string) {
  const invite = useInvitePerson(family.id, userId);
  const share = useShareInvite();
  const { copied, copy } = useCopy();
  const make = async (replace = false): Promise<string | null> => {
    try {
      return (await invite.mutateAsync({ replace })).inviteToken;
    } catch {
      return null;
    }
  };
  return {
    busy: invite.isPending,
    failed: invite.isError,
    copied,
    /** False when it was not sent after all. */
    send: async () => {
      const token = await make();
      return token !== null && share(family.name, token);
    },
    copy: async () => {
      const token = await make();
      if (token) copy(inviteLink(token));
    },
    replace: () => make(true),
  };
}

function Way({
  icon,
  title,
  detail,
  edged,
  busy = false,
  onPress,
}: {
  icon: LineIconName;
  title: string;
  detail: string;
  edged: boolean;
  busy?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={[styles.way, edged && styles.edged]}
    >
      <View style={styles.icon}>
        {busy ? <ActivityIndicator color={colors.ink} /> : <LineIcon name={icon} size={24} />}
      </View>
      <View>
        <Text style={[styles.title, tallText(title, 17)]}>{title}</Text>
        <Text style={[type.meta, tallText(detail, 14)]}>{detail}</Text>
      </View>
    </Pressable>
  );
}

/** The two ways to join: a link for someone with an email, a username for someone without. */
export function InviteWays({
  edged = false,
  busy,
  onLink,
  onUsername,
}: {
  /** With an outline, to stand on the page instead of on tape. */
  edged?: boolean;
  busy: boolean;
  onLink: () => void;
  onUsername: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.ways}>
      <Way
        icon="link"
        title={t('invite.sendLink')}
        detail={t('invite.withEmail')}
        edged={edged}
        busy={busy}
        onPress={onLink}
      />
      <Way
        icon="person"
        title={t('login.username')}
        detail={t('invite.noEmail')}
        edged={edged}
        onPress={onUsername}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  ways: { flexDirection: 'row', gap: 10 },
  way: {
    flex: 1,
    minHeight: 104,
    padding: 14,
    gap: spacing.sm,
    borderRadius: radius.md,
    justifyContent: 'space-between',
    backgroundColor: colors.background,
  },
  edged: { borderWidth: 2, borderColor: colors.borderStrong, padding: 12 },
  icon: { height: 24, alignItems: 'flex-start', justifyContent: 'center' },
  title: { fontFamily: fonts.sansBold, fontSize: 17, lineHeight: 22, color: colors.ink },
});
