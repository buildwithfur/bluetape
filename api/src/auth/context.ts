/**
 * Family role types. `owner` is never stored on `family_members`: it is derived
 * from `families.owner_user_id`. The canonical definitions live in the shared
 * contracts so web, Expo, and API cannot drift.
 */
export type { FamilyRole, FamilyRoleWithOwner } from '@bluetape/core/contracts';
