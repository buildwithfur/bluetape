import { wikiTargetKey, type LinkTarget } from '@bluetape/core/wiki';
import type { LineIconName } from './components/LineIcon';

export interface LinkPlace {
  icon: LineIconName;
  href: { pathname: '/notes/[id]' | '/recipes/[id]'; params: { id: string } };
}

export const linkIcon = (kind: string): LineIconName =>
  kind === 'recipe' ? 'meals' : kind === 'rule' ? 'pin' : 'notes';

/**
 * Where a link in family text leads, or null when that is gone. `targets` is
 * undefined until they are loaded.
 */
export function linkPlace(target: string, targets: LinkTarget[] | undefined): LinkPlace | null {
  const [, prefix, id] = /^(page|recipe):\s*(.+)$/i.exec(target) ?? [];
  const kind = prefix?.toLowerCase();
  const name = target.toLowerCase();
  const found =
    kind && id
      ? targets
        ? targets.find((row) => wikiTargetKey(row) === `${kind}:${id}`)
        : { id, type: kind }
      : targets?.find((row) => row.title.toLowerCase() === name);
  if (!found) return null;
  return {
    icon: linkIcon(found.type),
    href: {
      pathname: found.type === 'recipe' ? '/recipes/[id]' : '/notes/[id]',
      params: { id: found.id },
    },
  };
}
