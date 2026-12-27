import {
  MIN_LOGIN_AGE,
  MIN_PASSWORD_LENGTH,
  usernameSchema,
  type LoginRefusal,
  type SyncResponse,
} from '@bluetape/core/contracts';
import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCreateLogin, useSync } from '../../../src/api';
import { DetailBar } from '../../../src/components/DetailBar';
import { FormError } from '../../../src/components/form';
import {
  LoginField,
  LoginPage,
  MadePasswordField,
  refusedBecause,
} from '../../../src/components/LoginFields';
import { Rows, SwitchRow } from '../../../src/components/rows';
import { StateView, ui } from '../../../src/components/ui';
import { newPassword } from '../../../src/password';
import { useNewLogin } from '../../../src/newLogin';

const MIN_USERNAME = 3;

/** Makes a login for someone without an email of their own. */
function NewLogin({ data }: { data: SyncResponse }) {
  const { t } = useTranslation();
  const router = useRouter();
  const create = useCreateLogin(data.family.id);
  const { show } = useNewLogin();
  const [requestId] = useState(randomUUID);
  const [name, setName] = useState('');
  const [typedUsername, setTypedUsername] = useState<string | null>(null);
  const [password, setPassword] = useState(newPassword);
  const [oldEnough, setOldEnough] = useState(false);
  const [checked, setChecked] = useState(false);
  const [refused, setRefused] = useState<LoginRefusal | null>(null);

  // Follows the name until it is typed itself.
  const username = typedUsername ?? name.toLowerCase().replace(/[^a-z0-9_-]/g, '');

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
    if (!name.trim() || usernameProblem || passwordProblem || !oldEnough) return;
    try {
      const member = await create.mutateAsync({
        requestId,
        displayName: name.trim(),
        username,
        password,
        confirmedAge: MIN_LOGIN_AGE,
      });
      show({ userId: member.userId, password });
      router.replace({ pathname: '/family/[userId]', params: { userId: member.userId } });
    } catch (error) {
      setRefused(refusedBecause(error));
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
          if (typedUsername === null) setRefused(null);
        }}
        error={checked && !name.trim() ? t('family.nameRequired') : null}
        autoCapitalize="words"
        maxLength={100}
        autoFocus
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
      <View>
        <Rows>
          <SwitchRow
            label={t('login.age', { age: MIN_LOGIN_AGE })}
            value={oldEnough}
            onChange={setOldEnough}
          />
        </Rows>
        <FormError
          message={checked && !oldEnough ? t('login.ageRequired', { age: MIN_LOGIN_AGE }) : null}
        />
      </View>
    </LoginPage>
  );
}

export default function NewLoginScreen() {
  const { t } = useTranslation();
  const sync = useSync();
  if (sync.data) return <NewLogin data={sync.data} />;
  return (
    <SafeAreaView edges={['top']} style={ui.screen}>
      <DetailBar title={t('login.new')} />
      <StateView kind={sync.isError ? 'error' : 'loading'} onRetry={() => void sync.refetch()} />
    </SafeAreaView>
  );
}
