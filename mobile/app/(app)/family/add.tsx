import type { FamilyMember } from '@bluetape/core/contracts';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMembers, useSync } from '../../../src/api';
import { DetailBar } from '../../../src/components/DetailBar';
import { LoginField, LoginPage } from '../../../src/components/LoginFields';
import { useNewPerson } from '../../../src/components/NameLine';
import { StateView, ui } from '../../../src/components/ui';

function AddSomeone({ familyId, members }: { familyId: string; members: FamilyMember[] }) {
  const { t } = useTranslation();
  const router = useRouter();
  const person = useNewPerson(familyId, members);
  const { value, onChange, busy, error } = person.line;

  const submit = async (name?: string) => {
    const added = await person.add(name);
    if (added) {
      router.replace({ pathname: '/family/[userId]', params: { userId: added.userId } });
    }
  };
  return (
    <LoginPage
      title={t('family.add')}
      action={t('action.add')}
      busy={busy}
      error={null}
      onSubmit={() => void submit()}
    >
      <LoginField
        label={t('login.name')}
        value={value}
        onChangeText={onChange}
        onSubmitEditing={({ nativeEvent }) => void submit(nativeEvent.text)}
        error={error}
        autoCapitalize="words"
        autoFocus
        maxLength={100}
        returnKeyType="done"
        submitBehavior="submit"
      />
    </LoginPage>
  );
}

/** Adds someone by name. How they join comes next, on their own page. */
export default function AddSomeoneScreen() {
  const { t } = useTranslation();
  const sync = useSync();
  const members = useMembers(sync.data?.family.id);
  if (sync.data && members.data) {
    return <AddSomeone familyId={sync.data.family.id} members={members.data} />;
  }
  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <DetailBar title={t('family.add')} />
      <StateView
        kind={sync.isError || members.isError ? 'error' : 'loading'}
        onRetry={() => void Promise.all([sync.refetch(), members.refetch()])}
      />
    </SafeAreaView>
  );
}
