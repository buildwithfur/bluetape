/**
 * Makes the shared pictures of common items with a paid image model, about
 * US$0.034 each. Pictures already in the folder are skipped, so it can be run
 * again. Look at every picture before it ships.
 *
 *   OPENROUTER_API_KEY=... npx tsx scripts/make-item-pictures.ts <folder> <most US$> [item id...]
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { commonItems, type CommonItem } from '@bluetape/core/items';

const MODEL = 'google/gemini-3.1-flash-lite-image';
const AT_ONCE = 5;
const TINTS = ['#DDEBFF', '#FFE1D8', '#FFF0C4', '#E3F1DC', '#F6E3EC', '#E9EDF4'];

const [folder, most, ...ids] = process.argv.slice(2);
const budget = Number(most);
const key = process.env.OPENROUTER_API_KEY;
if (!folder || !(budget > 0) || !key) {
  throw new Error('Needs a folder, the most to spend in US$, and OPENROUTER_API_KEY');
}

const unknown = ids.filter((id) => !commonItems.some((item) => item.id === id));
if (unknown.length > 0) throw new Error(`Not in the catalogue: ${unknown.join(', ')}`);

const groups = [...new Set(commonItems.map(({ group }) => group))];
const prompt = ({ group, names }: CommonItem) =>
  `A clear product photo of ${names.en}, the way it is commonly sold in a Southeast Asian supermarket or wet market. ` +
  'One item or one small portion, centred, filling about 75% of the square, soft daylight, slight shadow. ' +
  `Plain flat pale background, colour ${TINTS[groups.indexOf(group) % TINTS.length]}. ` +
  'If it comes in a packet, bottle or can, show it with a blank label in plain colours, and show the contents beside it. ' +
  'No words, letters, numbers, logos, brands, hands or people.';

mkdirSync(folder, { recursive: true });
const file = (item: CommonItem) => join(folder, `${item.id}.png`);
const queue = commonItems.filter(
  (item) => (ids.length === 0 || ids.includes(item.id)) && !existsSync(file(item)),
);

let spent = 0;
let made = 0;

async function make(item: CommonItem) {
  const response = await fetch('https://openrouter.ai/api/v1/images', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      prompt: prompt(item),
      resolution: '1K',
      aspect_ratio: '1:1',
    }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(`${response.status} ${(await response.text()).slice(0, 200)}`);
  const reply = (await response.json()) as {
    data?: Array<{ b64_json?: string }>;
    usage?: { cost?: number };
  };
  // Without a price in the reply, count more than the usual one, so the limit still holds.
  spent += reply.usage?.cost ?? 0.05;
  const picture = reply.data?.[0]?.b64_json;
  if (!picture) throw new Error('No picture in the reply');
  writeFileSync(file(item), Buffer.from(picture, 'base64'));
  made += 1;
}

async function work() {
  // Calls under way can still cost something, so stop that much early.
  while (queue.length > 0 && spent + AT_ONCE * 0.05 < budget) {
    const item = queue.shift()!;
    try {
      await make(item);
    } catch (error) {
      console.log(`${item.id}: ${error instanceof Error ? error.message : 'failed'}`);
    }
  }
}

await Promise.all(Array.from({ length: AT_ONCE }, work));
console.log(`${made} made, ${queue.length} left, US$${spent.toFixed(3)} spent`);
