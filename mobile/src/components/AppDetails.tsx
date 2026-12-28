import * as Application from 'expo-application';
import * as Updates from 'expo-updates';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo } from 'react-native';
import { formatTimeInSingapore, shortDate, todayInSingapore } from '../dates';
import { useCopy } from '../useCopy';
import { clockParts } from '../day';
import { LinkRow } from './ui';

function CopyRow({ label, value, text }: { label: string; value: string; text: string }) {
  const { t } = useTranslation();
  const { copied, copy } = useCopy();
  return (
    <LinkRow
      label={label}
      value={copied ? t('invite.copied') : value}
      icon="copy"
      onPress={() => {
        copy(text);
        AccessibilityInfo.announceForAccessibility(t('invite.copied'));
      }}
    />
  );
}

/** When the running update was made. Null on the version that was installed. */
function updateTime(language: string): string | null {
  const { createdAt, isEmbeddedLaunch } = Updates;
  if (isEmbeddedLaunch || !createdAt) return null;
  const { clock, half } = clockParts(formatTimeInSingapore(createdAt.getTime()), language);
  return `${shortDate(todayInSingapore(createdAt), language)}, ${clock}${half}`;
}

/** What to quote when asking for help: the app's version and who is using it. */
export function AppDetails({ userId }: { userId: string }) {
  const { t, i18n } = useTranslation();
  const build = `${Application.nativeApplicationVersion ?? '–'} (${Application.nativeBuildVersion ?? '–'})`;
  const updated = updateTime(i18n.language);
  const version = updated ? `${build} · ${updated}` : build;
  return (
    <>
      <CopyRow
        label={t('family.version')}
        value={version}
        text={updated && Updates.updateId ? `${version} · ${Updates.updateId}` : version}
      />
      {/* The end of the ID tells people apart. The whole of it is copied. */}
      <CopyRow label={t('family.userId')} value={`…${userId.slice(-6)}`} text={userId} />
    </>
  );
}
