/** The parts of Clerk's sign-up that finishing one needs. */
interface PendingSignUp {
  status: string | null;
  missingFields: string[];
  emailAddress: string | null;
  createdSessionId: string | null;
  update: (params: { username: string }) => Promise<PendingSignUp>;
}

const MAX_BASE_LENGTH = 20;

/** A valid, probably unused username, such as `dana_4821`. */
export function suggestUsername(email: string | null, random = Math.random()): string {
  const base = (email?.split('@')[0] ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, MAX_BASE_LENGTH);
  // Clerk refuses a username of digits only.
  const name = /[a-z]/.test(base) ? base : 'user';
  return `${name}_${1000 + Math.floor(random * 9000)}`;
}

/**
 * Apple and Google give no username, which Clerk requires, so a new person's
 * sign-up stops one field short. Fills it in and returns the new session, or
 * null when something else is missing.
 */
export async function finishSocialSignUp(signUp: PendingSignUp): Promise<string | null> {
  if (signUp.missingFields.length !== 1 || signUp.missingFields[0] !== 'username') return null;
  const done = await signUp.update({ username: suggestUsername(signUp.emailAddress) });
  return done.createdSessionId;
}
