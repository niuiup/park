import type { Point, SitePlan, SitePlanItem, SitePlanObjectKind } from '$lib/models/types';

export const MIN_SITE_DIMENSION_CM = 100;
export const MAX_SITE_DIMENSION_CM = 100_000;
export const MAX_SITE_PLAN_ITEMS = 500;

export const SITE_PLAN_CATALOG = {
  tree: { width: 400, depth: 400 },
  conifer: { width: 300, depth: 300 },
  shrub: { width: 120, depth: 100 },
  bench: { width: 180, depth: 60 },
  patio: { width: 250, depth: 250 },
} satisfies Record<SitePlanObjectKind, { width: number; depth: number }>;

export const DEFAULT_SITE_PLAN: SitePlan = { width: 2_000, depth: 1_500, items: [] };
const EPSILON = 1e-7;
const kinds = Object.keys(SITE_PLAN_CATALOG) as SitePlanObjectKind[];

export function sitePlanCorners(item: SitePlanItem): Point[] {
  const { width, depth } = SITE_PLAN_CATALOG[item.kind];
  const angle = item.rotation * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return [
    { x: -width / 2, y: -depth / 2 },
    { x: width / 2, y: -depth / 2 },
    { x: width / 2, y: depth / 2 },
    { x: -width / 2, y: depth / 2 },
  ].map(point => ({
    x: item.position.x + point.x * cos - point.y * sin,
    y: item.position.y + point.x * sin + point.y * cos,
  }));
}

function axes(item: SitePlanItem): Point[] {
  const angle = item.rotation * Math.PI / 180;
  return [{ x: Math.cos(angle), y: Math.sin(angle) }, { x: -Math.sin(angle), y: Math.cos(angle) }];
}

function projectionsOverlap(a: Point[], b: Point[], axis: Point): boolean {
  const project = (point: Point) => point.x * axis.x + point.y * axis.y;
  const aValues = a.map(project), bValues = b.map(project);
  return Math.min(...aValues) < Math.max(...bValues) - EPSILON
    && Math.min(...bValues) < Math.max(...aValues) - EPSILON;
}

/** Separating-axis test on both items' local axes; edge-touching is not an overlap. */
export function siteItemsOverlap(a: SitePlanItem, b: SitePlanItem): boolean {
  const aCorners = sitePlanCorners(a), bCorners = sitePlanCorners(b);
  return [...axes(a), ...axes(b)].every(axis => projectionsOverlap(aCorners, bCorners, axis));
}

export function siteItemInsidePlan(item: SitePlanItem, plan: Pick<SitePlan, 'width' | 'depth'>): boolean {
  if (!Number.isFinite(item.position.x) || !Number.isFinite(item.position.y) || !Number.isFinite(item.rotation)) return false;
  return sitePlanCorners(item).every(point =>
    point.x >= -plan.width / 2 - EPSILON && point.x <= plan.width / 2 + EPSILON
    && point.y >= -plan.depth / 2 - EPSILON && point.y <= plan.depth / 2 + EPSILON);
}

export function canPlaceSiteItem(plan: SitePlan, candidate: SitePlanItem, ignoreId?: string): boolean {
  if (!kinds.includes(candidate.kind) || !siteItemInsidePlan(candidate, plan)) return false;
  return plan.items.every(item => item.id === ignoreId || !siteItemsOverlap(candidate, item));
}

export function canResizeSitePlan(plan: SitePlan, width: number, depth: number): boolean {
  if (!validDimension(width) || !validDimension(depth)) return false;
  const resized = { width, depth };
  return plan.items.every(item => siteItemInsidePlan(item, resized));
}

function validDimension(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
    && value >= MIN_SITE_DIMENSION_CM && value <= MAX_SITE_DIMENSION_CM;
}

type ValidationFailure = (path: string, reason: string) => never;

/** Validate bounded, trusted geometry before any imported site plan reaches the editor. */
export function validateSitePlan(value: unknown, fail: ValidationFailure = (path, reason) => {
  throw new Error(`Invalid site plan: ${path} ${reason}.`);
}): asserts value is SitePlan {
  const record = (input: unknown, path: string): Record<string, unknown> => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) fail(path, 'must be an object');
    return input as Record<string, unknown>;
  };
  const plan = record(value, 'sitePlan');
  if (!validDimension(plan.width)) fail('sitePlan.width', 'must be between 100 and 100000 cm');
  if (!validDimension(plan.depth)) fail('sitePlan.depth', 'must be between 100 and 100000 cm');
  if (!Array.isArray(plan.items)) fail('sitePlan.items', 'must be an array');
  if (plan.items.length > MAX_SITE_PLAN_ITEMS) fail('sitePlan.items', `must contain at most ${MAX_SITE_PLAN_ITEMS} entries`);
  const ids = new Set<string>(), accepted: SitePlanItem[] = [];
  for (const [index, raw] of plan.items.entries()) {
    const path = `sitePlan.items[${index}]`, item = record(raw, path);
    if (typeof item.id !== 'string' || !item.id.trim()) fail(`${path}.id`, 'must be nonempty text');
    if (ids.has(item.id)) fail(`${path}.id`, 'duplicates another site item');
    ids.add(item.id);
    if (typeof item.kind !== 'string' || !kinds.includes(item.kind as SitePlanObjectKind)) fail(`${path}.kind`, 'has an unsupported value');
    const position = record(item.position, `${path}.position`);
    for (const axis of ['x', 'y'] as const) {
      if (typeof position[axis] !== 'number' || !Number.isFinite(position[axis])
        || Math.abs(position[axis]) > MAX_SITE_DIMENSION_CM) fail(`${path}.position.${axis}`, 'must be a finite coordinate in range');
    }
    if (typeof item.rotation !== 'number' || !Number.isFinite(item.rotation) || Math.abs(item.rotation) > 100_000) {
      fail(`${path}.rotation`, 'must be a finite angle in range');
    }
    const siteItem = item as unknown as SitePlanItem;
    if (!siteItemInsidePlan(siteItem, plan as Pick<SitePlan, 'width' | 'depth'>)) fail(path, 'is outside the plot boundary');
    if (accepted.some(existing => siteItemsOverlap(siteItem, existing))) fail(path, 'overlaps another site item');
    accepted.push(siteItem);
  }
}
