# ADR 003: Meal planning

## Status

Accepted

## Context

A family settles three things about food: what to eat, what to buy and how to cook it. Bluetape already covers buying (Shopping) and cooking (Recipes). OurMenu, a separate app by the same owner, covers deciding. Its useful parts are rebuilt here from the need, not copied from its code.

## Decision

A plan is dishes on dates, in one table: `planned_dishes`. Adding a dish by hand and confirming an AI plan are the same call.

| Question | OurMenu | Bluetape | Why |
|---|---|---|---|
| Where a suggested plan lives | Job and staging tables, polled | On the phone until it is confirmed | One person reviews it within minutes. No statuses, polling or cleanup |
| Meals already planned | Asks to add or override | Fills only empty meals | Nothing is overwritten. "Reset week" covers starting over |
| A dish's recipe | Web search for every dish | The family's saved recipes | One kind of recipe in the app |
| Ingredients | A week list saved with the AI reply | Read from the dishes | The list always matches the dishes kept |
| Food at home | A pantry list kept by hand | "Use up", offering recently bought items | The list had one use and goes stale |

- Any member can read the plan, add dishes and link recipes. Removing someone else's dish, resetting a week and asking AI are for admins and the owner, as elsewhere in Bluetape.
- The phone makes each dish's ID, so saving again after a lost reply adds nothing. A save is all or nothing.
- The server checks every AI reply. Unusable dishes are dropped and leave a gap to regenerate; a reply with nothing usable is an error.
- One request asks for at most a week and stops after 50 seconds, before iOS gives up at 60.

## Consequences

- An unconfirmed plan is lost when the app closes. Store drafts on the server if two people need to review one, or if planning proves too slow to wait for.
- Every suggested dish gets a second check against the diet, in a separate call that sees only the dishes, by its own model (`DIET_CHECK_MODEL`). Gemini 3.6 flash does both. DeepSeek flash 1214 as the planner cost half as much, but left up to 2 of 14 meals empty and repeated up to 5 dishes; with reasoning on it timed out. Dishes known to break "no nuts" or a small child's diet are turned down in code, from `dietRules.ts`, which both prompts also use. A failed first check fails the plan. The first real runs put gado-gado and kung pao chicken in a "No nuts" plan. This lowers the risk and is not a guarantee.
- A meal left empty is planned and checked up to twice more, also when a reply along the way was unusable. A repeated dish gets one more try, and stays if nothing better comes, because it is only dull. Each meal is given one of the chosen cuisines in code: asked to prefer several, the model kept to one.
- The last diet choices are kept on the planner's phone, not shared with the family.
- Dish names are not translated for readers in another language yet.
- AI planning is off unless `FEATURE_MEAL_PLANS` on the API holds the person's user ID, or `everyone`. The server refuses the call and `/sync` tells the app what to show. Other AI features get their own name in `contracts/features.ts` and `lib/features.ts`.
- `OPENROUTER_API_KEY` must be set on the API. `OPENROUTER_MEALS_MODEL` overrides the model. OpenRouter chooses which company runs a model, without those that keep or train on the text and without Google AI Studio, whose terms rule out apps that people under 18 use. When a model fails, DeepSeek V4.1 Flash takes over (`withFallback`), except for the diet check, which then lets no dish through. Run `api/scripts/try-meal-suggestions.ts` after changing the model or a prompt.

## Left out

Credits, subscriptions, groups and OurMenu's sign-in, request history, leftovers, web recipe search, and moving OurMenu's saved meals.
