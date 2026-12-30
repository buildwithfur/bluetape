import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRecipe, useUpdateRecipe } from '../../../src/api';
import { ModalHeader } from '../../../src/components/form';
import { RecipeForm } from '../../../src/components/RecipeForm';
import { StateView, ui } from '../../../src/components/ui';

export default function EditRecipeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const detail = useRecipe(id);
  const update = useUpdateRecipe();
  const title = t('recipe.editTitle');

  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      {detail.data ? (
        <RecipeForm
          title={title}
          recipe={detail.data.recipe}
          sections={detail.data.sections}
          onSave={(input) => update.mutateAsync({ recipeId: id, input })}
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
