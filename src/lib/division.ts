export type Department = 'women' | 'kids';

export function isKidsItem(item: any): boolean {
  if (!item) return false;
  const g = String(item.gender || item.target || '').trim().toLowerCase();
  if (g === 'kids' || g === 'girls' || g === 'boys' || g === 'children') return true;
  if (g === 'women' || g === 'ladies' || g === 'womens') return false;

  const c = String(item.category || '').toLowerCase();
  const n = String(item.name || item.title || '').toLowerCase();
  const s = String(item.slug || '').toLowerCase();

  return (
    c.includes('kid') ||
    c.includes('girl') ||
    c.includes('boy') ||
    c.includes('frock') ||
    c.includes('pattu') ||
    n.includes('kids') ||
    n.includes('frock') ||
    n.includes('pattu pavadai') ||
    s.includes('kids') ||
    s.includes('frock')
  );
}

export function resolveItemDepartment(item: any): Department {
  return isKidsItem(item) ? 'kids' : 'women';
}

/**
 * Determines department from bag items:
 * - All Women -> 'women'
 * - All Kids -> 'kids'
 * - Mixed -> department of the most recently added item (last item in array)
 */
export function resolveBagDepartment(items: any[]): Department {
  if (!Array.isArray(items) || items.length === 0) return 'women';
  const hasKids = items.some((it) => isKidsItem(it));
  const hasWomen = items.some((it) => !isKidsItem(it));
  if (hasKids && !hasWomen) return 'kids';
  if (hasWomen && !hasKids) return 'women';
  // Mixed: use most recently added item
  return resolveItemDepartment(items[items.length - 1]);
}
