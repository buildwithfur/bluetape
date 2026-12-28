import { useTranslation } from 'react-i18next';
import { Share } from 'react-native';
import { inviteLink } from './api';

/** Opens the share sheet with a family's invite link. False when it was closed without sharing. */
export function useShareInvite() {
  const { t } = useTranslation();
  return async (family: string, token: string): Promise<boolean> => {
    try {
      const { action } = await Share.share({
        message: t('family.inviteMessage', { family, code: inviteLink(token) }),
      });
      return action !== Share.dismissedAction;
    } catch {
      return false;
    }
  };
}
