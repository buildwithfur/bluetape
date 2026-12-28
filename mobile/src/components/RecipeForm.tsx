import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  RECIPE_LIMITS,
  type PublishRecipeImportInput,
  type Recipe,
} from '@bluetape/core/contracts/recipes';
import {
  draftOf,
  draftProblem,
  emptyPart,
  partHasWords,
  partNameProblem,
  savedDraft,
  type DraftPart,
  type SavedRecipe,
} from '../recipeDraft';
import { languageName, sameLanguage } from '../recipeLanguage';
import { colors, fonts, hairline, spacing, type } from '../theme';
import { Ask, FormError, ModalHeader, PillButton } from './form';
import { LineIcon } from './LineIcon';
import { ui } from './ui';
import { closesKeyboard } from '../keyboard';

function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.remove}
    >
      <LineIcon name="close" size={20} color={colors.textSecondary} />
    </Pressable>
  );
}

function AddButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('action.add')}: ${label}`}
      onPress={onPress}
      style={styles.add}
    >
      <LineIcon name="add" size={20} color={colors.accent} weight={2.6} />
      <Text style={styles.addText}>{label}</Text>
    </Pressable>
  );
}

/** Ingredients or steps, one box each. */
function Lines({
  heading,
  item,
  lines,
  maxLength,
  numbered = false,
  onChange,
}: {
  heading: string;
  item: string;
  lines: string[];
  maxLength: number;
  numbered?: boolean;
  onChange: (lines: string[]) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Text style={styles.label}>{heading}</Text>
      {lines.map((line, index) => (
        <View key={index} style={styles.line}>
          {numbered ? <Text style={styles.number}>{index + 1}</Text> : null}
          <TextInput
            value={line}
            onChangeText={(text) => onChange(lines.map((old, at) => (at === index ? text : old)))}
            accessibilityLabel={`${item} ${index + 1}`}
            multiline
            submitBehavior="blurAndSubmit"
            returnKeyType="done"
            maxLength={maxLength}
            style={[ui.input, styles.lineInput]}
          />
          <RemoveButton
            label={t('recipe.removeNamed', { name: `${item} ${index + 1}` })}
            onPress={() => onChange(lines.filter((_, at) => at !== index))}
          />
        </View>
      ))}
      <AddButton label={item} onPress={() => onChange([...lines, ''])} />
    </>
  );
}

function PartName({
  part,
  problem,
  onRename,
  onRemove,
}: {
  part: DraftPart;
  problem: ReturnType<typeof partNameProblem>;
  onRename: (name: string) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const name = part.name.trim();
  return (
    <View style={styles.partHead}>
      <View style={styles.line}>
        <TextInput
          value={part.name}
          onChangeText={onRename}
          accessibilityLabel={t('recipe.partName')}
          placeholder={t('recipe.partName')}
          placeholderTextColor={colors.textTertiary}
          maxLength={RECIPE_LIMITS.sectionName}
          returnKeyType="done"
          style={[ui.input, styles.partName]}
        />
        <RemoveButton
          label={t('recipe.removeNamed', { name: name || t('recipe.part') })}
          onPress={() => (partHasWords(part) ? setAsking(true) : onRemove())}
        />
      </View>
      <FormError message={problem ? t(`recipe.partNameProblem.${problem}`) : null} />
      {asking ? (
        <Ask
          question={
            name ? t('recipe.removeNamedConfirm', { name }) : t('recipe.removePartConfirm')
          }
          confirm={t('action.remove')}
          onKeep={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            onRemove();
          }}
        />
      ) : null}
    </View>
  );
}

/** Checks a recipe that was just imported, or changes a saved one. */
export function RecipeForm({
  title,
  recipe,
  sections,
  onSave,
  onDone,
  onRemove,
}: {
  title: string;
  recipe: Recipe;
  sections: SavedRecipe['sections'];
  onSave: (input: PublishRecipeImportInput) => Promise<unknown>;
  /** Leaves the form, saved or not. */
  onDone: () => void;
  /** Throws the import away. A saved recipe is deleted from its own page. */
  onRemove?: () => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const [before] = useState<SavedRecipe>({ title: recipe.title, notes: recipe.notes, sections });
  const [first] = useState(() => draftOf(before));
  const [draft, setDraft] = useState(first);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<'discard' | 'remove' | null>(null);

  const changed = JSON.stringify(draft) !== JSON.stringify(first);
  const problem = tried ? draftProblem(draft) : null;
  const message = problem ? t(`recipe.needs.${problem}`) : error;
  const language =
    recipe.sourceLanguage && !sameLanguage(recipe.sourceLanguage, recipe.titleLocale)
      ? languageName(recipe.sourceLanguage)
      : null;

  const setParts = (parts: DraftPart[]) => setDraft((old) => ({ ...old, parts }));
  const setPart = (index: number, change: Partial<DraftPart>) =>
    setParts(draft.parts.map((part, at) => (at === index ? { ...part, ...change } : part)));

  const leave = () => {
    if (busy) return;
    if (changed) setAsking('discard');
    else onDone();
  };

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!changed && !busy) return false;
      if (!busy) setAsking('discard');
      return true;
    });
    return () => back.remove();
  }, [changed, busy]);

  const attempt = async (work: () => Promise<unknown>, failure: string) => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      await work();
      onDone();
    } catch {
      setError(failure);
      setAsking(null);
      setBusy(false);
    }
  };

  const save = () => {
    setTried(true);
    if (draftProblem(draft)) return;
    void attempt(() => onSave(savedDraft(draft, before)), t('common.saveFailed'));
  };

  return (
    <KeyboardAvoidingView
      style={ui.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ModalHeader title={title} leading onClose={leave} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.form} {...closesKeyboard}>
        <View style={styles.source}>
          <Pressable
            accessibilityRole="link"
            onPress={() => void Linking.openURL(recipe.sourceUrl)}
            style={styles.sourceLink}
          >
            <Text style={styles.sourceText}>{recipe.sourceDomain}</Text>
            <LineIcon name="open" size={20} color={colors.accent} />
          </Pressable>
          {language ? (
            <Text style={styles.from}>{t('recipe.translatedFrom', { language })}</Text>
          ) : null}
        </View>

        <View style={styles.group}>
          <Text style={styles.label}>{t('recipe.title')}</Text>
          <TextInput
            value={draft.title}
            onChangeText={(text) => setDraft((old) => ({ ...old, title: text }))}
            accessibilityLabel={t('recipe.title')}
            maxLength={RECIPE_LIMITS.title}
            returnKeyType="done"
            style={[ui.input, styles.title]}
          />
          <FormError
            message={tried && !draft.title.trim() ? t('recipe.needs.title') : null}
          />
        </View>

        {draft.parts.map((part, index) => (
          <View key={index} style={styles.group}>
            {index > 0 || first.parts[0]?.name ? (
              <PartName
                part={part}
                problem={tried ? partNameProblem(draft.parts, index) : null}
                onRename={(name) => setPart(index, { name })}
                onRemove={() => setParts(draft.parts.filter((_, at) => at !== index))}
              />
            ) : null}
            <Lines
              heading={t('recipe.ingredients')}
              item={t('recipe.ingredient')}
              lines={part.ingredients}
              maxLength={RECIPE_LIMITS.ingredientLength}
              onChange={(ingredients) => setPart(index, { ingredients })}
            />
            <Lines
              heading={t('recipe.steps')}
              item={t('recipe.step')}
              lines={part.steps}
              maxLength={RECIPE_LIMITS.stepLength}
              numbered
              onChange={(steps) => setPart(index, { steps })}
            />
          </View>
        ))}
        <View style={styles.addPart}>
          <AddButton
            label={t('recipe.part')}
            onPress={() => setParts([...draft.parts, emptyPart()])}
          />
        </View>

        <View style={styles.group}>
          <Text style={styles.label}>{t('recipe.notes')}</Text>
          <TextInput
            value={draft.notes}
            onChangeText={(notes) => setDraft((old) => ({ ...old, notes }))}
            accessibilityLabel={t('recipe.notes')}
            multiline
            maxLength={RECIPE_LIMITS.notes}
            textAlignVertical="top"
            style={[ui.input, styles.notes]}
          />
        </View>

        {onRemove ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setAsking('remove')}
            style={styles.removeImport}
          >
            <Text style={styles.removeImportText}>{t('recipe.removeImport')}</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, asking && styles.asking]}>
        {asking === 'discard' ? (
          <Ask
            question={t('page.discardConfirm')}
            confirm={t('action.discard')}
            onKeep={() => setAsking(null)}
            onConfirm={onDone}
          />
        ) : asking === 'remove' && onRemove ? (
          <Ask
            question={t('recipe.removeImportConfirm')}
            confirm={t('action.remove')}
            busy={busy}
            onKeep={() => setAsking(null)}
            onConfirm={() => void attempt(onRemove, t('recipe.notRemoved'))}
          />
        ) : (
          <>
            <FormError message={message} />
            <PillButton
              tone="accent"
              label={error && !problem ? t('action.retry') : t('action.save')}
              busy={busy}
              onPress={save}
            />
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { marginTop: spacing.sm },
  form: { gap: 20, paddingHorizontal: spacing.page, paddingBottom: spacing.md },
  source: { paddingBottom: 12, borderBottomWidth: hairline, borderBottomColor: colors.border },
  sourceLink: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  sourceText: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 17,
    lineHeight: 23,
    color: colors.accentText,
    textDecorationLine: 'underline',
  },
  from: { ...type.meta, fontSize: 15, lineHeight: 21 },
  group: { gap: 10 },
  label: { fontFamily: fonts.sansSemiBold, fontSize: 15, lineHeight: 20, color: colors.ink },
  title: { minHeight: 54, fontFamily: fonts.sansSemiBold, fontSize: 18 },
  line: { flexDirection: 'row', alignItems: 'flex-start' },
  number: { width: 26, paddingTop: 12, fontFamily: fonts.display, fontSize: 18, lineHeight: 24, color: colors.ink },
  lineInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    lineHeight: 22,
  },
  remove: { width: 44, height: 48, marginRight: -10, alignItems: 'center', justifyContent: 'center' },
  add: { alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  addText: { fontFamily: fonts.sansBold, fontSize: 16, lineHeight: 22, color: colors.accent },
  partHead: {
    gap: 10,
    paddingTop: spacing.md,
    borderTopWidth: hairline,
    borderTopColor: colors.border,
  },
  partName: { flex: 1, minWidth: 0, fontFamily: fonts.display, fontSize: 20 },
  addPart: {
    paddingVertical: 6,
    borderTopWidth: hairline,
    borderBottomWidth: hairline,
    borderColor: colors.border,
  },
  notes: { minHeight: 94, paddingVertical: 12, fontSize: 16, lineHeight: 22 },
  removeImport: { minHeight: 56, justifyContent: 'center' },
  removeImportText: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 17,
    lineHeight: 23,
    color: colors.errorText,
  },
  footer: { gap: spacing.sm, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
  asking: { paddingTop: 14, borderTopWidth: hairline, borderTopColor: colors.border },
});
