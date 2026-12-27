import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { colors, hairline, type } from '../../../src/theme';

const TAB_ICON_SIZE = 21;

export default function TabsLayout() {
  const { t } = useTranslation();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accentText,
        tabBarInactiveTintColor: colors.textTertiary,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopWidth: hairline,
          borderTopColor: colors.borderSubtle,
        },
        tabBarLabelStyle: { ...type.tab },
        tabBarItemStyle: { paddingTop: 3 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('nav.today', { defaultValue: 'Tasks' }),
          tabBarAccessibilityLabel: 'Tasks, Today',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'checkbox' : 'checkbox-outline'}
              size={TAB_ICON_SIZE}
              color={color as string}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="notes"
        options={{
          title: t('nav.notes', { defaultValue: 'Notes' }),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'document-text' : 'document-text-outline'}
              size={TAB_ICON_SIZE}
              color={color as string}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="recipes"
        options={{
          title: t('nav.recipes', { defaultValue: 'Recipes' }),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'restaurant' : 'restaurant-outline'}
              size={TAB_ICON_SIZE}
              color={color as string}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="shopping"
        options={{
          title: t('nav.shopping', { defaultValue: 'Shopping' }),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'basket' : 'basket-outline'}
              size={TAB_ICON_SIZE}
              color={color as string}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: t('nav.more', { defaultValue: 'More' }),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'ellipsis-horizontal-circle' : 'ellipsis-horizontal-circle-outline'}
              size={TAB_ICON_SIZE}
              color={color as string}
            />
          ),
        }}
      />
    </Tabs>
  );
}
