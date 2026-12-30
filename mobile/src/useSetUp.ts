import { useUser } from '@clerk/expo';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useProfile, useSetUpProfile } from './api';

/**
 * What someone new still has to give before anything else: a name, and a yes to the age rule.
 * `given` is what the family that invites them calls them, which they can change.
 */
export function useSetUp(given: string | null = null) {
  const { i18n } = useTranslation();
  const { user } = useUser();
  const profile = useProfile();
  const setUp = useSetUpProfile();
  const [typed, setTyped] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [checked, setChecked] = useState(false);
  // Decided once, so that nothing leaves the screen while it is being saved.
  const [asks, setAsks] = useState<{ name: boolean; age: boolean } | null>(null);
  if (!asks && profile.data !== undefined) {
    setAsks({ name: profile.data === null, age: !profile.data?.ageConfirmed });
  }

  const asksName = Boolean(asks?.name) || given !== null;
  const name = typed ?? given ?? profile.data?.displayName ?? user?.firstName ?? '';

  return {
    profile,
    asks: asks && { ...asks, name: asksName },
    name,
    setName: setTyped,
    agreed,
    setAgreed,
    nameMissing: checked && asksName && !name.trim(),
    ageMissing: checked && Boolean(asks?.age) && !agreed,
    /** Shows what is missing. True when nothing is. */
    check: () => {
      setChecked(true);
      return asks !== null && (!asksName || name.trim() !== '') && (!asks.age || agreed);
    },
    save: async () => {
      if (profile.data?.ageConfirmed) return;
      await setUp.mutateAsync({
        ...(asks?.name ? { displayName: name.trim() } : {}),
        locale: i18n.language,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        ageConfirmed: true,
      });
    },
  };
}
