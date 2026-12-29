import { useTranslation } from 'react-i18next';
import { Share, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { fonts, spacing } from '../theme';
import { useCopy } from '../useCopy';
import { Tape, TapeButton } from './Tape';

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
            <TapeButton
              filled
              label={t('action.share')}
              color={color}
              on={on}
              onPress={() => void Share.share({ message }).catch(() => undefined)}
            />
            <TapeButton
              label={t(copied ? 'invite.copied' : 'action.copy')}
              color={color}
              on={on}
              onPress={() => copy(message)}
            />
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
});
