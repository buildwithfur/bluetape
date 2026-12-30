import { onPhoneSpeech } from '../modules/on-phone-speech';
import { heardWords } from './heardWords';

/** How long the last words may take. */
const FINISH_MS = 3_000;

export interface PhoneListener {
  /** 16-bit mono sound at 16 kHz. */
  push: (sound: ArrayBuffer) => void;
  /** Resolves when the last words are in. */
  finish: () => Promise<void>;
}

/** Turns the speaker's sound into words without it leaving the phone. */
export function listenOnPhone(
  onWords: (text: string, final: boolean) => void,
  onFailed: () => void,
): PhoneListener {
  const speech = onPhoneSpeech();
  const tell = (events: string) => {
    for (const { text, final } of heardWords(events)) onWords(text, final);
  };
  const heard = speech.addListener('heard', ({ events }) => tell(events));
  speech.start().catch(onFailed);
  return {
    push: (sound) => speech.push(sound),
    async finish() {
      const tooLong = new Promise<string>((resolve) => setTimeout(() => resolve('[]'), FINISH_MS));
      tell(await Promise.race([speech.finish(), tooLong]).catch(() => '[]'));
      heard.remove();
    },
  };
}
