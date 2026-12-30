import { FEATURES, type Feature } from '@bluetape/core/contracts/features';
import { AppError } from './errors.js';
import { envValue } from './openrouter.js';

/** Each holds user IDs separated by commas, or `everyone`. Unset is off. */
const VARIABLES: Record<Feature, string> = {
  mealPlans: 'FEATURE_MEAL_PLANS',
  liveTalk: 'FEATURE_LIVE_TALK',
};

function isOn(feature: Feature, userId: string): boolean {
  const people = envValue(VARIABLES[feature])?.split(',').map((id) => id.trim()) ?? [];
  return people.includes('everyone') || people.includes(userId);
}

export const featuresFor = (userId: string): Feature[] =>
  FEATURES.filter((feature) => isOn(feature, userId));

/** Call this in the service, before anything that costs money. */
export function requireFeature(feature: Feature, userId: string): void {
  if (!isOn(feature, userId)) {
    throw new AppError(403, 'forbidden', 'This feature is off for this account');
  }
}
