import { Tabs } from 'expo-router';
import { TabBar } from '../../../src/components/TabBar';
import { useOnPhone } from '../../../src/onPhone/OnPhone';

export default function TabsLayout() {
  const onPhone = useOnPhone();
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="shopping" />
      <Tabs.Protected guard={!onPhone}>
        <Tabs.Screen name="meals" />
      </Tabs.Protected>
      <Tabs.Screen name="notes" />
    </Tabs>
  );
}
