import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMembers, useSync } from '../../../src/api';
import { othersFirst, toPeople } from '../../../src/components/people';
import { TaskForm } from '../../../src/components/TaskForm';
import { StateView, ui } from '../../../src/components/ui';
import { todayInSingapore } from '../../../src/dates';

export default function NewTaskScreen() {
  const { day, who } = useLocalSearchParams<{ day?: string; who?: string }>();
  const sync = useSync();
  const members = useMembers(sync.data?.family.id);

  if (!sync.data || !members.data) {
    return (
      <SafeAreaView style={ui.screen}>
        <StateView
          kind={sync.isError || members.isError ? 'error' : 'loading'}
          onRetry={() => void Promise.all([sync.refetch(), members.refetch()])}
        />
      </SafeAreaView>
    );
  }

  const today = todayInSingapore();
  const people = othersFirst(toPeople(members.data));
  const shown = people.find((person) => person.userId === who);
  const own = sync.data.role === 'user' ? sync.data.profile.userId : undefined;
  return (
    <TaskForm
      familyId={sync.data.family.id}
      members={members.data}
      runsFamily={sync.data.role !== 'user'}
      day={day && day > today ? day : today}
      assigneeId={shown?.userId ?? own ?? people[0]?.userId ?? null}
    />
  );
}
