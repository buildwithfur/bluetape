import {
  closeLinks,
  COMMON_ITEM,
  linksIn,
  linkTo,
  openLinks,
  suggestLinks,
} from '@bluetape/core/wiki';
import { commonItems, commonTitle } from '@bluetape/core/items';
import { useMemo, useState } from 'react';
import type { TextInputProps } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useLinkTargets, type FamilyTarget } from './api';
import { linkedThing } from './links';

const NO_TARGETS: FamilyTarget[] = [];

/**
 * Text being written that can link notes, house rules, recipes and common items. `@` finds them,
 * and their plain titles stand in the text.
 */
export function useLinkedText(
  stored: string,
  maxLength: number,
  /** Shopping leaves the common items out: there, the name alone is enough. */
  { common = true }: { common?: boolean } = {},
) {
  const { i18n } = useTranslation();
  const family = useLinkTargets().data;
  const targets = useMemo(
    () => [
      ...(family ?? NO_TARGETS),
      ...(common ? commonItems : []).map((item) => ({
        id: item.id,
        title: commonTitle(item, i18n.language),
        type: COMMON_ITEM,
      })),
    ],
    [common, family, i18n.language],
  );
  const [first] = useState(() => openLinks(stored));
  const [text, setText] = useState(first.text);
  const [links, setLinks] = useState(first.links);
  const [cursor, setCursor] = useState(first.text.length);
  /** Set for one render, to put the cursor after what was put in. */
  const [moveTo, setMoveTo] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);

  const insideWord = /^[\p{L}\p{N}\p{M}]/u.test(text.slice(cursor));
  const offered = useMemo(
    () => (focused && !insideWord ? suggestLinks(text.slice(0, cursor), targets, links) : null),
    [cursor, focused, insideWord, links, targets, text],
  );

  const replace = (next: string, nextCursor: number) => {
    setText(next);
    setCursor(nextCursor);
    setMoveTo(nextCursor);
  };

  /** The text with one suggestion put in, and where the cursor goes. */
  const withLink = (target: FamilyTarget, start: number) => {
    const before = `${text.slice(0, start)}${linkTo(target).label}`;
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
    changed: text !== first.text || links !== first.links,
    input,
    replace,
    /** Empties the field, for the next thing to add. */
    clear: () => {
      replace('', 0);
      setLinks([]);
    },
    /** What to save. `tidy` cleans the text up first. */
    stored: (tidy = (written: string) => written.trim()) => closeLinks(tidy(text), links, targets),
    /** `@` was typed, so the matches take the place of the rest of the form. */
    asking: offered?.asked ?? false,
    matches: offered
      ? (offered.matches as FamilyTarget[]).filter(
          (target) => withLink(target, offered.start).text.length <= maxLength,
        )
      : NO_TARGETS,
    pick: (target: FamilyTarget) => {
      if (!offered) return;
      const next = withLink(target, offered.start);
      setLinks([...links, linkTo(target)]);
      replace(next.text, next.cursor);
    },
    /** The things linked in the text as it stands, by the words that link them. */
    linked: linksIn(text, links).flatMap(({ target, label }) => {
      const thing = linkedThing(target, family);
      return thing ? [{ target, label, thing }] : [];
    }),
    /** Leaves the words, without the link. */
    unlink: (target: string) => setLinks(links.filter((link) => link.target !== target)),
  };
}

export type LinkedText = ReturnType<typeof useLinkedText>;
