<script lang="ts">
  import { onDestroy } from 'svelte';
  import { t } from '$lib/i18n';
  import { currentProject, updateSitePlan } from '$lib/stores/project';
  import type { Project, SitePlan, SitePlanItem, SitePlanObjectKind } from '$lib/models/types';
  import {
    DEFAULT_SITE_PLAN, MAX_SITE_DIMENSION_CM, MAX_SITE_PLAN_ITEMS, MIN_SITE_DIMENSION_CM,
    SITE_PLAN_CATALOG, canPlaceSiteItem, canResizeSitePlan, siteItemInsidePlan,
  } from '$lib/utils/sitePlanner';

  const objectKinds: { kind: SitePlanObjectKind; label: 'sitePlanner.tree' | 'sitePlanner.conifer' | 'sitePlanner.shrub' | 'sitePlanner.bench' | 'sitePlanner.patio' }[] = [
    { kind: 'tree', label: 'sitePlanner.tree' },
    { kind: 'conifer', label: 'sitePlanner.conifer' },
    { kind: 'shrub', label: 'sitePlanner.shrub' },
    { kind: 'bench', label: 'sitePlanner.bench' },
    { kind: 'patio', label: 'sitePlanner.patio' },
  ];

  let project = $state.raw<Project | null>(null);
  let widthDraft = $state(String(DEFAULT_SITE_PLAN.width));
  let depthDraft = $state(String(DEFAULT_SITE_PLAN.depth));
  let selectedKind = $state<SitePlanObjectKind>('tree');
  let selectedId = $state<string | null>(null);
  let errorKey = $state<'sitePlanner.invalidDimensions' | 'sitePlanner.outOfBounds' | 'sitePlanner.overlap' | 'sitePlanner.limit' | null>(null);
  let svg: SVGSVGElement | undefined = $state();
  onDestroy(currentProject.subscribe(value => {
    project = value;
    widthDraft = String(value?.sitePlan?.width ?? DEFAULT_SITE_PLAN.width);
    depthDraft = String(value?.sitePlan?.depth ?? DEFAULT_SITE_PLAN.depth);
  }));

  const plan = $derived(project?.sitePlan ?? DEFAULT_SITE_PLAN);
  const selectedItem = $derived(plan.items.find(item => item.id === selectedId));
  const viewBox = $derived(`${-plan.width / 2} ${-plan.depth / 2} ${plan.width} ${plan.depth}`);

  function setPlan(next: SitePlan) {
    updateSitePlan(next);
    errorKey = null;
  }

  function commitDimensions() {
    const width = Number(widthDraft), depth = Number(depthDraft);
    if (!Number.isFinite(width) || !Number.isFinite(depth)
      || width < MIN_SITE_DIMENSION_CM || width > MAX_SITE_DIMENSION_CM
      || depth < MIN_SITE_DIMENSION_CM || depth > MAX_SITE_DIMENSION_CM) {
      errorKey = 'sitePlanner.invalidDimensions';
      return;
    }
    if (!canResizeSitePlan(plan, width, depth)) {
      errorKey = 'sitePlanner.outOfBounds';
      return;
    }
    setPlan({ ...plan, width, depth });
  }

  function placeAt(x: number, y: number) {
    const existing = plan.items.find(item => item.id === selectedId);
    if (!existing && plan.items.length >= MAX_SITE_PLAN_ITEMS) {
      errorKey = 'sitePlanner.limit';
      return;
    }
    const candidate: SitePlanItem = existing
      ? { ...existing, position: { x, y } }
      : { id: crypto.randomUUID(), kind: selectedKind, position: { x, y }, rotation: 0 };
    if (!siteItemInsidePlan(candidate, plan)) {
      errorKey = 'sitePlanner.outOfBounds';
      return;
    }
    if (!canPlaceSiteItem(plan, candidate, existing?.id)) {
      errorKey = 'sitePlanner.overlap';
      return;
    }
    if (existing) {
      setPlan({ ...plan, items: plan.items.map(item => item.id === existing.id ? candidate : item) });
    } else {
      setPlan({ ...plan, items: [...plan.items, candidate] });
    }
  }

  function placeOrMove(event: MouseEvent) {
    if (!svg) return;
    const matrix = svg.getScreenCTM();
    if (!matrix) return;
    const cursor = svg.createSVGPoint();
    cursor.x = event.clientX;
    cursor.y = event.clientY;
    const point = cursor.matrixTransform(matrix.inverse());
    placeAt(point.x, point.y);
  }

  function placeAtCenterOnKey(event: KeyboardEvent) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      placeAt(0, 0);
    }
  }

  function moveSelected(axis: 'x' | 'y', raw: string) {
    const item = selectedItem, coordinate = Number(raw);
    if (!item || !Number.isFinite(coordinate)) return;
    const candidate: SitePlanItem = { ...item, position: { ...item.position, [axis]: coordinate } };
    if (!siteItemInsidePlan(candidate, plan)) {
      errorKey = 'sitePlanner.outOfBounds';
      return;
    }
    if (!canPlaceSiteItem(plan, candidate, item.id)) {
      errorKey = 'sitePlanner.overlap';
      return;
    }
    setPlan({ ...plan, items: plan.items.map(entry => entry.id === item.id ? candidate : entry) });
  }

  function rotateSelected() {
    if (!selectedItem) return;
    const candidate = { ...selectedItem, rotation: (selectedItem.rotation + 15) % 360 };
    if (!siteItemInsidePlan(candidate, plan)) {
      errorKey = 'sitePlanner.outOfBounds';
      return;
    }
    if (!canPlaceSiteItem(plan, candidate, selectedItem.id)) {
      errorKey = 'sitePlanner.overlap';
      return;
    }
    setPlan({ ...plan, items: plan.items.map(item => item.id === candidate.id ? candidate : item) });
  }

  function removeSelected() {
    if (!selectedId) return;
    setPlan({ ...plan, items: plan.items.filter(item => item.id !== selectedId) });
    selectedId = null;
  }

  function selectKind(kind: SitePlanObjectKind) {
    selectedKind = kind;
    selectedId = null;
    errorKey = null;
  }

  function selectItem(item: SitePlanItem) {
    selectedId = item.id;
    errorKey = null;
  }

  function labelFor(kind: SitePlanObjectKind) {
    return objectKinds.find(entry => entry.kind === kind)?.label ?? 'sitePlanner.tree';
  }
</script>

<section class="space-y-3" aria-labelledby="site-planner-title">
  <div>
    <h3 id="site-planner-title" class="text-sm font-semibold text-slate-800">{$t('sitePlanner.title')}</h3>
    <p class="mt-1 text-xs leading-relaxed text-gray-500">{$t('sitePlanner.description')}</p>
  </div>

  <div class="grid grid-cols-2 gap-2">
    <label class="text-xs text-gray-600">
      {$t('sitePlanner.width')}
      <input data-testid="site-width" type="number" min={MIN_SITE_DIMENSION_CM} max={MAX_SITE_DIMENSION_CM} step="10"
        class="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-sm text-slate-800"
        bind:value={widthDraft} onblur={commitDimensions} />
    </label>
    <label class="text-xs text-gray-600">
      {$t('sitePlanner.depth')}
      <input data-testid="site-depth" type="number" min={MIN_SITE_DIMENSION_CM} max={MAX_SITE_DIMENSION_CM} step="10"
        class="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-sm text-slate-800"
        bind:value={depthDraft} onblur={commitDimensions} />
    </label>
  </div>

  <div class="grid grid-cols-2 gap-1.5">
    {#each objectKinds as object}
      <button type="button" class="rounded border px-2 py-1.5 text-left text-xs transition-colors {selectedKind === object.kind && !selectedId ? 'border-emerald-500 bg-emerald-50 text-emerald-900' : 'border-gray-200 text-gray-700 hover:bg-gray-50'}"
        aria-pressed={selectedKind === object.kind && !selectedId} onclick={() => selectKind(object.kind)}>
        {$t(object.label)}
        <span class="block text-[10px] text-gray-400">{SITE_PLAN_CATALOG[object.kind].width}×{SITE_PLAN_CATALOG[object.kind].depth} cm</span>
      </button>
    {/each}
  </div>

  <p class="text-xs text-gray-500">{$t('sitePlanner.placeHint')}</p>
  <svg bind:this={svg} data-testid="site-plan-map" class="block w-full rounded border border-gray-300 bg-emerald-50"
    viewBox={viewBox} preserveAspectRatio="xMidYMid meet" role="group" aria-label={$t('sitePlanner.map')}>
    <defs>
      <pattern id="site-plan-grid" width="100" height="100" patternUnits="userSpaceOnUse">
        <path d="M 100 0 L 0 0 0 100" fill="none" stroke="#d1d5db" stroke-width="2" />
      </pattern>
    </defs>
    <rect x={-plan.width / 2} y={-plan.depth / 2} width={plan.width} height={plan.depth} fill="url(#site-plan-grid)" stroke="#15803d" stroke-width={Math.max(3, Math.min(plan.width, plan.depth) / 300)}
      role="button" tabindex="0" aria-label={$t('sitePlanner.placeHint')}
      onclick={placeOrMove} onkeydown={placeAtCenterOnKey} />
    {#each plan.items as item (item.id)}
      {@const size = SITE_PLAN_CATALOG[item.kind]}
      {@const isSelected = selectedId === item.id}
      <g transform={`translate(${item.position.x} ${item.position.y}) rotate(${item.rotation})`}
        role="button" tabindex="0" aria-label={$t(labelFor(item.kind))}
        onkeydown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectItem(item); } }}
        onclick={(event) => { event.stopPropagation(); selectItem(item); }}>
        {#if item.kind === 'tree'}
          <circle r={size.width / 2} fill="#86efac" stroke={isSelected ? '#2563eb' : '#166534'} stroke-width={isSelected ? 12 : 7} />
          <circle r={size.width / 7} fill="#854d0e" />
        {:else if item.kind === 'conifer'}
          <circle r={size.width / 2} fill="#6ee7b7" stroke={isSelected ? '#2563eb' : '#047857'} stroke-width={isSelected ? 12 : 7} />
          <path d={`M 0 ${-size.depth / 3} L ${size.width / 4} ${size.depth / 4} H ${-size.width / 4} Z`} fill="#047857" />
        {:else if item.kind === 'shrub'}
          <ellipse rx={size.width / 2} ry={size.depth / 2} fill="#bbf7d0" stroke={isSelected ? '#2563eb' : '#15803d'} stroke-width={isSelected ? 12 : 7} />
        {:else if item.kind === 'bench'}
          <rect x={-size.width / 2} y={-size.depth / 2} width={size.width} height={size.depth} rx="8" fill="#d6b38a" stroke={isSelected ? '#2563eb' : '#854d0e'} stroke-width={isSelected ? 12 : 7} />
          <path d={`M ${-size.width / 3} ${-size.depth / 2} V ${size.depth / 2} M ${size.width / 3} ${-size.depth / 2} V ${size.depth / 2}`} stroke="#854d0e" stroke-width="5" />
        {:else}
          <rect x={-size.width / 2} y={-size.depth / 2} width={size.width} height={size.depth} fill="#dbeafe" stroke={isSelected ? '#2563eb' : '#2563eb'} stroke-width={isSelected ? 12 : 7} />
          <path d={`M ${-size.width / 2} ${-size.depth / 2} L ${size.width / 2} ${size.depth / 2} M ${size.width / 2} ${-size.depth / 2} L ${-size.width / 2} ${size.depth / 2}`} stroke="#60a5fa" stroke-width="5" />
        {/if}
      </g>
    {/each}
  </svg>

  {#if selectedItem}
    <div class="space-y-2 rounded bg-gray-50 p-2">
      <p class="text-xs font-medium text-slate-700">{$t(labelFor(selectedItem.kind))}</p>
      <div class="grid grid-cols-2 gap-2">
        <label class="text-[11px] text-gray-600">X (cm)
          <input type="number" step="10" value={selectedItem.position.x}
            class="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-sm"
            onchange={(event) => moveSelected('x', event.currentTarget.value)} onblur={(event) => moveSelected('x', event.currentTarget.value)} />
        </label>
        <label class="text-[11px] text-gray-600">Y (cm)
          <input type="number" step="10" value={selectedItem.position.y}
            class="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-sm"
            onchange={(event) => moveSelected('y', event.currentTarget.value)} onblur={(event) => moveSelected('y', event.currentTarget.value)} />
        </label>
      </div>
      <div class="flex gap-2">
        <button type="button" class="flex-1 rounded bg-white px-2 py-1 text-xs text-gray-700 ring-1 ring-gray-200 hover:bg-gray-100" onclick={rotateSelected}>{$t('sitePlanner.rotate')}</button>
        <button type="button" class="flex-1 rounded bg-white px-2 py-1 text-xs text-red-700 ring-1 ring-red-200 hover:bg-red-50" onclick={removeSelected}>{$t('sitePlanner.remove')}</button>
      </div>
    </div>
  {/if}

  {#if errorKey}
    <p role="alert" class="rounded bg-red-50 px-2 py-1.5 text-xs text-red-700">{$t(errorKey)}</p>
  {/if}
</section>
