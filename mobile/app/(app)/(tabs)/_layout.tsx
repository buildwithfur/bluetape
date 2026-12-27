import { Tabs, useRouter } from 'expo-router';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LineIcon, type LineIconName } from '../../../src/components/LineIcon';
import { useDayView } from '../../../src/dayView';
import { colors, fonts, hairline } from '../../../src/theme';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TABS: Record<string, { label: string; icon: LineIconName }> = {
  index: { label: 'nav.today', icon: 'today' },
  shopping: { label: 'nav.shopping', icon: 'shopping' },
  recipes: { label: 'nav.recipes', icon: 'meals' },
  notes: { label: 'nav.notes', icon: 'notes' },
};

/** Two tabs, the add button, then two more tabs. */
function TabBar({ state, emitter, navigateToTab }: TabBarProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { day, who } = useDayView();
  const onToday = state.routes[state.index]?.name === 'index';

  const items = state.routes.flatMap((route, index) => {
    const tab = TABS[route.name];
    if (!tab) return [];
    const focused = state.index === index;
    const color = focused ? colors.accent : colors.textSecondary;
    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={t(tab.label)}
        onPress={() => {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        }}
        style={styles.tab}
      >
        <LineIcon name={tab.icon} size={24} color={color} weight={focused ? 2.4 : 2} />
        <Text numberOfLines={1} style={[styles.label, focused && styles.labelActive, { color }]}>
          {t(tab.label)}
        </Text>
      </Pressable>
    );
  });

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {items.slice(0, 2)}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('task.add')}
        onPress={() => 
          router.push({
            pathname: '/tasks/new',
            // Adding from a day starts on that day, for whoever is on show.
            params: onToday ? { day: day ?? undefined, who: who ?? undefined } : {},
          })
        }
        style={({ pressed }) => [styles.add, pressed && { backgroundColor: colors.accentHover }]}
      >
        <LineIcon name="add" size={30} color={colors.textOnAccent} weight={2.6} />
      </Pressable>
      {items.slice(2)}
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="shopping" />
      <Tabs.Screen name="recipes" />
      <Tabs.Screen name="notes" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 4,
    paddingHorizontal: 8,
    backgroundColor: colors.background,
    borderTopWidth: hairline,
    borderTopColor: colors.border,
  },
  tab: { flex: 1, height: 60, alignItems: 'center', justifyContent: 'center', gap: 4 },
  label: { fontFamily: fonts.sansMedium, fontSize: 13, lineHeight: 17 },
  labelActive: { fontFamily: fonts.sansBold },
  add: {
    width: 60,
    height: 60,
    borderRadius: 30,
    marginHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
});
