import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { LineState } from '../recipeShopping';
import { colors, fonts } from '../theme';
import { LineIcon } from './LineIcon';

/** Puts one ingredient on the shopping list, or takes it off. */
export function ShoppingToggle({
  name,
  state,
  onPress,
}: {
  name: string;
  state: LineState;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const on = state !== 'off';
  return (
    <>
      {on ? <Text style={styles.on}>{t('recipe.onTheList')}</Text> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(on ? 'recipe.removeLine' : 'recipe.addLine', { name })}
        accessibilityState={{ selected: on, disabled: state === 'fixed' }}
        disabled={state === 'fixed'}
        onPress={onPress}
        style={styles.touch}
      >
        <View style={[styles.circle, on && { backgroundColor: colors.accent }]}>
          {on ? (
            <LineIcon name="check" size={20} color={colors.textOnAccent} weight={3} />
          ) : (
            <LineIcon name="add" size={20} weight={2.4} />
          )}
        </View>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  on: { fontFamily: fonts.sansSemiBold, fontSize: 15, lineHeight: 20, color: colors.accent },
  touch: {
    width: 44,
    height: 44,
    marginRight: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.backgroundAlt,
  },
});
