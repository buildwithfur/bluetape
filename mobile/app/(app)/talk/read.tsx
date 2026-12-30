import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMembers, useSync } from '../../../src/api';
import { PLAIN_TAPE, toPeople } from '../../../src/components/people';
import { TalkHeader, TalkLines, TalkStrip } from '../../../src/components/talk';
import { Text } from '../../../src/components/Text';
import { StateView, ui } from '../../../src/components/ui';
import { languageOptions } from '../../../src/i18n';
import { useReadTalk } from '../../../src/talk';
import { colors, fonts } from '../../../src/theme';

/** Reads what someone is saying, in the reader's language, while they say it. */
export default function ReadScreen() {
  useKeepAwake();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const members = useMembers(useSync().data?.family.id);
  const { talk, connected, ended } = useReadTalk(id);

  if (!talk) {
    return (
      <SafeAreaView style={ui.screen}>
        <TalkHeader
          name=""
          tape={PLAIN_TAPE}
          detail={ended ? t('talk.stopped') : t('talk.reconnecting')}
        />
        {ended ? null : <StateView kind="loading" />}
      </SafeAreaView>
    );
  }

  const { speaker, listening, lines, locale } = talk;
  const tape = toPeople(members.data ?? []).find(({ userId }) => userId === speaker.userId)?.tape;
  const language = languageOptions.find((option) => option.locale === locale)?.nativeName ?? '';
  const lost = !connected && !ended;
  const strip = lost ? 'talk.noSignal' : listening && !ended ? 'talk.listening' : 'talk.stopped';

  return (
    <SafeAreaView style={ui.screen}>
      <TalkHeader
        name={speaker.name}
        tape={tape ?? PLAIN_TAPE}
        detail={lost ? t('talk.reconnecting') : language}
      />
      <TalkStrip live={strip === 'talk.listening'} label={t(strip)} />
      <TalkLines lines={lines.filter(({ translation, failed }) => translation || failed)} gap={20}>
        {({ translation, final, failed }) => (
          <View style={[styles.line, !final && styles.live]}>
            <Text style={[styles.words, !final && styles.liveWords, failed && styles.failed]}>
              {failed ? t('talk.notTranslated') : final ? translation : `${translation} …`}
            </Text>
          </View>
        )}
      </TalkLines>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  line: { marginTop: 4, paddingLeft: 16, borderLeftWidth: 5, borderLeftColor: colors.border },
  live: { borderLeftColor: colors.accent },
  words: { fontFamily: fonts.sansSemiBold, fontSize: 28, lineHeight: 40, color: colors.ink },
  liveWords: { color: colors.accent },
  failed: { color: colors.textSecondary },
});
