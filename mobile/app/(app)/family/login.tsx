import {
  MIN_LOGIN_AGE,
  MIN_PASSWORD_LENGTH,
  usernameSchema,
  type FamilyMember,
  type LoginRefusal,
  type NameRefusal,
  type SyncResponse,
} from '@bluetape/core/contracts';
import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCreateLogin, useMembers, useSync } from '../../../src/api';
import { AgeSwitch } from '../../../src/components/AgeSwitch';
import { DetailBar } from '../../../src/components/DetailBar';
import {
  LoginField,
  LoginPage,
  MadePasswordField,
  refusedBecause,
} from '../../../src/components/LoginFields';
import { useNameProblem } from '../../../src/components/NameLine';
import { StateView, ui } from '../../../src/components/ui';
import { newPassword } from '../../../src/password';
import { useNewLogin } from '../../../src/newLogin';

const MIN_USERNAME = 3;

/** Makes a login for someone without an email of their own, maybe one the family waits for. */
function NewLogin({
  data,
  members,
  person,
}: {
  data: SyncResponse;
  members: FamilyMember[];
  person: FamilyMember | undefined;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const create = useCreateLogin(data.family.id);
  const { show } = useNewLogin();
  const [requestId] = useState(randomUUID);
  const [name, setName] = useState(person?.displayName ?? '');
  const [typedUsername, setTypedUsername] = useState<string | null>(null);
  const [password, setPassword] = useState(newPassword);
  const [oldEnough, setOldEnough] = useState(false);
  const [checked, setChecked] = useState(false);
  const [refused, setRefused] = useState<LoginRefusal | NameRefusal | null>(null);
  const names = useNameProblem(members, person?.userId);

  // Follows the name until it is typed itself.
  const username = typedUsername ?? name.toLowerCase().replace(/[^a-z0-9_-]/g, '');

  const nameProblem =
    names.before(name) ?? (refused === 'nameTaken' ? t('family.nameTakenError', { name }) : null);
  const usernameProblem = !usernameSchema.safeParse(username).success
    ? username.length < MIN_USERNAME
      ? t('login.tooShortError', { count: MIN_USERNAME })
      : t('login.lettersError')
    : refused === 'usernameTaken' || refused === 'username'
      ? t(`login.refused.${refused}`)
      : null;
  const passwordProblem =
    password.length < MIN_PASSWORD_LENGTH
      ? t('login.tooShortError', { count: MIN_PASSWORD_LENGTH })
      : refused === 'password'
        ? t('login.refused.password')
        : null;

  const submit = async () => {
    setChecked(true);
    if (nameProblem || usernameProblem || passwordProblem || !oldEnough) return;
    try {
      const member = await create.mutateAsync({
        requestId,
        displayName: name.trim(),
        username,
        password,
        confirmedAge: MIN_LOGIN_AGE,
        waitingUserId: person?.userId,
      });
      show({ userId: member.userId, password });
      // Their page, when this was opened from it, goes on as the page of their login.
      router.dismissTo({ pathname: '/family/[userId]', params: { userId: member.userId } });
    } catch (error) {
      setRefused(refusedBecause<LoginRefusal | NameRefusal>(error));
    }
  };

  return (
    <LoginPage
      title={t('login.new')}
      action={t('action.create')}
      busy={create.isPending}
      error={create.isError && !refusedBecause(create.error) ? t('login.notMadeError') : null}
      onSubmit={() => void submit()}
    >
      <LoginField
        label={t('login.name')}
        value={name}
        onChangeText={(text) => {
          setName(text);
          if (typedUsername === null || refused === 'nameTaken') setRefused(null);
        }}
        error={checked ? nameProblem : null}
        autoCapitalize="words"
        maxLength={100}
        autoFocus={!person}
      />
      <LoginField
        label={t('login.username')}
        value={username}
        onChangeText={(text) => {
          setTypedUsername(text.toLowerCase().replace(/\s/g, ''));
          setRefused(null);
        }}
        error={checked ? usernameProblem : null}
        autoCapitalize="none"
        autoComplete="off"
        maxLength={32}
      />
      <MadePasswordField
        label={t('login.password')}
        value={password}
        error={checked ? passwordProblem : null}
        onChange={(text) => {
          setPassword(text);
          setRefused(null);
        }}
      />
      <AgeSwitch
        name={name.trim()}
        value={oldEnough}
        onChange={setOldEnough}
        missing={checked && !oldEnough}
      />
    </LoginPage>
  );
}

export default function NewLoginScreen() {
  const { t } = useTranslation();
  const { for: userId } = useLocalSearchParams<{ for?: string }>();
  const sync = useSync();
  const members = useMembers(sync.data?.family.id);
  if (sync.data && members.data) {
    return (
      <NewLogin
        data={sync.data}
        members={members.data}
        person={members.data.find((member) => member.waiting && member.userId === userId)}
      />
    );
  }
  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <DetailBar title={t('login.new')} />
      <StateView
        kind={sync.isError || members.isError ? 'error' : 'loading'}
        onRetry={() => void Promise.all([sync.refetch(), members.refetch()])}
      />
    </SafeAreaView>
  );
}
