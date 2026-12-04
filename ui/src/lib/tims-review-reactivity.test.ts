import ts from 'typescript';
import { compileModule } from 'svelte/compiler';
import { expect, it } from 'vitest';
import { linkedGrainSources } from './grain-colour';
import { normalise, type ReviewSpot } from './review-data';
import type { GrainLinks } from './grain-links-api';
import { timsFraction } from '../../tests/fixtures/review';
import component from '../components/review/TimsReview.svelte?raw';

// Execute the component's actual identity graph and record-loading effect with
// Svelte's client scheduler, without a DOM or a duplicate model of the effect.
const script = ts.createSourceFile('TimsReview.ts', component.match(/<script[^>]*>([\s\S]*?)<\/script>/)![1], ts.ScriptTarget.Latest, true);
const names = new Set(['registeredSpots', 'looseGrains', 'fractions', 'fraction', 'traceSources', 'traceSource', 'recordsScope']);
const printer = ts.createPrinter();
const graph: string[] = [];
let recordEffect = '';
for (const statement of script.statements) {
  if (ts.isVariableStatement(statement)) {
    for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && names.has(declaration.name.text)) {
        graph.push(`const ${printer.printNode(ts.EmitHint.Unspecified, declaration, script)};`);
      }
    }
  } else if (ts.isExpressionStatement(statement) && statement.getText(script).includes('return ()=>records.invalidate()')) {
    recordEffect = statement.getText(script).replace('$effect(()=>{', '$effect(()=>{if(++counts.effects>20)throw new Error("record effect did not settle");');
  }
}
if (!recordEffect) throw new Error('TIMS record effect not found');
const harness = `
export function createHarness(initial, counts) {
  let active=$state(true), source=$state('synthetic-account'), selected=$state(initial.id), tab=$state('Capsule'), traceSourceId=$state('');
  let linkedSpots=$state([]), runLinks=$state(null), knownFractions=$state({}), sampleFractions=$state([]), batch=$state({fractions:[initial]});
  let history=$state([]), dateHistory=$state([]), historyCursor=$state(null), datesCursor=$state(null), linkedCursor=$state(null), historyError=$state(''), linkedError=$state('');
  const untrack=runtime.untrack;
  const records={invalidate(){counts.invalidations++;}};
  function loadHistory(){counts.historyReads++;}
  function loadSpots(){counts.spotReads++;}
  ${graph.join('\n')}
  ${recordEffect}
  return {
    get fraction(){return fraction;}, get spots(){return linkedSpots;},
    setTab(value){tab=value;}, setSource(value){traceSourceId=value;},
    publishSpots(value){linkedSpots=value;}, publishLinks(value){runLinks=value;},
    publishBatch(value){batch={fractions:[value]};}, setActive(value){active=value;},
    setOwner(value){source=value;}, select(value){selected=value;}
  };
}`;
const js = ts.transpileModule(harness, { compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext } }).outputText;
const compiled = compileModule(js, { filename: 'tims-record-harness.svelte.js', generate: 'client' }).js.code
  .replace(/import \* as \$ from ['"]svelte\/internal\/client['"];?/, '')
  .replace('export function createHarness', 'function createHarness');
const runtimePath = 'svelte/internal/client';
const client = await import(/* @vite-ignore */ runtimePath);
interface Counts { effects: number; invalidations: number; historyReads: number; spotReads: number }
interface Harness {
  readonly fraction: typeof timsFraction;
  readonly spots: ReviewSpot[];
  setTab(value: string): void;
  setSource(value: string): void;
  publishSpots(value: ReviewSpot[]): void;
  publishLinks(value: GrainLinks): void;
  publishBatch(value: typeof timsFraction): void;
  setActive(value: boolean): void;
  setOwner(value: string): void;
  select(value: string): void;
}
const createHarness = new Function('$', 'runtime', 'linkedGrainSources', `${compiled};return createHarness;`)(client, client, linkedGrainSources) as (initial: typeof timsFraction, counts: Counts) => Harness;
function check(initial: typeof timsFraction, run: (view: Harness, counts: Counts) => void) {
  const counts: Counts = { effects: 0, invalidations: 0, historyReads: 0, spotReads: 0 };
  let view!: Harness;
  const destroy = client.effect_root(() => { view = createHarness(initial, counts); });
  try { client.flush(); run(view, counts); } finally { destroy(); }
}
const flush = (action: () => void) => client.flush(action);

it('settles with a selected fraction and keeps spot publication out of the load dependencies', () => {
  check(timsFraction, (view, counts) => {
    expect(counts.effects).toBe(1);
    expect(counts.spotReads).toBe(0);
    flush(() => view.setTab('Grain & spots'));
    expect(counts.spotReads).toBe(1);
    const spot = normalise({ acquisition_id: 'invented-spot', spot_id: timsFraction.sources[0].spot_id, grain_id: timsFraction.sources[0].grain_id, mount_id: timsFraction.sources[0].mount_id });
    flush(() => view.publishSpots([spot]));
    expect(view.spots).toHaveLength(1);
    expect(counts.effects).toBe(2);
    expect(counts.spotReads).toBe(1);
    // Replacing a batch/fraction object with the same request identity must not reload.
    flush(() => view.publishBatch({ ...timsFraction, sources: timsFraction.sources.map(source => ({ ...source })) }));
    expect(view.spots).toHaveLength(1);
    expect(counts.effects).toBe(2);
    flush(() => view.setTab('History'));
    expect(counts.historyReads).toBe(1);
    expect(counts.spotReads).toBe(1);
  });
});

it('loads a later-mounted loose source once and retains its shared trace and colour identity', () => {
  const initial = { ...timsFraction, sources: [{ ...timsFraction.sources[0], grain_id: null, mount_id: null, spot_id: null, loose_grain_id: 'invented-loose' }] };
  check(initial, (view, counts) => {
    flush(() => view.setTab('Grain & spots'));
    const before = counts.spotReads;
    const links: GrainLinks = { fractions: [], loose: [{ id: 'invented-loose', grain: { id: 'invented-grain', label: 'G1', mount_id: 'invented-mount' } }], fractionNext: null, looseNext: 'page2', notes: [] };
    flush(() => view.publishLinks(links));
    expect(counts.spotReads).toBe(before + 1);
    expect(view.fraction.sources[0]).toMatchObject({ grain_id: 'invented-grain', mount_id: 'invented-mount' });
    flush(() => view.publishSpots([normalise({ acquisition_id: 'invented-la', grain_id: 'invented-grain', mount_id: 'invented-mount' })]));
    expect(view.spots).toHaveLength(1);
    // Loading unrelated link pages changes map objects, not this trace request.
    flush(() => view.publishLinks({ ...links, loose: [...links.loose, { id: 'unrelated-loose', grain: null }], looseNext: null }));
    expect(counts.spotReads).toBe(before + 1);
    expect(view.spots).toHaveLength(1);
    flush(() => view.setActive(false));
    flush(() => view.setActive(true));
    expect(counts.spotReads).toBe(before + 2);
    flush(() => view.setOwner('other-synthetic-account'));
    expect(counts.spotReads).toBe(before + 3);
  });
});

it('reloads when the selected loose grain resolves on the same mount or the source changes', () => {
  const initial = { ...timsFraction, sources: [
    { ...timsFraction.sources[0], grain_id: null, spot_id: null, loose_grain_id: 'invented-loose' },
    { ...timsFraction.sources[0], id: 'invented-second-source' },
  ] };
  check(initial, (view, counts) => {
    flush(() => view.setTab('Grain & spots'));
    const before = counts.spotReads;
    flush(() => view.publishLinks({ fractions: [], loose: [{ id: 'invented-loose', grain: { id: 'invented-grain', label: 'G1', mount_id: initial.sources[0].mount_id! } }], fractionNext: null, looseNext: null, notes: [] }));
    expect(counts.spotReads).toBe(before + 1);
    flush(() => view.setSource('invented-second-source'));
    expect(counts.spotReads).toBe(before + 2);
    flush(() => view.select('unloaded-fraction'));
    expect(counts.spotReads).toBe(before + 3);
    expect(view.fraction).toBeUndefined();
  });
});

it('publishes 5000 linked spots without extra reads or clearing the delivered page', () => {
  check(timsFraction, (view, counts) => {
    flush(() => view.setTab('Grain & spots'));
    const before = counts.spotReads;
    const rows = Array.from({ length: 5000 }, (_, i) => normalise({ acquisition_id: `invented-${i}`, spot_id: `invented-spot-${i}`, grain_id: `invented-grain-${i}`, mount_id: timsFraction.sources[0].mount_id }));
    const start = performance.now();
    flush(() => view.publishSpots(rows));
    expect(view.spots).toHaveLength(5000);
    expect(counts.spotReads).toBe(before);
    expect(counts.effects).toBe(2);
    console.info(`TIMS reactive record loads: before fix >20 effect runs before first page; after fix 1 initial trace read, 0 added reads for 5000 delivered spots / ${(performance.now() - start).toFixed(2)} ms (client scheduler, mocked reads).`);
  });
});
