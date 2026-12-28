import { Share } from 'react-native';
import { noteLines, plainText } from './text';

/** A note as it goes into a message: plain words, with its list marks and web addresses. */
export const noteMessage = (source: string): string =>
  noteLines(source)
    .map(({ kind, mark, parts }, index) => {
      const words = parts
        .map(({ text, url }) => (url && url !== text ? `${text} (${url})` : text))
        .join('')
        .trim();
      const gap = kind === 'heading' && index > 0 ? '\n' : '';
      return `${gap}${mark ? `${mark} ` : ''}${words}`;
    })
    .join('\n');

/** Opens the phone's share sheet with a title and what comes under it. */
export function shareText(title: string, ...parts: Array<string | null>) {
  const message = [plainText(title), ...parts].filter(Boolean).join('\n\n');
  void Share.share({ message }).catch(() => undefined);
}
