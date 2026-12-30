import { useAuth } from '@clerk/expo';
import { Redirect, Stack, usePathname } from 'expo-router';
import { reloadAsync } from 'expo-updates';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { AlarmsProvider } from '../../src/alarms';
import { AiPermissionProvider } from '../../src/aiPermission';
import { useFamilies } from '../../src/api';
import { StateView, ui } from '../../src/components/ui';
import { DayViewProvider } from '../../src/dayView';
import { heldInvite } from '../../src/invite';
import { NewLoginProvider } from '../../src/newLogin';
import { NotesViewProvider } from '../../src/notesView';
import { useOnPhone } from '../../src/onPhone/OnPhone';
import { isBringingPostponed, usePhoneData } from '../../src/onPhone/store';
import { RecipeLandingProvider } from '../../src/recipeLanding';
import { colors } from '../../src/theme';

/** A form that asks before it drops changes, so it can't be swiped away. */
const FORM = { presentation: 'modal', gestureEnabled: false } as const;

/** How long to load before offering to try again. */
const START_LIMIT_MS = 12_000;

/** Without a connection, sign-in never finishes loading and gives no error. */
function Starting() {
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setStuck(true), START_LIMIT_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View style={[ui.screen, { justifyContent: 'center' }]}>
      <StateView kind={stuck ? 'error' : 'loading'} onRetry={() => void reloadAsync()} />
    </View>
  );
}

function App({ onPhone }: { onPhone: boolean }) {
  const { isLoaded, isSignedIn } = useAuth();
  const families = useFamilies();
  const pathname = usePathname();
  const hasPhoneData = usePhoneData() !== null;

  if (!onPhone) {
    if (!isLoaded) return <Starting />;
    if (!isSignedIn) return <Redirect href="/sign-in" />;
    const held = heldInvite();
    if (held) {
      return <Redirect href={{ pathname: '/invite/[token]', params: { token: held } }} />;
    }
    if (families.isPending) return <Starting />;
    // Someone without a family can still delete their account.
    if (families.data?.length === 0 && pathname !== '/account/delete') {
      return <Redirect href="/onboarding" />;
    }
    if (families.data?.length && hasPhoneData && !isBringingPostponed()) {
      return <Redirect href="/bring" />;
    }
  }

  return (
    <AlarmsProvider>
      <AiPermissionProvider>
        <DayViewProvider>
          <NotesViewProvider>
            <RecipeLandingProvider>
              <NewLoginProvider>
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
                  <Stack.Screen name="search" />
                  <Stack.Screen name="shopping/[id]" />
                  <Stack.Screen name="things/[id]" />
                  <Stack.Screen name="notes/[id]" />
                  <Stack.Screen name="notes/new" options={FORM} />
                  <Stack.Screen name="notes/edit" options={FORM} />
                  <Stack.Screen name="rules/new" options={FORM} />
                  <Stack.Screen name="rules/[id]" />
                  <Stack.Protected guard={onPhone}>
                    <Stack.Screen name="account/index" />
                  </Stack.Protected>
                  <Stack.Protected guard={!onPhone}>
                    <Stack.Screen name="start" options={{ gestureEnabled: false }} />
                    <Stack.Screen name="meals/plan" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="meals/dish" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="talk/speak" options={FORM} />
                    <Stack.Screen name="talk/read" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="ai" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="family/index" />
                    <Stack.Screen name="family/add" />
                    <Stack.Screen name="family/[userId]" />
                    <Stack.Screen name="family/invite" />
                    <Stack.Screen name="family/login" />
                    <Stack.Screen name="family/password" />
                    <Stack.Screen name="family/delete" />
                    <Stack.Screen name="recipes/[id]" />
                    <Stack.Screen name="recipes/edit" options={FORM} />
                    <Stack.Screen name="recipes/import/[id]" options={FORM} />
                    <Stack.Screen name="account/delete" />
                    <Stack.Screen name="account/password" />
                    <Stack.Screen name="alarms/index" />
                    <Stack.Screen name="alarms/[id]" />
                  </Stack.Protected>
                </Stack>
              </NewLoginProvider>
            </RecipeLandingProvider>
          </NotesViewProvider>
        </DayViewProvider>
      </AiPermissionProvider>
    </AlarmsProvider>
  );
}

/** Starts over when someone signs in or out, so that nothing on show is from before. */
export default function AppLayout() {
  const onPhone = useOnPhone();
  return <App key={onPhone ? 'phone' : 'family'} onPhone={onPhone} />;
}
