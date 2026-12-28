import { useTranslation } from 'react-i18next';
import type { ReadingChoice } from '../reading';
import { SmallButton } from './form';
import { LineIcon } from './LineIcon';

/** Switches a page between the reader's language and the words as they were written. */
export function ReadingSwitch({ choice }: { choice: ReadingChoice }) {
  const { t } = useTranslation();
  if (!choice.offers) return null;
  return (
    <SmallButton
      label={t(choice.offers === 'original' ? 'reading.original' : 'reading.translation')}
      icon={<LineIcon name="globe" size={18} />}
      onPress={choice.change}
    />
  );
}
