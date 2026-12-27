import { getRandomValues } from 'expo-crypto';

/** 256 plain words, so one random byte picks one evenly. */
export const WORDS = (
  'amber angle apple april arrow aspen bacon badge baker bamboo banjo barley basil basket beach beacon ' +
  'berry birch bison blanket bloom board boat bonnet border bottle branch bread breeze brick bridge brook ' +
  'brush bubble bucket butter button cabin cactus camel candle canoe canvas carpet carrot castle cedar cello ' +
  'chalk cherry chess circle citrus clay cliff cloud clover coast cobalt cocoa comet compass copper coral ' +
  'cotton cradle crane crayon cricket crown crystal daisy dance desert dolphin donut dragon drift drum eagle ' +
  'earth echo elbow ember emerald falcon feather fern fiddle field finch flame flower flute forest fossil ' +
  'fountain foxglove galaxy garden garlic gazelle ginger giraffe glacier globe grape gravel guitar hammer harbor harvest ' +
  'hazel helmet heron hill honey horizon igloo indigo iris island ivory jacket jasmine jelly jigsaw jungle ' +
  'kayak kettle kitten kiwi koala ladder lagoon lake lamp lantern lavender leaf lemon lily linen lion ' +
  'lobster locket lotus magnet mango maple marble market meadow melon mirror mitten monkey moon mosaic mountain ' +
  'muffin museum mustard napkin needle nest noodle nutmeg oasis ocean olive onion opal orange orbit orchid ' +
  'otter oyster paddle paint panda papaya paper parrot pasta peach peanut pebble pelican pencil pepper piano ' +
  'picnic pigeon pillow pine planet plum pocket pond poppy potato prairie puzzle quartz quilt rabbit radio ' +
  'raft rain raven ribbon river robin rocket rose ruby saddle sail salmon sand scarf shell silver ' +
  'spoon spring square star storm sugar summer sunset swan table tiger timber tomato tulip tunnel turtle ' +
  'umbrella valley vanilla velvet village violin wagon walnut water whale willow window winter wolf yellow zebra'
).split(' ');

const byte = () => getRandomValues(new Uint8Array(1))[0]!;

/** A new password that is easy to read out and to type, such as mango-river-lamp-42. */
export function newPassword(): string {
  const words = [byte(), byte(), byte()].map((at) => WORDS[at % WORDS.length]!);
  return [...words, 10 + (byte() % 90)].join('-');
}
