import { useTranslation } from 'react-i18next';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { fonts, radius, spacing } from '../theme';
import { useCopy } from '../useCopy';
import { Tape } from './Tape';

/** A login to hand over. The password can't be read again later. */
export function LoginCard({
  family,
  color,
  on,
  username,
  password,
}: {
  family: string;
  color: string;
  /** Text colour that reads on `color`. */
  on: string;
  username: string;
  password: string;
}) {
  const { t } = useTranslation();
  const { copied, copy } = useCopy();
  const message = t('login.handOver', {
    family,
    username,
    password,
    usernameLabel: t('login.username'),
    passwordLabel: t('login.password'),
  });
  const ink = { color: on };

  return (
    <View style={styles.bleed}>
      <Tape color={color} size="label">
        <View style={styles.card}>
          <View>
            <Text style={[styles.label, ink]}>{t('login.username')}</Text>
            <Text selectable style={[styles.value, ink]}>
              {username}
            </Text>
          </View>
          <View>
            <Text style={[styles.label, ink]}>{t('login.shownOnce')}</Text>
            <Text selectable style={[styles.value, ink]}>
              {password}
            </Text>
          </View>
          <View style={styles.buttons}>
            <Pressable
              accessibilityRole="button"
              onPress={() => void Share.share({ message }).catch(() => undefined)}
              style={[styles.button, { backgroundColor: on, borderColor: on }]}
            >
              <Text style={[styles.buttonText, { color }]}>{t('action.share')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => copy(message)}
              style={[styles.button, { borderColor: on }]}
            >
              <Text style={[styles.buttonText, ink]}>
                {t(copied ? 'invite.copied' : 'action.copy')}
              </Text>
            </Pressable>
          </View>
        </View>
      </Tape>
    </View>
  );
}

const styles = StyleSheet.create({
  // Tape starts at the edge of the screen.
  bleed: { marginHorizontal: -spacing.page },
  card: { flex: 1, gap: 12, paddingVertical: spacing.sm },
  label: { fontFamily: fonts.sansSemiBold, fontSize: 15, lineHeight: 20 },
  value: { fontFamily: fonts.sansBold, fontSize: 20, lineHeight: 26 },
  buttons: { flexDirection: 'row', gap: 10 },
  button: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.full,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontFamily: fonts.sansBold, fontSize: 16, lineHeight: 22 },
});
