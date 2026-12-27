import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';

const COPIED_MS = 2000;

/** Copies text, and says so for a moment. */
export function useCopy() {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  return {
    copied,
    copy: (text: string) => void Clipboard.setStringAsync(text).then(() => setCopied(true)),
  };
}
