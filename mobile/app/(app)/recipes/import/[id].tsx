import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDiscardImport, usePublishImport, useRecipeImport } from '../../../../src/api';
import { ModalHeader } from '../../../../src/components/form';
import { RecipeForm } from '../../../../src/components/RecipeForm';
import { StateView, ui } from '../../../../src/components/ui';
import { useRecipeLanding } from '../../../../src/recipeLanding';

export default function ReviewImportScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const detail = useRecipeImport(id);
  const publish = usePublishImport();
  const discard = useDiscardImport();
  const { land } = useRecipeLanding();
  const title = t('recipe.reviewTitle');

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      {detail.data?.job.status === 'needs_review' ? (
        <RecipeForm
          title={title}
          recipe={detail.data.recipe}
          sections={detail.data.sections}
          onSave={async (input) => {
            const saved = await publish.mutateAsync({ jobId: id, input });
            land(saved.recipe.id);
          }}
          onRemove={() => discard.mutateAsync(id)}
          onDone={() => router.back()}
        />
      ) : (
        <>
          <ModalHeader title={title} leading onClose={() => router.back()} />
          <StateView
            kind={detail.isPending ? 'loading' : 'error'}
            message={t('recipe.loadFailed')}
            onRetry={() => void detail.refetch()}
          />
        </>
      )}
    </SafeAreaView>
  );
}
