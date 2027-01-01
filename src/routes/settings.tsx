import { useState } from 'react'
import { Check } from '@phosphor-icons/react'
import { useTranslation } from 'react-i18next'
import { TopBar } from '@/components/AppShell'
import { EmptyState } from '@/components/EmptyState'
import { useWithAi } from '@/components/AiPermission'
import { useCurrentProfile, useSetAiConsent, useUpdateProfile } from '@/data/hooks'
import i18n, { supportedLocales, type SupportedLocale } from '@/i18n'
import { cn } from '@/lib/cn'

export default function Settings() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const updateProfile = useUpdateProfile()
  const withAi = useWithAi()
  const setAiConsent = useSetAiConsent()
  const [savingAi, setSavingAi] = useState(false)
  const [aiFailed, setAiFailed] = useState(false)
  const [saving, setSaving] = useState<SupportedLocale | null>(null)
  const [message, setMessage] = useState<'saved' | 'failed' | null>(null)

  if (!profile) {
    return (
      <>
        <TopBar title={t('settings.language')} back backOnDesktop={false} />
        <EmptyState>{t('common.loading')}</EmptyState>
      </>
    )
  }

  async function disallowAi() {
    setSavingAi(true)
    setAiFailed(false)
    try {
      await setAiConsent(false)
    } catch {
      setAiFailed(true)
    } finally {
      setSavingAi(false)
    }
  }

  async function selectLanguage(locale: SupportedLocale) {
    if (locale === profile?.locale || saving) return
    const previousLocale = i18n.resolvedLanguage ?? i18n.language
    setSaving(locale)
    setMessage(null)
    await i18n.changeLanguage(locale)
    try {
      await updateProfile({ locale })
      setMessage('saved')
    } catch {
      await i18n.changeLanguage(previousLocale)
      setMessage('failed')
    } finally {
      setSaving(null)
    }
  }

  return (
    <>
      <TopBar title={t('settings.language')} back backOnDesktop={false} />
      <section className="border-t border-border-subtle">
        <div className="page-px pb-3 pt-5">
          <p className="text-sm text-text-secondary">{t('settings.languageDescription')}</p>
        </div>
        <ul className="border-t border-border-subtle">
          {supportedLocales.map((locale) => {
            const selected = profile.locale === locale
            return (
              <li key={locale} className="border-b border-border-subtle">
                <button
                  type="button"
                  onClick={() => void selectLanguage(locale)}
                  disabled={saving !== null}
                  aria-pressed={selected}
                  className={cn(
                    'page-px flex min-h-14 w-full items-center justify-between gap-3 text-left transition-colors',
                    selected ? 'bg-accent-bg' : 'hover:bg-surface-hover active:bg-surface-active',
                  )}
                >
                  <span className="text-[16px] font-medium text-text-primary">
                    {t(`language.${locale}`)}
                  </span>
                  {selected && <Check size={18} weight="bold" className="text-accent" aria-hidden="true" />}
                </button>
              </li>
            )
          })}
        </ul>
        {message && (
          <p
            role="status"
            className={cn(
              'page-px pt-3 text-sm',
              message === 'failed' ? 'text-error-accent' : 'text-success-text',
            )}
          >
            {t(message === 'failed' ? 'settings.languageSaveFailed' : 'settings.languageSaved')}
          </p>
        )}
        <div className="mt-5 border-y border-border-subtle">
          <button
            type="button"
            role="switch"
            aria-checked={profile.aiConsent}
            disabled={savingAi}
            onClick={() => (profile.aiConsent ? void disallowAi() : withAi(() => setAiFailed(false)))}
            className="page-px flex min-h-14 w-full items-center justify-between gap-4 text-left transition-colors hover:bg-surface-hover"
          >
            <span className="text-[16px] font-medium text-text-primary">{t('ai.features')}</span>
            <span
              aria-hidden="true"
              className={cn(
                'relative h-7 w-12 shrink-0 rounded-full transition-colors',
                profile.aiConsent ? 'bg-accent' : 'bg-border-strong',
              )}
            >
              <span
                className={cn(
                  'absolute left-1 top-1 h-5 w-5 rounded-full bg-surface-floating shadow-sm transition-transform',
                  profile.aiConsent && 'translate-x-5',
                )}
              />
            </span>
          </button>
        </div>
        {aiFailed && (
          <p role="alert" className="page-px pt-3 text-sm text-error-accent">
            {t('ai.saveFailed')}
          </p>
        )}
      </section>
    </>
  )
}
