import {afterEach,expect,it,vi} from 'vitest';
import {fitChrome,fitHeader} from './fit-chrome';
afterEach(()=>vi.unstubAllGlobals());
function setup(){
 const frames=new Map<number,FrameRequestCallback>();let id=0;
 const resize:ResizeObserverCallback[]=[],mutations:MutationCallback[]=[];
 vi.stubGlobal('requestAnimationFrame',(fn:FrameRequestCallback)=>{frames.set(++id,fn);return id;});
 vi.stubGlobal('cancelAnimationFrame',(key:number)=>frames.delete(key));
 vi.stubGlobal('ResizeObserver',class{constructor(fn:ResizeObserverCallback){resize.push(fn);}observe(){}disconnect(){}});
 vi.stubGlobal('MutationObserver',class{constructor(fn:MutationCallback){mutations.push(fn);}observe(){}disconnect(){}});
 vi.stubGlobal('document',{fonts:{ready:new Promise(()=>{})}});
 let popover:string|null=null;
 const scope={getAttribute:()=>popover,hasAttribute:()=>popover!==null,matches:()=>false,removeAttribute:vi.fn(()=>{popover=null;}),setAttribute:vi.fn((_name:string,value:string)=>{popover=value;})},hidePopover=vi.fn();
 const writes:string[]=[],measured:string[]=[],probes:ReturnType<typeof clone>[]=[];
 const dataset=new Proxy({fit:'0',wrapped:'false'},{set(target,key:'fit'|'wrapped',value:string){if(key==='fit')writes.push(value);target[key]=value;return true;}});
 const node={addEventListener:vi.fn(),removeEventListener:vi.fn(),clientWidth:1280,dataset,get scrollWidth(){return [1450,1250,1180,900,500,200][Number(this.dataset.fit)];},getBoundingClientRect(){return {left:0,right:this.clientWidth,width:this.clientWidth};},querySelector:(selector:string)=>selector==='.shell-scope'?scope:right,cloneNode:()=>{const probe=clone();probes.push(probe);return probe;},parentElement:{appendChild:vi.fn()}};
 const right={getBoundingClientRect:()=>({right:(probes.at(-1)?.clientWidth??node.clientWidth)-8})};
 function clone(){
  const probe={
   dataset:{...node.dataset},inert:false,style:{cssText:'',width:''},
   setAttribute:vi.fn(),removeAttribute:vi.fn(),remove:vi.fn(),querySelectorAll:()=>[],
   querySelector:(selector:string)=>selector==='.shell-scope'?{removeAttribute:vi.fn()}:right,
   get clientWidth(){return probe.style.width?Number.parseFloat(probe.style.width):node.clientWidth;},
   get scrollWidth(){
    measured.push(probe.dataset.fit);
    return [1450,1250,1180,900,500,200][Number(probe.dataset.fit)];
   },
   getBoundingClientRect:()=>({left:0,right:probe.clientWidth,width:probe.clientWidth}),
  };
  return probe;
 }
 const paint=()=>{const work=[...frames.values()];frames.clear();work.forEach(f=>f(0));};
 return {node,scope,right,hidePopover,resize,mutations,frames,paint,writes,measured,probes};
}
it('measures priorities in one frame, expands on resize and never dismisses update popovers',()=>{
 const s=setup(),action=fitChrome(s.node as unknown as HTMLElement);
 expect(s.node.dataset.fit).toBe('1');expect(s.hidePopover).not.toHaveBeenCalled();
 s.node.clientWidth=720;s.resize[0]([],{} as ResizeObserver);s.resize[0]([],{} as ResizeObserver);
 expect(s.frames.size).toBe(1);s.paint();expect(s.node.dataset.fit).toBe('4');
 expect(s.scope.setAttribute).toHaveBeenLastCalledWith('popover','auto');
 s.node.clientWidth=1512;s.resize[0]([],{} as ResizeObserver);s.paint();expect(s.node.dataset.fit).toBe('0');
 expect(s.hidePopover).not.toHaveBeenCalled();action.destroy();expect(s.frames.size).toBe(0);
});
it('keeps an open oversight picker intact until it closes',()=>{
 const s=setup();s.scope.matches=()=>true;const action=fitChrome(s.node as unknown as HTMLElement);
 expect(s.scope.removeAttribute).not.toHaveBeenCalled();expect(s.hidePopover).not.toHaveBeenCalled();action.destroy();
});
it('header height changes do not cause a measurement loop',()=>{
 const s=setup(),action=fitHeader(s.node as unknown as HTMLElement);
 const entry=(width:number)=>[{contentRect:{width}} as ResizeObserverEntry];
 s.resize[0](entry(1280),{} as ResizeObserver);s.paint();
 s.resize[0](entry(1280),{} as ResizeObserver);expect(s.frames.size).toBe(0);
 s.resize[0](entry(700),{} as ResizeObserver);s.paint();expect(s.frames.size).toBe(0);action.destroy();
});

it('does not accept rounded scrollWidth when the Settings group extends outside the row',()=>{
 const s=setup();s.node.clientWidth=1512;
 s.right.getBoundingClientRect=()=>({right:s.probes.at(-1)?.dataset.fit==='0'?s.probes.at(-1)!.clientWidth+.25:s.probes.at(-1)!.clientWidth-8});
 const action=fitChrome(s.node as unknown as HTMLElement);
 expect(s.node.dataset.fit).toBe('1');action.destroy();
});

it('does not tear down the scope popover while an overflowing header remeasures', () => {
 const s=setup();s.node.clientWidth=720;const action=fitChrome(s.node as unknown as HTMLElement);
 expect(s.node.dataset.fit).toBe('4');s.scope.removeAttribute.mockClear();s.scope.setAttribute.mockClear();
 s.node.clientWidth=719;s.resize[0]([],{} as ResizeObserver);s.paint();
 expect(s.node.dataset.fit).toBe('4');
 expect(s.scope.removeAttribute).not.toHaveBeenCalled();
 expect(s.scope.setAttribute).not.toHaveBeenCalled();
 action.destroy();
});

it('probes hidden, inaccessible copies and only publishes the final layout to live tabs',()=>{
 const s=setup();s.node.clientWidth=720;const action=fitChrome(s.node as unknown as HTMLElement);
 expect(s.measured).toEqual(['0','1','2','3','4']);
 expect(s.writes).toEqual(['4']);
 for(const probe of s.probes){
  expect(probe.inert).toBe(true);
  expect(probe.setAttribute).toHaveBeenCalledWith('aria-hidden','true');
  expect(probe.style.cssText).toContain('visibility:hidden');
  expect(probe.remove).toHaveBeenCalledOnce();
 }
 s.writes.length=0;s.node.clientWidth=719;s.resize[0]([],{} as ResizeObserver);s.paint();
 expect(s.writes).toEqual([]);action.destroy();
});

it('keeps the initial tabs exposed when the mounted header has no width yet',()=>{
 const s=setup();s.node.clientWidth=0;const action=fitChrome(s.node as unknown as HTMLElement);
 expect(s.node.dataset.fit).toBe('0');expect(s.probes).toHaveLength(0);
 s.node.clientWidth=1280;s.resize[0]([],{} as ResizeObserver);s.paint();
 expect(s.node.dataset.fit).toBe('1');expect(s.writes).toEqual(['1']);action.destroy();
});

it('holds the oversight stage through width jitter and expands only with spare room',()=>{
 const s=setup();
 // Stage 2 (inline scope) needs 1180 px, stage 3 uses the overflow picker.
 s.node.clientWidth=1185;const action=fitChrome(s.node as unknown as HTMLElement);
 expect(s.node.dataset.fit).toBe('3');
 for(const width of [1182,1188,1180,1195]){
  s.node.clientWidth=width;s.resize[0]([],{} as ResizeObserver);s.paint();
  expect(s.node.dataset.fit).toBe('3');
 }
 s.node.clientWidth=1200;s.resize[0]([],{} as ResizeObserver);s.paint();
 expect(s.node.dataset.fit).toBe('2');
 s.writes.length=0;
 for(const width of [1195,1198,1181,1185]){
  s.node.clientWidth=width;s.resize[0]([],{} as ResizeObserver);s.paint();
  expect(s.node.dataset.fit).toBe('2');
 }
 expect(s.writes).toEqual([]);
 s.node.clientWidth=1179;s.resize[0]([],{} as ResizeObserver);s.paint();
 expect(s.node.dataset.fit).toBe('3');
 s.node.clientWidth=1185;s.resize[0]([],{} as ResizeObserver);s.paint();
 expect(s.node.dataset.fit).toBe('3');action.destroy();
});
