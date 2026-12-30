import { FEATURES, type Feature } from '@bluetape/core/contracts/features';
import { AppError } from './errors.js';
import { envValue } from './openrouter.js';

/** Each holds user and family IDs separated by commas, or `everyone`. Unset is off. */
const VARIABLES: Record<Feature, string> = {
  mealPlans: 'FEATURE_MEAL_PLANS',
  liveTalk: 'FEATURE_LIVE_TALK',
  onlineListening: 'FEATURE_ONLINE_LISTENING',
};

export function hasFeature(feature: Feature, userId: string, familyId: string): boolean {
  const ids = envValue(VARIABLES[feature])?.split(',').map((id) => id.trim()) ?? [];
  return ['everyone', userId, familyId].some((id) => ids.includes(id));
}

export const featuresFor = (userId: string, familyId: string): Feature[] =>
  FEATURES.filter((feature) => hasFeature(feature, userId, familyId));

/** Call this in the service, before anything that costs money. */
export function requireFeature(feature: Feature, userId: string, familyId: string): void {
  if (!hasFeature(feature, userId, familyId)) {
    throw new AppError(403, 'forbidden', 'This feature is off for this account');
  }
}
