import { useLocalSearchParams } from 'expo-router';
import { PageForm } from '../../../src/components/PageForm';

export default function NewNoteScreen() {
  const { title } = useLocalSearchParams<{ title?: string }>();
  return <PageForm type="item" title={title} />;
}
