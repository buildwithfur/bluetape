import type { FamilySummary } from '@bluetape/core/contracts';
import { useMutation } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFamilies } from '../src/api';
import { Ask, FormError, PillButton } from '../src/components/form';
import { Rows, SwitchRow, ValueRow } from '../src/components/rows';
import { TitleTape } from '../src/components/setUp';
import { StateView, ui } from '../src/components/ui';
import { EMPTY_DRAWINGS } from '../src/drawings';
import { bringToFamily } from '../src/onPhone/bring';
import {
  ALL,
  countParts,
  forMember,
  pickParts,
  type Parts,
  type PhoneData,
} from '../src/onPhone/data';
import { useOnPhone } from '../src/onPhone/OnPhone';
import { endOnPhone, postponeBringing, usePhoneData } from '../src/onPhone/store';
import { spacing } from '../src/theme';

const total = (data: PhoneData) => {
  const { tasks, shopping, notes } = countParts(data);
  return tasks + shopping + notes;
};

function Bring({ data, family, all }: { data: PhoneData; family: FamilySummary; all: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [parts, setParts] = useState<Parts>(ALL);
  /** What is about to be brought, while asking about the rest. */
  const [asking, setAsking] = useState<PhoneData | null>(null);
  const bring = useMutation({
    mutationFn: (chosen: PhoneData) => bringToFamily(family.id, chosen),
    onSuccess: endOnPhone,
  });

  const allowed = family.role === 'user' ? forMember(data) : data;
  const everything = total(data);
  const counts = countParts(allowed);
  const chosen = pickParts(allowed, parts);
  const count = total(chosen);

  // Nothing to choose from: only what is done or bought, if anything.
  const byItself = all || everything === 0;
  const started = useRef(false);
  const { mutate } = bring;
  useEffect(() => {
    if (!byItself || started.current) return;
    started.current = true;
    mutate(allowed);
  }, [allowed, byItself, mutate]);

  const failure = (
    <>
      <FormError message={bring.isError ? t('bring.failed') : null} />
      {bring.isError ? (
        <PillButton
          tone="outline"
          label={t('action.notNow')}
          onPress={() => {
            postponeBringing();
            router.replace('/');
          }}
        />
      ) : null}
    </>
  );

  if (byItself) {
    return (
      <View style={styles.middle}>
        {bring.isError ? (
          <View style={styles.footer}>
            <PillButton
              tone="accent"
              label={t('action.retry')}
              onPress={() => mutate(allowed)}
            />
            {failure}
          </View>
        ) : (
          <StateView kind="loading" />
        )}
      </View>
    );
  }

  const row = (part: keyof Parts, drawing: keyof typeof EMPTY_DRAWINGS, label: string) =>
    counts[part] > 0 ? (
      <SwitchRow
        drawing={EMPTY_DRAWINGS[drawing]}
        label={label}
        value={parts[part]}
        onChange={(on) => {
          setAsking(null);
          setParts({ ...parts, [part]: on });
        }}
      />
    ) : null;

  const nothing = pickParts(data, { tasks: false, shopping: false, notes: false });
  const leave = (left: PhoneData) => (total(left) === 0 ? endOnPhone() : mutate(left));

  return (
    <>
      <ScrollView contentContainerStyle={styles.page}>
        <TitleTape title={t('bring.title', { family: family.name })} />
        <View style={ui.content}>
          <Rows>
            {row('tasks', 'today', t('today.tasks', { count: counts.tasks }))}
            {row('shopping', 'shopping', t('shopping.toBuy', { count: counts.shopping }))}
            {row('notes', 'notes', t('bring.notes', { count: counts.notes }))}
            {total(allowed) < everything ? (
              <ValueRow label={t('bring.managed')} value={t('bring.adminsOnly')} />
            ) : null}
          </Rows>
        </View>
      </ScrollView>
      <View style={styles.footer}>
        {asking && !bring.isPending ? (
          <Ask
            question={t('bring.deleteConfirm', { count: everything - total(asking) })}
            keep={t('action.back')}
            confirm={t('action.delete')}
            onKeep={() => setAsking(null)}
            onConfirm={() => leave(asking)}
          />
        ) : (
          <>
            {count > 0 ? (
              <PillButton
                tone="accent"
                label={t('bring.bring', { count })}
                busy={bring.isPending}
                onPress={() => (count < everything ? setAsking(chosen) : mutate(chosen))}
              />
            ) : null}
            <PillButton
              tone="outline"
              label={t('bring.deleteAll', { count: everything })}
              disabled={bring.isPending}
              onPress={() => setAsking(nothing)}
            />
          </>
        )}
        {failure}
      </View>
    </>
  );
}

/** For someone who has signed in: what was on this phone goes to their family, or is deleted. */
export default function BringScreen() {
  const { all } = useLocalSearchParams<{ all?: string }>();
  const onPhone = useOnPhone();
  const data = usePhoneData();
  const families = useFamilies();
  const family = families.data?.find(({ current }) => current) ?? families.data?.[0];

  if (!data) return <Redirect href={all ? '/start' : '/'} />;
  if (onPhone || (families.data && !family)) return <Redirect href="/" />;
  return (
    <SafeAreaView style={ui.screen}>
      {family ? (
        <Bring data={data} family={family} all={all !== undefined} />
      ) : (
        <View style={styles.middle}>
          <StateView
            kind={families.isError ? 'error' : 'loading'}
            onRetry={() => void families.refetch()}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  middle: { flex: 1, justifyContent: 'center' },
  page: { flexGrow: 1, gap: spacing.page, paddingTop: 64, paddingBottom: spacing.md },
  footer: { gap: 10, paddingHorizontal: spacing.page, paddingVertical: spacing.sm },
});
