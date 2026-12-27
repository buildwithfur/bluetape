import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMembers, useSync, useWorkItem } from '../../../src/api';
import { othersFirst, toPeople } from '../../../src/components/people';
import { TaskForm } from '../../../src/components/TaskForm';
import { StateView, ui } from '../../../src/components/ui';
import { todayInSingapore } from '../../../src/dates';
import type { WorkKind } from '../../../src/day';

export default function EditTaskScreen() {
  const { id, kind } = useLocalSearchParams<{ id: string; kind: WorkKind }>();
  const sync = useSync();
  const members = useMembers(sync.data?.family.id);
  const work = useWorkItem(kind, id);

  if (!sync.data || !members.data || !work.data) {
    return (
      <SafeAreaView style={ui.screen}>
        <StateView
          kind={sync.isError || members.isError || work.isError ? 'error' : 'loading'}
          onRetry={() => void Promise.all([sync.refetch(), members.refetch(), work.refetch()])}
        />
      </SafeAreaView>
    );
  }

  return (
    <TaskForm
      item={work.data.item}
      people={othersFirst(toPeople(members.data))}
      canRepeat={sync.data.role !== 'user'}
      day={todayInSingapore()}
      assigneeId={work.data.item.assigneeId}
    />
  );
}
