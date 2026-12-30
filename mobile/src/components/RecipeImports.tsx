import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { TextInput } from './TextInput';
import { Text } from './Text';
import type { RecipeImportRow } from '@bluetape/core/contracts/recipes';
import {
  isImporting,
  useDiscardImport,
  useImportRecipe,
  useRecipeImports,
  useRetryImport,
} from '../api';
import { useAiPermission } from '../aiPermission';
import { importProblem, importProgress, shortLink, webLink } from '../recipeImport';
import { colors, fonts, hairline, spacing, type } from '../theme';
import { FormError, SmallButton } from './form';
import { LitView, type Lit } from './Lit';
import { RollAvatar, type Person } from './people';
import { RoundButton, ui } from './ui';

function LinkField({
  onImport,
  onSaved,
}: {
  onImport: (jobId: string) => void;
  onSaved: (recipeId: string) => void;
}) {
  const { t } = useTranslation();
  const start = useImportRecipe();
  const { withAi } = useAiPermission();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    if (start.isPending) return;
    const link = webLink(text);
    setError(link ? null : t('recipe.notALink'));
    if (link) withAi(() => void run(link));
  };
  const run = async (link: string) => {
    try {
      const { kind, recipeId, jobId } = await start.mutateAsync(link);
      setText('');
      if (kind === 'recipe') onSaved(recipeId);
      else if (jobId) onImport(jobId);
    } catch {
      setError(t('recipe.importNotStarted'));
    }
  };

  return (
    <View style={styles.link}>
      <View style={styles.linkRow}>
        <TextInput
          value={text}
          onChangeText={(value) => {
            setText(value);
            setError(null);
          }}
          accessibilityLabel={t('recipe.link')}
          placeholder={t('recipe.link')}
          placeholderTextColor={colors.textTertiary}
          autoCapitalize="none"
          autoCorrect={false}
          inputMode="url"
          returnKeyType="go"
          onSubmitEditing={() => submit()}
          style={[ui.input, ui.rowText]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('recipe.import')}
          accessibilityState={{ busy: start.isPending }}
          onPress={() => submit()}
          style={({ pressed }) => [
            styles.import,
            pressed && { backgroundColor: colors.accentHover },
          ]}
        >
          {start.isPending ? (
            <ActivityIndicator color={colors.textOnAccent} />
          ) : (
            <Text style={styles.importText}>{t('recipe.import')}</Text>
          )}
        </Pressable>
      </View>
      <FormError message={error} />
    </View>
  );
}

function Progress({ at, count }: { at: number; count: number }) {
  return (
    <View accessible={false} style={styles.bars}>
      {Array.from({ length: count }, (_, step) => (
        <View
          key={step}
          style={[
            styles.bar,
            step < at && { backgroundColor: colors.accent },
            step === at && { backgroundColor: colors.accentSoft },
          ]}
        />
      ))}
    </View>
  );
}

function ImportRow({
  row,
  starter,
  lit,
  onReview,
}: {
  row: RecipeImportRow;
  /** Who started it, when that is someone else. */
  starter: Person | undefined;
  lit: Lit | undefined;
  onReview: () => void;
}) {
  const { t } = useTranslation();
  const retry = useRetryImport();
  const { withAi } = useAiPermission();
  const remove = useDiscardImport();
  const running = isImporting(row);
  const failed = row.status === 'failed';
  const progress = importProgress(row);
  const link = shortLink(row.sourceUrl);

  const status = running
    ? t(`recipe.importing.${progress.step}`)
    : failed
      ? t(`recipe.importProblem.${importProblem(row)}`)
      : t('recipe.readyToReview');
  const problem = retry.isError
    ? t('recipe.importNotStarted')
    : remove.isError
      ? t('recipe.notRemoved')
      : null;
  const drop = () => {
    if (!remove.isPending) remove.mutate(row.id);
  };

  return (
    <LitView lit={lit} style={styles.row}>
      <View style={styles.rowHead}>
        <View style={ui.rowText}>
          <Text numberOfLines={1} style={styles.name}>
            {running || failed ? link : row.title || link}
          </Text>
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.status, failed && { color: colors.errorText }]}
          >
            {status}
          </Text>
        </View>
        {starter ? (
          <View accessible accessibilityLabel={t('recipe.startedBy', { name: starter.name })}>
            <RollAvatar label={starter.name} tape={starter.tape} size={32} />
          </View>
        ) : null}
        {running ? (
          <RoundButton
            icon="close"
            label={t('recipe.removeNamed', { name: link })}
            onPress={drop}
          />
        ) : failed ? null : (
          <SmallButton tone="accent" label={t('recipe.review')} onPress={onReview} />
        )}
      </View>
      {running ? <Progress at={progress.at} count={progress.count} /> : null}
      {failed ? (
        <View style={styles.choices}>
          <SmallButton
            label={t('action.retry')}
            onPress={() => {
              if (!retry.isPending) withAi(() => retry.mutate(row.id));
            }}
          />
          <SmallButton label={t('action.remove')} onPress={drop} />
        </View>
      ) : null}
      <FormError message={problem} />
    </LitView>
  );
}

/** Where recipes come in: a link to read, and the ones not saved yet. */
export function RecipeImports({
  people,
  onShow,
  onReview,
  onSaved,
}: {
  people: Person[];
  /** Brings a row into view. */
  onShow: Lit['onShow'];
  onReview: (jobId: string) => void;
  /** The link belongs to a recipe that is already saved. */
  onSaved: (recipeId: string) => void;
}) {
  const imports = useRecipeImports();
  const [litId, setLitId] = useState<string | null>(null);

  return (
    <View>
      <LinkField onImport={setLitId} onSaved={onSaved} />
      {imports.data?.map((row) => (
        <ImportRow
          key={row.id}
          row={row}
          starter={people.find(({ userId, you }) => userId === row.createdBy && !you)}
          lit={
            row.id === litId
              ? { color: colors.accentGlow, onShow, onEnd: () => setLitId(null) }
              : undefined
          }
          onReview={() => onReview(row.id)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  link: { gap: spacing.sm, paddingBottom: spacing.xs },
  linkRow: { flexDirection: 'row', gap: spacing.sm },
  import: {
    minWidth: 92,
    minHeight: 52,
    paddingHorizontal: 20,
    borderRadius: 14,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  importText: {
    fontFamily: fonts.sansBold,
    fontSize: 17,
    lineHeight: 24,
    color: colors.textOnAccent,
  },
  row: {
    gap: 10,
    marginHorizontal: -spacing.page,
    paddingHorizontal: spacing.page,
    paddingVertical: 12,
    borderBottomWidth: hairline,
    borderBottomColor: colors.border,
  },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontFamily: fonts.sansBold, fontSize: 17, lineHeight: 23, color: colors.ink },
  status: { ...type.meta, fontFamily: fonts.sansMedium, fontSize: 15, lineHeight: 21 },
  bars: { flexDirection: 'row', gap: 4 },
  bar: { flex: 1, height: 8, backgroundColor: colors.border },
  choices: { flexDirection: 'row', gap: spacing.sm },
});
