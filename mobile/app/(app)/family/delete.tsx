import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  useDeleteFamily,
  useFamilies,
  useFamilyContents,
  useMembers,
  useSync,
} from '../../../src/api';
import { DeletePage, LossList, useContentRows } from '../../../src/components/DeletePage';
import { DetailBar } from '../../../src/components/DetailBar';
import { StateView, ui } from '../../../src/components/ui';

export default function DeleteFamilyScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const sync = useSync();
  const family = sync.data?.family;
  const families = useFamilies();
  const members = useMembers(family?.id);
  const contents = useFamilyContents(family?.id);
  const contentRows = useContentRows();
  const remove = useDeleteFamily();
  const title = t('family.delete');

  if (!family || !members.data || !contents.data) {
    return (
      <SafeAreaView edges={['top']} style={ui.screen}>
        <DetailBar title={title} />
        <StateView
          kind={sync.isError || members.isError || contents.isError ? 'error' : 'loading'}
          onRetry={() =>
            void Promise.all([sync.refetch(), members.refetch(), contents.refetch()])
          }
        />
      </SafeAreaView>
    );
  }

  const deleteNow = async () => {
    const hasAnother = (families.data?.length ?? 0) > 1;
    try {
      await remove.mutateAsync(family.id);
      // With no family left, the app goes to joining one by itself.
      if (hasAnother) router.dismissTo('/');
    } catch {
      // The failure shows above the button.
    }
  };

  return (
    <DeletePage
      title={title}
      warning={t('family.deleteWarning', { count: members.data.filter(({ waiting }) => !waiting).length })}
      word={family.name}
      error={remove.isError ? t('common.deleteFailed') : null}
      busy={remove.isPending}
      onDelete={() => void deleteNow()}
    >
      <LossList title={t('delete.deleted')} rows={contentRows(contents.data)} />
    </DeletePage>
  );
}
