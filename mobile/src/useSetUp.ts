import { useUser } from '@clerk/expo';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useProfile, useSetUpProfile } from './api';

/** What someone new still has to give before anything else: a name, and a yes to the age rule. */
export function useSetUp() {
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

  const name = typed ?? profile.data?.displayName ?? user?.firstName ?? '';

  return {
    profile,
    asks,
    name,
    setName: setTyped,
    agreed,
    setAgreed,
    nameMissing: checked && Boolean(asks?.name) && !name.trim(),
    ageMissing: checked && Boolean(asks?.age) && !agreed,
    /** Shows what is missing. True when nothing is. */
    check: () => {
      setChecked(true);
      return asks !== null && (!asks.name || name.trim() !== '') && (!asks.age || agreed);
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
