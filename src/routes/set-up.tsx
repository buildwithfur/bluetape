import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ADULT_AGE, MIN_LOGIN_AGE } from '@bluetape/core/contracts'
import { useAuthActions, useSession } from '@/auth/AuthProvider'
import { TopBar } from '@/components/AppShell'
import { Button } from '@/components/Button'
import { useEnsureProfile, type ProfileDoc } from '@/data/hooks'

/** What someone new gives before anything else: a name, and a yes to the age rule. */
export function SetUp({ profile }: { profile: ProfileDoc | null }) {
  const { t, i18n } = useTranslation()
  const { firstName } = useSession()
  const { signOut } = useAuthActions()
  const ensureProfile = useEnsureProfile()
  const [typed, setTyped] = useState<string | null>(null)
  const [agreed, setAgreed] = useState(false)
  const [checked, setChecked] = useState(false)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)

  const name = (typed ?? firstName ?? '').trim()
  const nameMissing = checked && !profile && !name
  const ageMissing = checked && !agreed

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setChecked(true)
    setFailed(false)
    if (!agreed || (!profile && !name)) return
    setBusy(true)
    try {
      await ensureProfile({
        ...(profile ? {} : { displayName: name }),
        locale: i18n.language,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        ageConfirmed: true,
      })
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <TopBar title={t('app.name')} showSearch={false} />
      <form
        noValidate
        onSubmit={save}
        className="flex-1 flex flex-col justify-center gap-6 app-max-w mx-auto w-full page-px py-8"
      >
        {!profile && (
          <label className="flex flex-col gap-1.5">
            <span className="label-caps text-text-tertiary">{t('login.yourName')}</span>
            <input
              value={typed ?? firstName ?? ''}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="given-name"
              maxLength={100}
              aria-invalid={nameMissing}
              aria-describedby={nameMissing ? 'name-missing' : undefined}
              className="h-12 px-3 rounded-xs bg-surface border border-border-line text-[16px] text-text-primary focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
            />
            {nameMissing && (
              <span id="name-missing" role="alert" className="text-sm text-error-text">
                {t('login.nameRequired')}
              </span>
            )}
          </label>
        )}
        <div className="flex flex-col gap-1.5">
          <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-[16px] leading-relaxed text-text-primary">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(event) => setAgreed(event.target.checked)}
              aria-invalid={ageMissing}
              aria-describedby={ageMissing ? 'age-missing' : undefined}
              className="mt-0.5 size-[22px] shrink-0 accent-accent"
            />
            {t('login.ageConsent.own', { age: MIN_LOGIN_AGE, adult: ADULT_AGE })}
          </label>
          {ageMissing && (
            <p id="age-missing" role="alert" className="text-sm text-error-text">
              {t('login.ageRequired')}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-3">
          {failed && (
            <p role="alert" className="text-sm text-error-text">
              {t('login.setUpFailed')}
            </p>
          )}
          <Button type="submit" variant="primary" disabled={busy} className="w-full">
            {t('action.next')}
          </Button>
          <Button variant="ghost" type="button" disabled={busy} onClick={() => void signOut()}>
            {t('action.signOut')}
          </Button>
        </div>
      </form>
    </div>
  )
}
