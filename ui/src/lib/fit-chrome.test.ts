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
 const scope={getAttribute:()=>popover,hasAttribute:()=>popover!==null,classList:{add:vi.fn(),remove:vi.fn()},matches:()=>false,removeAttribute:vi.fn(()=>{popover=null;}),setAttribute:vi.fn((_name:string,value:string)=>{popover=value;})},hidePopover=vi.fn();
 const node={addEventListener:vi.fn(),removeEventListener:vi.fn(),clientWidth:1280,dataset:{fit:'0',wrapped:'false'},get scrollWidth(){return [1450,1250,1180,900,500,200][Number(this.dataset.fit)];},getBoundingClientRect(){return {right:this.clientWidth};},querySelector:(selector:string)=>selector==='.shell-scope'?scope:right,querySelectorAll:()=>[{hidePopover}]};
 const right={getBoundingClientRect:()=>({right:node.clientWidth-8})};
 const paint=()=>{const work=[...frames.values()];frames.clear();work.forEach(f=>f(0));};
 return {node,scope,right,hidePopover,resize,mutations,frames,paint};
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
 s.right.getBoundingClientRect=()=>({right:s.node.dataset.fit==='0'?1512.25:1504});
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
 expect(s.scope.classList.remove).toHaveBeenCalledWith('scope-measuring');
 action.destroy();
});
