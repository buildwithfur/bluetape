import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { usePage } from '../../../src/api';
import { PageForm } from '../../../src/components/PageForm';
import { StateView, ui } from '../../../src/components/ui';

/** Changes a note or a house rule. */
export default function EditPageScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const page = usePage(id);
  if (page.data) return <PageForm page={page.data} type={page.data.type} />;
  return (
    <SafeAreaView style={ui.screen}>
      <StateView
        kind={page.isPending ? 'loading' : 'error'}
        onRetry={() => void page.refetch()}
      />
    </SafeAreaView>
  );
}
