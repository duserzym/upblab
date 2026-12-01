#!/usr/bin/env node
// Build the offline comparison page after each SHOTS_DIR capture.
import {readdir,readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {homedir} from 'node:os';
const stage=resolve(process.argv[2]??join(homedir(),'Github/lab-builds/upblab-design-round-2026-12-01'));
await mkdir(stage,{recursive:true});
const entries=await Promise.all(['before','after'].map(async side=>{
 try{return (await readdir(join(stage,side))).filter(name=>/^[a-z0-9-]+-\d+x\d+(?:-dark)?\.png$/.test(name));}
 catch(error){if(error.code==='ENOENT')return [];throw error;}
}));
const names=[...new Set(entries.flat())].sort();
const shots=names.map(file=>{
 const [,tab,state,size,dark]=file.match(/^([a-z]+)-(.+)-(\d+x\d+)(-dark)?\.png$/);
 return {file,tab,state,size,theme:dark?'dark':'light',before:entries[0].includes(file),after:entries[1].includes(file)};
});
const escapeHtml=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
// Only headings, paragraphs and tables are needed for this source audit.
// All content is escaped; third-party text is never interpreted as HTML.
function auditHtml(markdown){
 const lines=markdown.split('\n');let result='',table=false;
 for(const line of lines){
  if(/^\|[ :|-]+\|$/.test(line))continue;
  if(line.startsWith('|')){
   if(!table){result+='<table><tbody>';table=true;}
   result+='<tr>'+line.split('|').slice(1,-1).map(cell=>'<td>'+escapeHtml(cell.trim())+'</td>').join('')+'</tr>';continue;
  }
  if(table){result+='</tbody></table>';table=false;}
  if(/^#{1,3} /.test(line)){const level=Math.min(4,line.match(/^#+/)[0].length+1);result+='<h'+level+'>'+escapeHtml(line.replace(/^#+ /,''))+'</h'+level+'>';}
  else if(line.trim())result+='<p>'+escapeHtml(line)+'</p>';
 }
 return result+(table?'</tbody></table>':'');
}
let audit;
try{audit=auditHtml(await readFile(join(stage,'AUDIT.md'),'utf8'));}
catch(error){if(error.code!=='ENOENT')throw error;audit='<p>Awaiting AUDIT.md. Copy the source audit into this directory and rebuild the page.</p>';}
const tabs=['home','sessions','review','compile','reduce','tims','settings','account'];
const data=JSON.stringify(shots).replaceAll('<','\\u003c');
await writeFile(join(stage,'index.html'),`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>UPb Lab design round</title>
<style>
:root{color-scheme:light dark;--bg:light-dark(#eef2f8,#0c111b);--text:light-dark(#17202e,#e7ecf4);--muted:light-dark(#556172,#a3aec0);--surface:light-dark(#fff,#121926);--border:light-dark(#d0d6e1,#364052);--focus:light-dark(#245fc9,#a5c3ff);--font-body:15px;--font-label:13px;--font-title:22px;--font-sans:system-ui}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:var(--font-body)/1.5 var(--font-sans)}header{position:sticky;top:0;z-index:1;background:var(--surface);border-bottom:1px solid var(--border);padding:12px 24px;display:flex;align-items:center;gap:16px;flex-wrap:wrap}h1{font-size:var(--font-title);margin:0 auto 0 0}h2{text-transform:capitalize;font-size:var(--font-title);margin:32px 0 12px}h3{font-size:var(--font-body);margin:0 0 8px;text-transform:capitalize}label{display:flex;align-items:center;gap:8px}select{font:inherit;min-height:34px;border:1px solid var(--border);border-radius:8px;padding:4px 8px;background:var(--surface);color:var(--text)}nav{display:flex;gap:14px;flex-wrap:wrap;padding:12px 24px}a{color:inherit}main{max-width:1800px;padding:0 24px 40px;margin:auto}section{scroll-margin-top:100px}article{margin-bottom:24px}figure{margin:0;min-width:0;border:1px solid var(--border);border-radius:8px;overflow:hidden;background:var(--surface)}figcaption{padding:6px 12px;font-size:var(--font-label);font-weight:600;border-bottom:1px solid var(--border)}.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}img{display:block;width:100%;height:auto}.missing{display:grid;place-items:center;aspect-ratio:1512/945;color:var(--muted);padding:24px;text-align:center}p{color:var(--muted)}.empty{padding:20px;border:1px dashed var(--border);border-radius:8px}footer{padding:24px;font-size:var(--font-label);color:var(--muted)}@media(max-width:800px){.pair{grid-template-columns:1fr}header,nav{padding:12px}main{padding:0 12px 24px}}
html,body{overflow-x:clip}:focus-visible{outline:2px solid var(--focus);outline-offset:-2px}.audit{max-width:100%;border-bottom:1px solid var(--border);padding-bottom:24px}.audit p{max-width:85ch}.audit h2,.audit h3,.audit h4{text-transform:none}.audit table{width:100%;table-layout:fixed;border-collapse:collapse;font-size:var(--font-label)}.audit td{padding:8px;vertical-align:top;overflow-wrap:anywhere;border-bottom:1px solid var(--border)}.audit tr:first-child{font-weight:600}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
</style>
<header><h1>UPb Lab design round</h1><label>Size<select id="size"><option>1512x945</option><option>2560x1440</option></select></label><label>Theme<select id="theme"><option value="light">Light</option><option value="dark">Dark</option></select></label></header>
<nav><a href="#audit">Audit</a>${tabs.map(tab=>`<a href="#${tab}">${tab==='tims'?'TIMS':tab[0].toUpperCase()+tab.slice(1)}</a>`).join('')}</nav>
<main><section id="audit" class="audit" aria-label="Design audit">${audit}<p><a href="AUDIT.md">Audit source</a> / <a href="REPORT.md">Implementation report</a></p></section><div id="content"></div></main><footer>Invented records only. Select an image to inspect it at its original size. Dark captures cover Home, Review and Compile. Regenerate this page after capturing both directories.</footer>
<script>
const shots=${data},tabs=${JSON.stringify(tabs)},size=document.querySelector('#size'),theme=document.querySelector('#theme'),content=document.querySelector('#content');
function render(){document.documentElement.style.colorScheme=theme.value;content.replaceChildren();for(const tab of tabs){const section=document.createElement('section');section.id=tab;const title=document.createElement('h2');title.textContent=tab==='tims'?'TIMS':tab;section.append(title);const matches=shots.filter(s=>s.tab===tab&&s.size===size.value&&s.theme===theme.value);if(!matches.length){const p=document.createElement('p');p.className='empty';p.textContent=shots.length?'No capture for this size and theme.':'Awaiting before/ and after/ screenshots. Run the screenshot spec with SHOTS_DIR, then rebuild this page.';section.append(p);}for(const shot of matches){const article=document.createElement('article'),h=document.createElement('h3'),pair=document.createElement('div');h.textContent=shot.state.replaceAll('-',' ');pair.className='pair';article.append(h,pair);for(const side of ['before','after']){const figure=document.createElement('figure'),caption=document.createElement('figcaption');caption.textContent=side==='before'?'Before (v0.1.22)':'After (design round)';figure.append(caption);if(shot[side]){const link=document.createElement('a'),img=document.createElement('img');link.href=side+'/'+shot.file;link.target='_blank';link.rel='noopener';img.src=link.href;img.alt=side+' '+tab+' '+shot.state;img.loading='lazy';link.append(img);figure.append(link);}else{const p=document.createElement('div');p.className='missing';p.textContent='Awaiting '+side+' capture';figure.append(p);}pair.append(figure);}section.append(article);}content.append(section);}}
size.onchange=theme.onchange=render;render();
</script></html>`);
console.log(`Built ${join(stage,'index.html')} with ${shots.length} paired states (${entries[0].length} before, ${entries[1].length} after).`);
