/** Screen-adaptive 1–2–5 steps, including high-precision TIMS windows. */
export function niceTicks(lo:number,hi:number,pixels:number):number[]{
  if(!Number.isFinite(lo)||!Number.isFinite(hi)||!(hi>lo))return [];
  const raw=(hi-lo)/Math.max(3,Math.floor(pixels/75)),power=10**Math.floor(Math.log10(raw));
  let step=([1,2,5,10].find(n=>n*power>=raw)??10)*power;
  // A narrow panel still needs three readable reference values. Move to the
  // preceding 1–2–5 step when rounding up would leave only one or two ticks.
  while(Math.floor(hi/step)-Math.ceil(lo/step)+1<3){
    const p=10**Math.floor(Math.log10(step)),n=step/p;
    step=(n>5.01?5:n>2.01?2:n>1.01?1:.5)*p;
  }
  const start=Math.ceil(lo/step),end=Math.floor(hi/step);
  return Array.from({length:Math.min(100,Math.max(0,end-start+1))},(_,i)=>(start+i)*step);
}
export function tickText(value:number,step:number):string{
  if(!Number.isFinite(value))return '';
  const digits=Math.min(14,Math.max(0,-Math.floor(Math.log10(Math.abs(step)||1))));
  if(value!==0&&(Math.abs(value)<1e-5||Math.abs(value)>=1e7))return value.toExponential(Math.min(10,Math.max(0,Math.floor(Math.log10(Math.abs(value)))-Math.floor(Math.log10(Math.abs(step)||1)))));
  return value.toFixed(digits);
}
