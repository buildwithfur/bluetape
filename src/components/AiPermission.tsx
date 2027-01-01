import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { BottomSheet } from '@/components/BottomSheet'
import { Button } from '@/components/Button'
import { apiBaseUrl } from '@/data/api'
import { useCurrentProfile, useSetAiConsent } from '@/data/hooks'

/** Runs `action` now if the person allows AI, or once they do. "Not now" drops it. */
type WithAi = (action: () => void) => void

const AiPermissionContext = createContext<WithAi | null>(null)

/** Asks before a person's text first goes to AI. */
export function AiPermissionProvider({ children }: { children: ReactNode }) {
  const allows = useCurrentProfile()?.aiConsent === true
  const [waiting, setWaiting] = useState<{ action: () => void } | null>(null)
  const withAi = useCallback<WithAi>(
    (action) => (allows ? action() : setWaiting({ action })),
    [allows],
  )
  const close = useCallback(() => setWaiting(null), [])

  return (
    <AiPermissionContext.Provider value={withAi}>
      {children}
      {waiting && <AiPermissionSheet action={waiting.action} onClose={close} />}
    </AiPermissionContext.Provider>
  )
}

export function useWithAi(): WithAi {
  const withAi = useContext(AiPermissionContext)
  if (!withAi) throw new Error('useWithAi needs an AiPermissionProvider above it')
  return withAi
}

/** What goes to AI and who gets it, before any of it does. */
function AiPermissionSheet({ action, onClose }: { action: () => void; onClose: () => void }) {
  const { t } = useTranslation()
  const setConsent = useSetAiConsent()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const sent = useMemo(
    () => [
      { title: t('ai.translation'), text: t('ai.consentTranslation') },
      { title: t('ai.mealPlans'), text: t('ai.consentMealPlans') },
      { title: t('ai.recipeImport'), text: t('ai.consentRecipeImport') },
    ],
    [t],
  )

  async function allow() {
    setBusy(true)
    setFailed(false)
    try {
      await setConsent(true)
    } catch {
      setFailed(true)
      setBusy(false)
      return
    }
    onClose()
    action()
  }

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={t('ai.allowTitle')}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t('action.notNow')}
          </Button>
          <Button variant="primary" onClick={() => void allow()} disabled={busy}>
            {t('action.allow')}
          </Button>
        </>
      }
    >
      <Facts heading={t('ai.sent')} facts={sent} />
      <Facts
        heading={t('ai.receivers')}
        facts={[{ title: 'OpenRouter', text: t('ai.consentReceivers') }]}
      />
      <a
        href={`${apiBaseUrl}/privacy`}
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-h-11 items-center text-[16px] text-accent underline underline-offset-2"
      >
        {t('account.privacyPolicy')}
      </a>
      {failed && (
        <p role="alert" className="text-sm text-error-text">
          {t('ai.saveFailed')}
        </p>
      )}
    </BottomSheet>
  )
}

function Facts({ heading, facts }: { heading: string; facts: { title: string; text: string }[] }) {
  return (
    <section className="mb-4">
      <h2 className="label-caps text-text-tertiary">{heading}</h2>
      <dl>
        {facts.map(({ title, text }) => (
          <div key={title} className="border-b border-border-subtle py-3">
            <dt className="text-[16px] font-medium text-ink">{title}</dt>
            <dd className="mt-0.5 text-sm leading-relaxed text-text-secondary">{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
