import { beforeEach, describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import type { SitePlan, SitePlanItem, SitePlanObjectKind } from '$lib/models/types';
import { createDefaultProject, loadProject, currentProject, redo, undo, updateSitePlan } from '$lib/stores/project';
import { viewOnly } from '$lib/stores/viewOnly';
import { readProject } from '$lib/utils/projectValidation';
import {
  DEFAULT_SITE_PLAN, canPlaceSiteItem, canResizeSitePlan,
  siteItemInsidePlan, siteItemsOverlap, validateSitePlan,
} from '$lib/utils/sitePlanner';

const item = (id: string, kind: SitePlanObjectKind, x: number, y: number, rotation = 0): SitePlanItem =>
  ({ id, kind, position: { x, y }, rotation });
const plan = (items: SitePlanItem[] = [], width = 1_000, depth = 1_000): SitePlan =>
  ({ width, depth, items });

describe('site plan geometry', () => {
  it('keeps the full rotated footprint within the plot boundary', () => {
    const bench = item('bench', 'bench', 420, 0, 45);
    expect(siteItemInsidePlan(bench, plan())).toBe(false);
    expect(siteItemInsidePlan({ ...bench, position: { x: 400, y: 0 }, rotation: 0 }, plan())).toBe(true);
    expect(siteItemInsidePlan(item('tree', 'tree', 0, 0), plan())).toBe(true);
  });

  it('uses oriented rectangles for collision checks rather than their larger axis-aligned bounds', () => {
    const a = item('a', 'bench', 0, 0, 45);
    const separated = item('b', 'bench', 150, 150, 45);
    const overlapping = item('c', 'bench', 40, 40, 45);
    expect(siteItemsOverlap(a, separated)).toBe(false);
    expect(siteItemsOverlap(a, overlapping)).toBe(true);
  });

  it('allows exact edge contact and rejects placements that cross the boundary or overlap', () => {
    const first = item('first', 'shrub', -60, 0);
    const touching = item('touching', 'shrub', 60, 0);
    expect(canPlaceSiteItem(plan([first]), touching)).toBe(true);
    expect(canPlaceSiteItem(plan([first]), item('overlap', 'shrub', 59, 0))).toBe(false);
    expect(canPlaceSiteItem(plan(), item('edge', 'bench', 420, 0, 45))).toBe(false);
  });

  it('refuses plot resizing that would cut off existing rotated footprints', () => {
    const existing = plan([item('bench', 'bench', 390, 0, 45)]);
    expect(canResizeSitePlan(existing, 1_000, 1_000)).toBe(true);
    expect(canResizeSitePlan(existing, 800, 1_000)).toBe(false);
    expect(canResizeSitePlan(existing, 99, 1_000)).toBe(false);
  });
});

describe('site plan file validation and history', () => {
  beforeEach(() => viewOnly.set(false));

  it('round trips the optional plan without changing legacy projects', () => {
    const legacy = createDefaultProject();
    expect(readProject(JSON.parse(JSON.stringify(legacy))).sitePlan).toBeUndefined();
    const withSite = { ...legacy, sitePlan: plan([item('oak', 'tree', 0, 0)]) };
    const loaded = readProject(JSON.parse(JSON.stringify(withSite)));
    expect(loaded.sitePlan).toEqual(withSite.sitePlan);
    expect(JSON.parse(JSON.stringify(loaded))).toEqual(JSON.parse(JSON.stringify(withSite)));
  });

  it.each([
    ['unsupported kind', [item('x', 'house' as SitePlanObjectKind, 0, 0)], 'kind'],
    ['outside item', [item('x', 'tree', 400, 0)], 'outside the plot'],
    ['overlap', [item('x', 'shrub', 0, 0), item('y', 'shrub', 1, 0)], 'overlaps'],
    ['non-finite coordinate', [{ ...item('x', 'tree', 0, 0), position: { x: Infinity, y: 0 } }], 'position.x'],
    ['duplicate id', [item('x', 'shrub', -200, 0), item('x', 'shrub', 200, 0)], 'duplicates'],
  ])('rejects imported %s', (_, items, expected) => {
    expect(() => validateSitePlan(plan(items))).toThrow(expected);
  });

  it('rejects invalid site plans while opening a project', () => {
    const project = { ...createDefaultProject(), sitePlan: { ...DEFAULT_SITE_PLAN, width: 0 } };
    expect(() => readProject(project)).toThrow('sitePlan.width');
  });

  it('records site edits in the existing project Undo/Redo history', () => {
    const initial = createDefaultProject();
    loadProject(initial);
    const next = plan([item('oak', 'tree', 0, 0)]);
    updateSitePlan(next);
    expect(readProject(JSON.parse(JSON.stringify(get(currentProject)!))).sitePlan).toEqual(next);
    undo();
    expect(get(currentProject)?.sitePlan).toBeUndefined();
    redo();
    expect(get(currentProject)?.sitePlan).toEqual(next);
  });
});
