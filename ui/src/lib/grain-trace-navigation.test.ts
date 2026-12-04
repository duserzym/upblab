import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('./identity.svelte',()=>({identity:{target:{server:'https://invented.invalid'},account:{id:'invented-account'},revision:1}}));
vi.mock('./oversight.svelte',()=>({oversight:{viewAs:null}}));
const {identity} = await import('./identity.svelte');
const {traceNavigation} = await import('./grain-trace-navigation.svelte');
beforeEach(()=>{traceNavigation.clear();identity.revision=1;});
it('returns to the originating TIMS fraction with its run context',()=>{
  const from = {method:'tims' as const,fractionId:'invented-fraction',sampleId:'invented-sample',runKey:'invented-run'};
  traceNavigation.go({method:'tims',fractionId:'other',sampleId:'invented-sample'},from);
  expect(traceNavigation.canBack).toBe(true);
  const first=traceNavigation.request!.sequence;
  traceNavigation.back();
  expect(traceNavigation.request!.location).toEqual(from);
  expect(traceNavigation.request!.sequence).toBeGreaterThan(first);
  expect(traceNavigation.canBack).toBe(false);
  traceNavigation.acknowledge(traceNavigation.request!.sequence);
  expect(traceNavigation.request).toBeNull();
});
it('drops navigation history when the account or server scope changes',()=>{
  const target={method:'tims' as const,fractionId:'f',sampleId:'s'};
  traceNavigation.go(target,target);identity.revision++;
  expect(traceNavigation.canBack).toBe(false);
  traceNavigation.back();expect(traceNavigation.entries).toEqual([]);
});
