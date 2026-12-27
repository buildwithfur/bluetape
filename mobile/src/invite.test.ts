import { describe, expect, it } from 'vitest';
import { inviteProblem, inviteToken } from './invite';

describe('invites', () => {
  it('takes a whole link or just the code', () => {
    expect(inviteToken(' https://bluetape.example/invite/x8TkQ?from=chat ')).toBe('x8TkQ');
    expect(inviteToken('bluetape.example/invite/x8TkQ')).toBe('x8TkQ');
    expect(inviteToken('x8TkQ')).toBe('x8TkQ');
  });

  it('tells a dead invite from a missing connection', () => {
    expect(inviteProblem({ status: 0 })).toBe('offline');
    expect(inviteProblem({ status: 404 })).toBe('gone');
    expect(inviteProblem({ status: 500 })).toBe('failed');
  });
});
