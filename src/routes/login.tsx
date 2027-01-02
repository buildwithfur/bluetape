import { SignIn } from '@clerk/clerk-react'
import { useTranslation } from 'react-i18next'

/**
 * Web sign-in is delegated to Clerk's prebuilt flow. It covers Google, Apple,
 * email/password, and username (when enabled on the Clerk instance), so the
 * custom OTP/reset machinery from Convex Auth is no longer duplicated here.
 */
export default function Login() {
  const { t } = useTranslation()

  return (
    <main className="min-h-screen bg-background px-6 py-10">
      <div className="mx-auto flex w-full max-w-[420px] flex-col items-center">
        <img
          src="/bluetape-mark.png"
          alt=""
          aria-hidden="true"
          className="size-20 object-contain"
        />
        <h1 className="mt-5 text-center text-[30px] font-semibold leading-tight tracking-[-0.03em] text-ink">
          {t('app.name')}
        </h1>
        <div className="mt-6 w-full">
          <SignIn
            routing="hash"
            appearance={{
              variables: {
                colorPrimary: '#B7560F',
                colorBackground: '#FBF8F2',
                colorText: '#0A2950',
                colorTextSecondary: '#5A5660',
                colorInputBackground: '#FFFFFF',
                colorInputText: '#0A2950',
                borderRadius: '8px',
                fontFamily:
                  'Satoshi, -apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif',
              },
            }}
          />
        </div>
      </div>
    </main>
  )
}
