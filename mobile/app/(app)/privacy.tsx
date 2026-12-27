import { useTranslation } from 'react-i18next';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiBaseUrl } from '../../src/api';
import { DetailBar } from '../../src/components/DetailBar';
import { LinkRow } from '../../src/components/ui';
import { colors, spacing, type } from '../../src/theme';

// copy-ok-file: the privacy statement has to spell these out.
const SECTIONS = [
  {
    title: 'What Bluetape stores',
    body: 'Your display name and language preference, the household you belong to, and the routines, one-off tasks, notes, photos, rules, recipes and shopping rows your household creates.',
  },
  {
    title: 'Who can see it',
    body: 'Household content is visible only to members of your household. Photos are served through the authenticated API and are never public URLs. Sign-in is handled by Clerk; Bluetape never receives your password.',
  },
  {
    title: 'Where it lives',
    body: 'Household data is kept in a database hosted by Railway, and photos in private storage at Cloudflare. Your session is stored in the phone’s keychain or Keystore and cleared on sign out.',
  },
  {
    title: 'AI',
    body: 'If you allow AI features, the diet, cuisines, ingredients and dish names you enter for a meal plan, the recipe page or video you link to, and household text you translate are sent to OpenRouter. It passes them on to Google or DeepInfra, who run the AI. You can turn this off under Family.',
  },
  {
    title: 'Retention',
    body: 'Notes and rules persist with the household. Routine completion history is deleted when a routine is deleted. Bought shopping rows remain visible through the current Singapore day. Account deletion removes household memberships and anonymizes authored content; photos are removed according to the household retention policy.',
  },
];

export default function PrivacyScreen() {
  const { t } = useTranslation();
  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <DetailBar title="Privacy" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>
          Your household data stays private.
        </Text>
        {SECTIONS.map((section) => (
          <View key={section.title} style={styles.section}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            <Text style={styles.body}>{section.body}</Text>
          </View>
        ))}
        <View style={styles.section}>
          <LinkRow
            label={t('account.privacyPolicy')}
            onPress={() => void Linking.openURL(`${apiBaseUrl}/privacy`)}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.page, paddingTop: spacing.lg, paddingBottom: spacing.xxl },
  title: { ...type.title, fontSize: 26, lineHeight: 32 },
  section: { marginTop: spacing.lg },
  sectionTitle: { ...type.section, marginBottom: 6 },
  body: { ...type.body, fontSize: 15.5, lineHeight: 25 },
});
