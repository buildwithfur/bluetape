import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { noteLines } from '../text';
import { colors, fonts } from '../theme';
import { LinkedWords } from './LinkedWords';

/** A family's own note, with its headings, lists and links. */
export function NoteText({ source }: { source: string }) {
  return (
    <View>
      {noteLines(source).map((line, index) =>
        line.mark ? (
          <View key={index} style={styles.bullet}>
            <Text words={line.text} style={[styles.text, line.kind === 'number' && styles.number]}>
              {line.mark}
            </Text>
            <Text words={line.text} style={[styles.text, styles.fill]}>
              <LinkedWords parts={line.parts} />
            </Text>
          </View>
        ) : (
          <Text
            key={index}
            words={line.text}
            style={[
              styles.text,
              line.kind === 'heading' && styles.heading,
              line.kind === 'heading' && index > 0 && styles.space,
            ]}
          >
            <LinkedWords parts={line.parts} />
          </Text>
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  text: { fontFamily: fonts.sans, fontSize: 17, lineHeight: 25, color: colors.ink },
  heading: { fontFamily: fonts.sansBold },
  space: { marginTop: 12 },
  bullet: { flexDirection: 'row', gap: 10, paddingLeft: 6 },
  number: { minWidth: 20 },
  fill: { flex: 1 },
});
