/** The code in an invite, from a whole link or on its own. */
export function inviteToken(input: string): string {
  const [, token] = input.trim().split('/invite/');
  return token?.split(/[/?#\s]/)[0] || input.trim();
}

/** Why an invite could not be opened. */
export function inviteProblem(error: { status: number } | null): 'offline' | 'gone' | 'failed' {
  if (error?.status === 0) return 'offline';
  return error?.status === 404 ? 'gone' : 'failed';
}

let held: string | null = null;

/** Keeps an invite that was opened while signed out, until the person has signed in. */
export const holdInvite = (token: string | null) => {
  held = token;
};
export const heldInvite = (): string | null => held;
