/** Descriptive distribution only: no pooled date, fitted population or regression. */
export function distribution(values:number[],bandwidth:number,histogram=false):[number,number][] {
  if(!values.length||!Number.isFinite(bandwidth)||bandwidth<=0)return [];
  let lo=Infinity,hi=-Infinity;for(const v of values){lo=Math.min(lo,v);hi=Math.max(hi,v);}
  lo-=bandwidth*3;hi+=bandwidth*3;
  if(histogram){const n=Math.max(1,Math.ceil((hi-lo)/bandwidth));if(n>500)return [];const counts=Array<number>(n).fill(0);for(const v of values)counts[Math.min(n-1,Math.max(0,Math.floor((v-lo)/bandwidth))) ]++;return counts.flatMap((count,i)=>[[lo+i*bandwidth,count],[lo+(i+1)*bandwidth,count]] as [number,number][]);}
  return Array.from({length:201},(_,i)=>{const x=lo+(hi-lo)*i/200;let sum=0;for(const v of values)sum+=Math.exp(-.5*((x-v)/bandwidth)**2);return [x,sum/(values.length*bandwidth*Math.sqrt(2*Math.PI))];});
}
