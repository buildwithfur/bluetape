import { ADULT_AGE, MIN_LOGIN_AGE } from '@bluetape/core/contracts';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { FormError } from './form';
import { Rows, SwitchRow } from './rows';

/** The age rule, agreed to by the person or by whoever makes their login. */
export function AgeSwitch({
  name,
  value,
  onChange,
  missing,
}: {
  /** Whose login it is, when it isn't one's own. */
  name?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  missing: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View>
      <Rows>
        <SwitchRow
          label={t(name === undefined ? 'login.ageConsent.own' : 'login.ageConsent.theirs', {
            name: name || t('login.thisPerson'),
            age: MIN_LOGIN_AGE,
            adult: ADULT_AGE,
          })}
          value={value}
          onChange={onChange}
        />
      </Rows>
      <FormError message={missing ? t('login.ageRequired') : null} />
    </View>
  );
}
