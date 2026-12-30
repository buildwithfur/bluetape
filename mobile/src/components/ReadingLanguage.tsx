import { useTranslation } from 'react-i18next';
import { useWindowDimensions } from 'react-native';
import type { ReadingLanguage } from '../reading';
import { SmallButton } from './form';
import { LanguageButton, LanguageMenuOver } from './LanguageMenu';
import { LineIcon } from './LineIcon';
import { RoundButton } from './ui';

/** Below this width the offer to translate leaves no room for Edit. */
const NARROW = 360;

/** The globe at the top of a task or note: the language on screen, or the offer to translate. */
export function ReadingButton({ language }: { language: ReadingLanguage }) {
  const { t } = useTranslation();
  const { width, fontScale } = useWindowDimensions();
  const { locale, choices, menuOpen, setMenuOpen, translate } = language;
  if (translate) {
    if (width / fontScale < NARROW) {
      return <RoundButton icon="globe" label={t('reading.translate')} onPress={translate} />;
    }
    return (
      <SmallButton
        label={t('reading.translate')}
        icon={<LineIcon name="globe" />}
        onPress={translate}
      />
    );
  }
  if (choices.length === 0) return null;
  return (
    <LanguageButton
      tone="soft"
      locale={locale}
      open={menuOpen}
      busy={false}
      onPress={() => setMenuOpen(!menuOpen)}
    />
  );
}

/** Goes last on the page, to lie over the rest. */
export function ReadingMenu({ language }: { language: ReadingLanguage }) {
  if (!language.menuOpen) return null;
  return (
    <LanguageMenuOver
      choices={language.choices}
      locale={language.locale}
      onPick={language.pick}
      onClose={() => language.setMenuOpen(false)}
    />
  );
}
