import { talkConsent } from '@bluetape/core/contracts';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAiPermission } from '../../src/aiPermission';
import { apiBaseUrl, useSetAiConsent, useSync } from '../../src/api';
import { FormError, PillButton } from '../../src/components/form';
import { ui } from '../../src/components/ui';
import { colors, fonts, hairline, spacing, type } from '../../src/theme';

function Fact({ title, text }: { title: string; text: string }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.name}>{title}</Text>
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

/** What goes to AI and who gets it, before any of it does. */
export default function AiPermissionScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { answer } = useAiPermission();
  const setConsent = useSetAiConsent();
  const listensOnline = useSync().data?.features.includes('onlineListening') === true;

  const allow = async () => {
    try {
      await setConsent.mutateAsync(talkConsent(listensOnline));
      router.back();
      answer(true);
    } catch {
      // The failure shows above the button.
    }
  };

  return (
    <SafeAreaView style={ui.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={type.largeTitle}>
          {t('ai.allowTitle')}
        </Text>
        <Text accessibilityRole="header" style={styles.section}>
          {t('ai.sent')}
        </Text>
        <Fact title={t('ai.translation')} text={t('ai.consentTranslation')} />
        <Fact title={t('talk.title')} text={t(listensOnline ? 'ai.consentVoice' : 'ai.consentWords')} />
        <Fact title={t('ai.mealPlans')} text={t('ai.consentMealPlans')} />
        <Fact title={t('ai.recipeImport')} text={t('ai.consentRecipeImport')} />
        <Text accessibilityRole="header" style={styles.section}>
          {t('ai.receivers')}
        </Text>
        <Fact title="OpenRouter" text={t('ai.consentReceivers')} />
        {listensOnline ? <Fact title="ElevenLabs" text={t('ai.consentElevenLabs')} /> : null}
        <Pressable
          accessibilityRole="link"
          onPress={() => void Linking.openURL(`${apiBaseUrl}/privacy`)}
          style={styles.link}
        >
          <Text style={styles.linkText}>{t('account.privacyPolicy')}</Text>
        </Pressable>
      </ScrollView>
      <View style={styles.footer}>
        <FormError message={setConsent.isError ? t('common.saveFailed') : null} />
        <PillButton
          tone="accent"
          label={t('action.allow')}
          busy={setConsent.isPending}
          onPress={() => void allow()}
        />
        <PillButton
          tone="outline"
          label={t('action.notNow')}
          onPress={() => {
            answer(false);
            router.back();
          }}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.page, paddingTop: spacing.lg, paddingBottom: 12 },
  section: { ...type.section, marginTop: 22 },
  fact: {
    gap: 2,
    paddingVertical: 14,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  name: { fontFamily: fonts.sansBold, fontSize: 17, lineHeight: 23, color: colors.ink },
  text: { ...type.body, color: colors.textSecondary },
  link: { minHeight: 56, justifyContent: 'center' },
  linkText: { ...type.button, fontSize: 17, color: colors.accent, textDecorationLine: 'underline' },
  footer: { gap: 10, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
});
