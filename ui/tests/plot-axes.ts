import {expect,type Page,type Locator} from '@playwright/test';

/** Observe actual canvas text drawing, including its font and screen position.
 * uPlot axes are canvas pixels, so DOM text assertions would miss this defect. */
export async function observeAxisText(page:Page){
  await page.addInitScript(()=>{
    type Label={text:string;x:number;y:number;px:number};
    type TracedCanvas=HTMLCanvasElement&{__numericText?:Label[]};
    const proto=CanvasRenderingContext2D.prototype,fill=proto.fillText,clear=proto.clearRect;
    proto.clearRect=function(x,y,w,h){
      if(x===0&&y===0&&w>=this.canvas.width&&h>=this.canvas.height)(this.canvas as TracedCanvas).__numericText=[];
      return clear.call(this,x,y,w,h);
    };
    proto.fillText=function(text,x,y,maxWidth){
      if(/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(text)){
        const canvas=this.canvas as TracedCanvas,labels=canvas.__numericText??(canvas.__numericText=[]),point=this.getTransform().transformPoint({x,y});
        labels.push({text,x:point.x,y:point.y,px:parseFloat(this.font.match(/([\d.]+)px/)?.[1]??'0')});
        if(labels.length>1000)labels.splice(0,labels.length-1000);
      }
      return maxWidth===undefined?fill.call(this,text,x,y):fill.call(this,text,x,y,maxWidth);
    };
  });
}
export async function expectNumericAxes(chart:Locator){
  await expect.poll(async()=>chart.evaluate(node=>{
    const canvas=node.querySelector<HTMLCanvasElement>('.uplot canvas') as (HTMLCanvasElement&{__numericText?:{text:string;x:number;y:number;px:number}[]})|null;
    const surface=node.querySelector('.u-over');if(!canvas||!surface)return false;
    const c=canvas.getBoundingClientRect(),s=surface.getBoundingClientRect(),scale=canvas.width/c.width;
    const labels=(canvas.__numericText??[]).map(t=>({...t,x:c.left+t.x/scale,y:c.top+t.y/scale,px:t.px/scale}));
    const x=labels.filter(t=>t.y>=s.bottom&&t.y<c.bottom&&t.x>=s.left-1&&t.x<=s.right+1);
    const y=labels.filter(t=>t.x<s.left&&t.x>=c.left&&t.y>=s.top-1&&t.y<=s.bottom+1);
    return new Set(x.map(t=>t.text)).size>=3&&new Set(y.map(t=>t.text)).size>=3&&[...x,...y].every(t=>t.px>=10.99);
  }),{message:'Each canvas axis draws at least three numeric labels at 11 CSS px or larger'}).toBe(true);
}
