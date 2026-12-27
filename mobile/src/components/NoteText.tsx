import { StyleSheet, Text, View } from 'react-native';
import { noteLines } from '../text';
import { colors, fonts } from '../theme';

/** A family's own note, with its headings and bullets. */
export function NoteText({ source }: { source: string }) {
  return (
    <View>
      {noteLines(source).map((line, index) =>
        line.kind === 'bullet' ? (
          <View key={index} style={styles.bullet}>
            <Text style={styles.text}>•</Text>
            <Text style={[styles.text, styles.fill]}>{line.text}</Text>
          </View>
        ) : (
          <Text
            key={index}
            style={[
              styles.text,
              line.kind === 'heading' && styles.heading,
              line.kind === 'heading' && index > 0 && styles.space,
            ]}
          >
            {line.text}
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
  fill: { flex: 1 },
});
