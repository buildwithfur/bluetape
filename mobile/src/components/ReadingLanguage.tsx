import { useTranslation } from 'react-i18next';
import type { ReadingLanguage } from '../reading';
import { SmallButton } from './form';
import { LanguageButton, LanguageMenuOver } from './LanguageMenu';
import { LineIcon } from './LineIcon';

/** The globe at the top of a task or note: the language on screen, or the offer to translate. */
export function ReadingButton({ language }: { language: ReadingLanguage }) {
  const { t } = useTranslation();
  const { locale, choices, menuOpen, setMenuOpen, translate } = language;
  if (translate) {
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
