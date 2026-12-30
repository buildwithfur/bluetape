import type { TalkLine } from '@bluetape/core/contracts/talk';
import { useRouter } from 'expo-router';
import { useRef, type ComponentRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { colors, fonts, spacing, type } from '../theme';
import { RollAvatar, type Tape as PersonTape } from './people';
import { Tape } from './Tape';
import { Text } from './Text';
import { RoundButton } from './ui';

/** Who it is with, and how that is going. */
export function TalkHeader({ name, detail, tape }: { name: string; detail: string; tape: PersonTape }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <View style={styles.header}>
      <RollAvatar label={name} tape={tape} size={48} />
      <View style={styles.headerWords}>
        <Text accessibilityRole="header" numberOfLines={1} style={styles.name}>
          {name}
        </Text>
        <Text numberOfLines={1} style={styles.detail}>
          {detail}
        </Text>
      </View>
      <RoundButton icon="close" label={t('action.close')} onPress={() => router.back()} />
    </View>
  );
}

/** What the microphone is doing, on tape. */
export function TalkStrip({
  label,
  aside,
  live = false,
  levels,
}: {
  label: string;
  aside?: string;
  live?: boolean;
  levels?: number[];
}) {
  return (
    <View accessible accessibilityLiveRegion="polite" accessibilityLabel={[label, aside].filter(Boolean).join(', ')}>
      <Tape color={live ? colors.accent : colors.ink}>
        <Text style={styles.stripLabel}>{label}</Text>
        {levels ? (
          <View style={styles.bars}>
            {levels.map((level, index) => (
              <View key={index} style={[styles.bar, { height: 5 + Math.round(level * 33) }]} />
            ))}
          </View>
        ) : null}
        {aside ? <Text style={styles.stripAside}>{aside}</Text> : null}
      </Tape>
    </View>
  );
}

/** Keeps the newest words in view, unless the person has scrolled up to read. */
export function TalkLines({
  lines,
  gap,
  children,
}: {
  lines: TalkLine[];
  gap: number;
  children: (line: TalkLine) => ReactNode;
}) {
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const atEnd = useRef(true);
  return (
    <ScrollView
      ref={list}
      style={styles.lines}
      contentContainerStyle={[styles.linesContent, { gap }]}
      scrollEventThrottle={50}
      onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
        atEnd.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 60;
      }}
      onContentSizeChange={() => {
        if (atEnd.current) list.current?.scrollToEnd({ animated: true });
      }}
    >
      {lines.map((line) => (
        <View key={line.n}>{children(line)}</View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.page,
    paddingTop: 14,
    paddingBottom: 12,
  },
  headerWords: { flex: 1, minWidth: 0 },
  name: { ...type.title, fontSize: 26, lineHeight: 30 },
  detail: { ...type.meta, fontFamily: fonts.sansSemiBold, fontSize: 15, lineHeight: 21 },
  stripLabel: { fontFamily: fonts.display, fontSize: 19, lineHeight: 25, color: colors.textOnAccent },
  stripAside: {
    marginLeft: 'auto',
    paddingRight: spacing.md,
    fontFamily: fonts.sansSemiBold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.textOnAccent,
  },
  bars: {
    flex: 1,
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 5,
    paddingRight: spacing.md,
    overflow: 'hidden',
  },
  bar: { width: 5, borderRadius: 3, backgroundColor: colors.textOnAccent },
  lines: { flex: 1 },
  linesContent: { paddingHorizontal: spacing.page, paddingTop: 10, paddingBottom: spacing.md },
});
