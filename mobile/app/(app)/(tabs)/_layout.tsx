import { Tabs } from 'expo-router';
import { TabBar } from '../../../src/components/TabBar';

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="shopping" />
      <Tabs.Screen name="meals" />
      <Tabs.Screen name="notes" />
    </Tabs>
  );
}
