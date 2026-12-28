import { wikiTargetKey } from '@bluetape/core/wiki';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { FamilyTarget } from '../api';
import type { LinkedText } from '../linkedText';
import { tallText } from '../text';
import { colors, fonts, spacing, type } from '../theme';
import { LineIcon } from './LineIcon';
import { ThingPicture } from './ThingPicture';

function Chip({
  thing,
  label,
  hint = false,
  children,
}: {
  thing: FamilyTarget;
  label: string;
  hint?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={[styles.chip, hint && styles.hint]}>
      <ThingPicture thing={thing} size={38} />
      <Text numberOfLines={1} style={[styles.chipText, tallText(label, 16)]}>
        {label}
      </Text>
      {children}
    </View>
  );
}

/**
 * Goes under a field that can link things. After `@` it lists a few matches; otherwise it shows
 * what is linked, and at most one more thing that could be.
 */
export function LinkPicker({ field }: { field: LinkedText }) {
  const { t } = useTranslation();
  if (field.asking) {
    return (
      <View accessibilityLabel={t('link.matches')} accessibilityLiveRegion="polite">
        {field.matches.length === 0 ? <Text style={styles.none}>{t('link.none')}</Text> : null}
        {field.matches.map((thing) => (
          <Pressable
            key={wikiTargetKey(thing)}
            accessibilityRole="button"
            onPress={() => field.pick(thing)}
            style={({ pressed }) => [
              styles.match,
              pressed && { backgroundColor: colors.backgroundAlt },
            ]}
          >
            <ThingPicture thing={thing} size={64} />
            <Text numberOfLines={2} style={[styles.title, tallText(thing.title, 19)]}>
              {thing.title}
            </Text>
          </Pressable>
        ))}
      </View>
    );
  }

  const [hint] = field.matches;
  if (field.linked.length === 0 && !hint) return null;
  return (
    <View style={styles.chips}>
      {field.linked.map(({ target, label, thing }) => (
        <Chip key={target} thing={thing} label={label}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t('action.remove')}: ${label}`}
            onPress={() => field.unlink(target)}
            style={styles.end}
          >
            <LineIcon name="close" size={16} color={colors.textSecondary} />
          </Pressable>
        </Chip>
      ))}
      {hint ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t('action.add')}: ${hint.title}`}
          onPress={() => field.pick(hint)}
        >
          <Chip thing={hint} label={hint.title} hint>
            <View style={styles.end}>
              <LineIcon name="add" size={18} color={colors.accent} weight={2.4} />
            </View>
          </Chip>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  match: {
    minHeight: 80,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: 14,
  },
  title: {
    flex: 1,
    fontFamily: fonts.sansSemiBold,
    fontSize: 19,
    lineHeight: 25,
    color: colors.ink,
  },
  none: { ...type.body, color: colors.textSecondary, paddingVertical: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    maxWidth: '100%',
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.backgroundAlt,
    backgroundColor: colors.backgroundAlt,
  },
  hint: {
    borderStyle: 'dashed',
    borderColor: colors.outline,
    backgroundColor: colors.background,
  },
  chipText: {
    flexShrink: 1,
    fontFamily: fonts.sansSemiBold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.ink,
  },
  end: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
