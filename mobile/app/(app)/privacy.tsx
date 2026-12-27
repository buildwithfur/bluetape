import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DetailBar } from '../../src/components/DetailBar';
import { colors, spacing, type } from '../../src/theme';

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
    body: 'Application data lives in the Bluetape API database. Photos live in private object storage and are read through the API after a family-membership check. Sessions are stored in the device keychain / Keystore and cleared on sign out.',
  },
  {
    title: 'Retention',
    body: 'Notes and rules persist with the household. Routine completion history is deleted when a routine is deleted. Bought shopping rows remain visible through the current Singapore day. Account deletion removes household memberships and anonymizes authored content; photos are removed according to the household retention policy.',
  },
  {
    title: 'Account deletion',
    body: 'The Delete account entry on the More tab explains the current deletion process and the data that is removed. Deletion is not completed by simply signing out.',
  },
];

export default function PrivacyScreen() {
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
