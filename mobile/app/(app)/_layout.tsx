import { useAuth } from '@clerk/expo';
import { Redirect, Stack } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { AiPermissionProvider } from '../../src/aiPermission';
import { useFamilies } from '../../src/api';
import { DayViewProvider } from '../../src/dayView';
import { NotesViewProvider } from '../../src/notesView';
import { colors } from '../../src/theme';

/** Closes by its own button only: that asks before losing changes. */
const FORM = { presentation: 'modal', gestureEnabled: false } as const;

export default function AppLayout() {
  const { isLoaded, isSignedIn } = useAuth();
  const families = useFamilies();

  if (!isLoaded) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.textTertiary} />
      </View>
    );
  }

  if (!isSignedIn) return <Redirect href="/sign-in" />;
  if (families.isPending) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.textTertiary} />
      </View>
    );
  }
  if (families.data && families.data.length === 0) return <Redirect href="/onboarding" />;

  return (
    <AiPermissionProvider>
      <DayViewProvider>
        <NotesViewProvider>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.background },
            }}
          >
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="tasks/new" options={{ presentation: 'modal' }} />
            <Stack.Screen name="tasks/[id]" />
            <Stack.Screen name="tasks/edit" options={{ presentation: 'modal' }} />
            <Stack.Screen name="tasks/index" />
            <Stack.Screen name="meals/plan" options={{ presentation: 'modal' }} />
            <Stack.Screen name="meals/dish" options={{ presentation: 'modal' }} />
            <Stack.Screen name="search" />
            <Stack.Screen name="ai" options={{ presentation: 'modal' }} />
            <Stack.Screen name="family/index" />
            <Stack.Screen name="family/[userId]" />
            <Stack.Screen name="family/invite" />
            <Stack.Screen name="family/delete" />
            <Stack.Screen name="notes/[id]" />
            <Stack.Screen name="notes/new" options={FORM} />
            <Stack.Screen name="notes/edit" options={FORM} />
            <Stack.Screen name="rules/new" options={FORM} />
            <Stack.Screen name="recipes/[id]" />
            <Stack.Screen name="rules/[id]" />
            <Stack.Screen name="privacy" />
            <Stack.Screen name="account/delete" />
          </Stack>
        </NotesViewProvider>
      </DayViewProvider>
    </AiPermissionProvider>
  );
}
