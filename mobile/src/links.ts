import { wikiTargetKey, type LinkTarget } from '@bluetape/core/wiki';

export type LinkPlace =
  | { pathname: '/notes/[id]' | '/recipes/[id]'; params: { id: string } }
  /** Nothing has that name yet, so it opens a new note with it. */
  | { pathname: '/notes/new'; params: { title: string } };

/** Where a link in family text leads. `targets` is undefined until they are loaded. */
export function linkPlace(
  target: string,
  label: string,
  targets: LinkTarget[] | undefined,
): LinkPlace {
  const [, kind, id] = /^(page|recipe):\s*(.+)$/i.exec(target) ?? [];
  const name = target.toLowerCase();
  const found = id
    ? targets
      ? targets.find((row) => wikiTargetKey(row) === `${kind!.toLowerCase()}:${id}`)
      : { id, type: kind!.toLowerCase() }
    : targets?.find((row) => row.title.toLowerCase() === name);
  if (!found) return { pathname: '/notes/new', params: { title: label } };
  return {
    pathname: found.type === 'recipe' ? '/recipes/[id]' : '/notes/[id]',
    params: { id: found.id },
  };
}
