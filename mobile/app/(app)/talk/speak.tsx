import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMembers, useSync } from '../../../src/api';
import { PillButton } from '../../../src/components/form';
import { LineIcon } from '../../../src/components/LineIcon';
import { RollAvatar, toPeople, type Person } from '../../../src/components/people';
import { TalkHeader, TalkLines, TalkStrip } from '../../../src/components/talk';
import { Text } from '../../../src/components/Text';
import { RoundButton, StateView, ui } from '../../../src/components/ui';
import { useSpeakTalk } from '../../../src/talk';
import { colors, fonts, spacing, type } from '../../../src/theme';

function Speak({ reader }: { reader: Person }) {
  useKeepAwake();
  const { t } = useTranslation();
  const router = useRouter();
  const { view, problem, levels, allowance, talk, stop, retry } = useSpeakTalk(reader.userId);
  const { talk: state, connected, on, ended } = view;
  const joined = state !== null && (state.readerHere || state.lines.length > 0);

  const monthUsed = problem === 'month' || (state?.pause === 'month' && !on);

  const strip = () => {
    if (problem === 'microphone') return <TalkStrip label={t('talk.microphoneOff')} />;
    if (problem === 'failed') return <TalkStrip label={t('talk.notStarted')} />;
    if (monthUsed) return <TalkStrip label={t('talk.month', { hours: (allowance?.minutes ?? 0) / 60 })} />;
    if (state && !connected && !ended) return <TalkStrip label={t('talk.noSignal')} />;
    if (on) return <TalkStrip live label={t('talk.listening')} levels={levels} />;
    if (!joined) return <TalkStrip label={t('talk.notConnected')} />;
    if (state.pause === 'quiet') {
      return <TalkStrip label={t('talk.nothingHeard')} aside={t('talk.stopped')} />;
    }
    if (state.pause === 'failed') return <TalkStrip label={t('talk.notWorking')} />;
    return <TalkStrip label={t('talk.stopped')} />;
  };
  const button = () => {
    if (problem === 'microphone') {
      return <PillButton label={t('talk.settings')} onPress={() => void Linking.openSettings()} />;
    }
    if (problem === 'failed') return <PillButton label={t('action.retry')} onPress={retry} />;
    if (monthUsed) return null;
    if (on) {
      return (
        <PillButton
          tone="danger"
          label={t('talk.stop')}
          icon={<View style={styles.square} />}
          onPress={stop}
        />
      );
    }
    if (!joined) return null;
    return (
      <PillButton
        tone="accent"
        label={t('talk.talk')}
        icon={<LineIcon name="microphone" color={colors.textOnAccent} />}
        onPress={talk}
      />
    );
  };
  const detail = () => {
    if (!connected && !ended) return t('talk.reconnecting');
    return t(state?.readerHere && !ended ? 'talk.connected' : 'talk.notConnected');
  };

  return (
    <SafeAreaView style={ui.screen}>
      {joined ? (
        <>
          <TalkHeader name={reader.name} tape={reader.tape} detail={detail()} />
          <TalkLines lines={state.lines} gap={22}>
            {(line) => (
              <>
                <Text style={styles.spoken}>{line.text}</Text>
                <Text style={[styles.translated, line.failed && styles.failed]}>
                  {line.failed ? t('talk.notTranslated') : (line.translation ?? ' ')}
                </Text>
              </>
            )}
          </TalkLines>
        </>
      ) : (
        <>
          <View style={styles.close}>
            <RoundButton icon="close" label={t('action.close')} onPress={() => router.back()} />
          </View>
          <View style={styles.waiting}>
            <RollAvatar label={reader.name} tape={reader.tape} size={150} />
            <Text accessibilityRole="header" style={styles.waitingName}>
              {reader.name}
            </Text>
          </View>
        </>
      )}
      {strip()}
      <View style={styles.footer}>{button()}</View>
    </SafeAreaView>
  );
}

/** Talks to one person, who reads it on their own phone. */
export default function SpeakScreen() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const sync = useSync();
  const members = useMembers(sync.data?.family.id);
  const reader = toPeople(members.data ?? []).find((person) => person.userId === userId);

  if (reader) return <Speak reader={reader} />;
  return (
    <SafeAreaView style={ui.screen}>
      <StateView
        kind={sync.isError || members.isError ? 'error' : 'loading'}
        onRetry={() => void Promise.all([sync.refetch(), members.refetch()])}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  close: { alignItems: 'flex-end', paddingHorizontal: spacing.page, paddingTop: 14 },
  waiting: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 22 },
  waitingName: type.largeTitle,
  spoken: { fontFamily: fonts.sansSemiBold, fontSize: 25, lineHeight: 31, color: colors.ink },
  translated: { ...type.body, marginTop: 4, fontSize: 17, lineHeight: 25, color: colors.tapeTeal },
  failed: { color: colors.textSecondary },
  square: { width: 18, height: 18, borderRadius: 4, backgroundColor: colors.textOnAccent },
  footer: { minHeight: 92, paddingHorizontal: spacing.page, paddingVertical: spacing.md },
});
