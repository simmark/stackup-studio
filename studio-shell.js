/* SIMONLATION Stackup Studio · shell 0.5
 * Tabs (ARIA tablist, arrow keys, #hash links) and the extension point for further views.
 *
 *   SimonlationStudio.registerTab({id, label:{de,en}, icon:'<svg …>', after:'via', render(panel, ctx)})
 *     adds a tab button and an empty panel; render() is called whenever the tab becomes visible.
 *   SimonlationStudio.show(id) · SimonlationStudio.current() · event 'simonlation:tab' {detail:{id}}
 *
 * ctx = {stackup:()=>snapshot, impedance:()=>SimonlationImpedanceUI, lang:()=>'de'|'en'}
 */
(()=>{'use strict';
const KEY='simonlation-stackup-studio-tab';
const tabs=()=>[...document.querySelectorAll('#studioTabs [role=tab]')];
const extra=new Map();
let active=null;
const lang=()=>document.documentElement.lang==='en'?'en':'de';
const ctx={stackup:()=>window.SimonlationStackup?.getSnapshot(),impedance:()=>window.SimonlationImpedanceUI,lang};
function show(id,{focus=false,remember=true}={}){
 const list=tabs();const tab=list.find(t=>t.dataset.tab===id)||list[0];if(!tab)return;
 active=tab.dataset.tab;
 for(const t of list){const on=t===tab;t.setAttribute('aria-selected',String(on));t.tabIndex=on?0:-1;
  const panel=document.getElementById(t.getAttribute('aria-controls'));if(panel)panel.hidden=!on;}
 if(focus)tab.focus();
 if(remember){try{localStorage.setItem(KEY,active)}catch{}
  if(location.hash.slice(1)!==active)history.replaceState(null,'','#'+active);}
 const x=extra.get(active);if(x&&x.render)try{x.render(document.getElementById('panel-'+active),ctx)}catch(e){console.error(e)}
 document.getElementById('main')?.scrollTo?.({top:0});
 window.dispatchEvent(new CustomEvent('simonlation:tab',{detail:{id:active}}));
}
function registerTab(def){
 if(!def||!/^[a-z][a-z0-9-]*$/.test(def.id||''))throw new Error('registerTab: id must be lower-case kebab case');
 if(document.getElementById('tab-'+def.id))return;
 const nav=document.getElementById('studioTabs');
 const btn=document.createElement('button');btn.className='st-tab';btn.type='button';btn.setAttribute('role','tab');btn.id='tab-'+def.id;btn.dataset.tab=def.id;
 btn.setAttribute('aria-controls','panel-'+def.id);btn.setAttribute('aria-selected','false');btn.tabIndex=-1;
 const label=document.createElement('span');label.dataset.stLabel=JSON.stringify(def.label||{de:def.id,en:def.id});label.textContent=(def.label||{})[lang()]||def.id;
 if(def.icon){const holder=document.createElement('span');holder.className='st-icon-holder';holder.innerHTML=def.icon;btn.appendChild(holder);}
 btn.appendChild(label);
 const after=def.after&&document.getElementById('tab-'+def.after);
 if(after)after.after(btn);else nav.appendChild(btn);
 const panel=document.createElement('section');panel.className='st-panel';panel.id='panel-'+def.id;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',btn.id);panel.hidden=true;
 document.getElementById('main').appendChild(panel);
 extra.set(def.id,def);bindTab(btn);
 if(location.hash.slice(1)===def.id)show(def.id,{remember:false});
}
function bindTab(t){
 t.addEventListener('click',()=>show(t.dataset.tab));
 t.addEventListener('keydown',e=>{const list=tabs(),i=list.indexOf(t);let n=null;
  if(e.key==='ArrowRight')n=list[(i+1)%list.length];else if(e.key==='ArrowLeft')n=list[(i-1+list.length)%list.length];
  else if(e.key==='Home')n=list[0];else if(e.key==='End')n=list[list.length-1];
  if(n){e.preventDefault();show(n.dataset.tab,{focus:true});}});
}
function relabel(){for(const s of document.querySelectorAll('[data-st-label]')){try{const l=JSON.parse(s.dataset.stLabel);s.textContent=l[lang()]||l.de;}catch{}}}
tabs().forEach(bindTab);
window.addEventListener('hashchange',()=>{const id=location.hash.slice(1);if(id&&id!==active&&document.getElementById('tab-'+id))show(id,{remember:false});});
new MutationObserver(relabel).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
let start=location.hash.slice(1);
if(start==='impedanz'||start==='feld'||start==='field')start='impedance';
if(!start||!document.getElementById('tab-'+start)){try{start=localStorage.getItem(KEY)||'stackup'}catch{start='stackup'}}
show(start,{remember:false});
window.SimonlationStudio=Object.freeze({registerTab,show,current:()=>active,VERSION:'0.5.0'});
})();
