import {
  closeLinks,
  linkTo,
  openLinks,
  suggestLinks,
  type LinkTarget,
} from '@bluetape/core/wiki';
import { useMemo, useState } from 'react';
import type { TextInputProps } from 'react-native';
import { useLinkTargets } from './api';

const NO_TARGETS: LinkTarget[] = [];

/** Text being written that can link notes, house rules and recipes as `@Title`. */
export function useLinkedText(stored: string, maxLength: number) {
  const targets = useLinkTargets().data ?? NO_TARGETS;
  const [first] = useState(() => openLinks(stored));
  const [text, setText] = useState(first.text);
  const [links, setLinks] = useState(first.links);
  const [cursor, setCursor] = useState(first.text.length);
  /** Set for one render, to put the cursor after what was put in. */
  const [moveTo, setMoveTo] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);

  const insideWord = /^[\p{L}\p{N}\p{M}]/u.test(text.slice(cursor));
  const offered = useMemo(
    () =>
      focused && !insideWord ? suggestLinks(text.slice(0, cursor), targets, links) : null,
    [cursor, focused, insideWord, links, targets, text],
  );

  const replace = (next: string, nextCursor: number) => {
    setText(next);
    setCursor(nextCursor);
    setMoveTo(nextCursor);
  };

  /** The text with one suggestion put in, and where the cursor goes. */
  const withLink = (target: LinkTarget, start: number) => {
    const before = `${text.slice(0, start)}@${linkTo(target).label}`;
    const after = text.slice(cursor);
    const space = /^\s/.test(after) ? '' : ' ';
    return { text: before + space + after, cursor: before.length + 1 };
  };

  const input = {
    value: text,
    maxLength,
    selection: moveTo === null ? undefined : { start: moveTo, end: moveTo },
    onChangeText: (next: string) => {
      setText(next);
      // The new cursor is reported just after. Until then, count from the end of the text.
      setCursor(Math.max(0, next.length - (text.length - cursor)));
      setMoveTo(null);
    },
    onSelectionChange: ({ nativeEvent }) => {
      setCursor(nativeEvent.selection.end);
      setMoveTo(null);
    },
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
  } satisfies TextInputProps;

  return {
    text,
    cursor,
    changed: text !== first.text,
    input,
    replace,
    /** Empties the field, for the next thing to add. */
    clear: () => {
      replace('', 0);
      setLinks([]);
    },
    /** What to save. `tidy` cleans the text up first. */
    stored: (tidy = (written: string) => written.trim()) => closeLinks(tidy(text), links, targets),
    suggestions: offered
      ? offered.matches.filter((target) => withLink(target, offered.start).text.length <= maxLength)
      : NO_TARGETS,
    pick: (target: LinkTarget) => {
      if (!offered) return;
      const next = withLink(target, offered.start);
      setLinks([...links, linkTo(target)]);
      replace(next.text, next.cursor);
    },
  };
}

export type LinkedText = ReturnType<typeof useLinkedText>;
