interface Word {
  text: string;
  /** Belongs to the word before it, without a space. */
  join?: boolean;
}

/** What TinyASR says, as described in its `tinyasr.h`. */
type SpeechEvent =
  | { type: 'commit'; words: Word[] }
  | { type: 'partial'; open: Word[]; tail: Word[] }
  | { type: 'eou' };

export interface HeardWords {
  text: string;
  /** The words won't change any more. */
  final: boolean;
}

const sentence = (words: Word[]): string =>
  words
    .map(({ text, join }) => (join ? text : ` ${text}`))
    .join('')
    .trim();

/** Turns the events of the speech model into the sentence so far and whole sentences. */
export function heardWords(events: string): HeardWords[] {
  return (JSON.parse(events) as SpeechEvent[])
    .flatMap((event) => {
      if (event.type === 'commit') return [{ text: sentence(event.words), final: true }];
      if (event.type === 'partial') return [{ text: sentence([...event.open, ...event.tail]), final: false }];
      return [];
    })
    .filter(({ text }) => text !== '');
}
