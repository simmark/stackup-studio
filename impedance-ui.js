/* SIMONLATION Stackup Studio · Impedance, field view, tolerances and via fence · 0.5
 * Primary result: 2D field solver (field-solver.js, run in field-worker.js).
 * Cross-check: closed-form "quick formula" (impedance-engine.js) where one exists.
 * Public API at the end: window.SimonlationImpedanceUI (see docs/API.md).
 */
(()=>{'use strict';
const $=id=>document.getElementById(id);
const E=window.SimonlationImpedance,V=window.SimonlationViaFence,F=window.SimonlationFieldSolver,FV=window.SimonlationFieldView;
const APP_VERSION='0.5.0-beta';
const KEY='simonlation-stackup-studio-impedance-v0.5',OLD=['simonlation-stackup-studio-impedance-v0.3','simonlation-impedance-v0.2'];
const saved=(()=>{for(const k of [KEY,...OLD]){try{const v=JSON.parse(localStorage.getItem(k)||'null');if(v)return v;}catch{}}return {};})();
const sane=(n,def)=>Number.isFinite(Number(n))&&Number(n)>0?Number(n):def;
const oldMode=String(saved.mode||'');
const state={
 signalId:saved.signalId||null,
 kind:saved.kind||(oldMode.startsWith('diff-')?'diff':'single'),
 coplanar:saved.coplanar!=null?!!saved.coplanar:oldMode.includes('gcpw'),
 widthMM:sane(saved.widthMM,.25),spacingMM:sane(saved.spacingMM,.18),groundGapMM:sane(saved.groundGapMM,.2),
 target:sane(saved.target,50),vary:saved.vary||'width',quality:['fast','normal','fine'].includes(saved.quality)?saved.quality:'normal',
 view:saved.view==='schematic'?'schematic':'field',fieldMode:saved.fieldMode==='even'?'even':'odd',fieldQty:saved.fieldQty==='phi'?'phi':'E',
 fieldLines:saved.fieldLines!==false,fieldIso:saved.fieldIso!==false,
 tolerances:{w:10,s:10,g:10,h:10,t:10,er:5,...(saved.tolerances||{})},toleranceUnits:{w:'percent',s:'percent',g:'percent',h:'percent',t:'percent',...(saved.toleranceUnits||{})},
 via:{placement:'both',frequencyGHz:5,pitchMM:2,padMM:.6,drillMM:.3,edgeClearanceMM:.4,lengthMM:30,minTraceClearanceMM:.15,minAnnularMM:.1,minViaGapMM:.2,...(saved.via||{})}};
let field=null,fieldKey='',analytic=null,meta=null,tol=null,tolKey='',lastVia=null,view=null,busy=false;
let selectedBefore=window.SimonlationStackup.getSelectedId();
const paired=()=>state.kind==='diff';
const de=()=>document.documentElement.lang!=='en';
const theme=()=>document.documentElement.dataset.theme==='light'?'light':'dark';
const fmt=(n,d=2)=>Number(n).toLocaleString(de()?'de-DE':'en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const fmtSig=(n,s=3)=>{if(!Number.isFinite(n))return '—';const d=Math.max(0,s-1-Math.floor(Math.log10(Math.abs(n)||1)));return fmt(n,Math.min(6,d));};
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const project=()=>window.SimonlationStackup.getSnapshot();
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(state))}catch{}};

/* ------------------------------------------------------------------ text */
const TXT={
 de:{impTitle:'Impedanz & Feld',export:'Ergebnis als JSON',signal:'Signallage',line:'Leitung',single:'Einzelleitung',diff:'Differenzielles Paar',diffShort:'Differenziell',coplanar:'Koplanare Masse (GCPW)',
  width:'Breite W',spacing:'Abstand S',groundGap:'Masseabstand G',target:'Zielimpedanz',vary:'Anpassen über',solve:'Auf Ziel rechnen',accuracy:'Genauigkeit',qFast:'Schnell',qNormal:'Normal',qFine:'Fein',
  viewField:'Feldbild',viewSchematic:'Skizze',odd:'Gegentakt',even:'Gleichtakt',qtyE:'|E|',qtyPhi:'Potential',lines:'Feldlinien',iso:'Äquipotential',png:'PNG',computing:'Feldsolver rechnet …',
  varyWidth:'Breite W',varySpacing:'Abstand S',varyGround:'Masseabstand G',varyRatio:'W und S im Verhältnis',
  tolTitle:'Toleranzen',tolContext:'Wie stark die Impedanz bei Fertigungsschwankungen wandert. Rechnet mit dem Feldsolver.',tolRun:'Neu berechnen',tolInputs:'FERTIGUNGSTOLERANZEN',
  tolExplain:'W, S, G: Ätzen · H: Pressdicke der Dielektrika bis zur Referenz · T: Kupfer der Signallage · Dk: Material.',lower:'Minimum',nominal:'Nominal',upper:'Maximum',sens:'EMPFINDLICHKEIT JE GRÖSSE',sensCaption:'Änderung der Impedanz bei +Toleranz / −Toleranz, jeweils nur diese Größe verändert.',
  tolNote:'Grenzfälle aus Einzelempfindlichkeiten und zwei explizit gerechneten Eckfällen. Keine statistische Ausbeute; Schwankungen sind als unabhängig angenommen.',
  structure:{microstrip:'Microstrip','embedded-microstrip':'Embedded Microstrip',stripline:'Symmetrische Stripline','asym-stripline':'Asymmetrische Stripline'},
  ref:'Referenz',refs:'Referenzen',mask:'mit Lötstopp',noMask:'ohne Lötstopp',above:'oben',below:'unten',
  main:{single:'Z₀',diff:'Zdiff'},model:'2D-Feldsolver',quick:'Schnellformel',quickNone:'Für diese Struktur gibt es keine geschlossene Formel. Der Feldsolver ist hier die einzige Rechnung.',
  dev:'Abweichung',estimate:'Schnellformel (Feldsolver rechnet …)',mesh:'Gitter',nodes:'Knoten',meshUnc:'Gitterabhängigkeit',
  kZodd:'Zodd',kZeven:'Zeven',kZcomm:'Zcommon',kEps:'εeff',kEpsOdd:'εeff Gegentakt',kEpsEven:'εeff Gleichtakt',kDelay:'Laufzeit',kDelayOdd:'Laufzeit Gegentakt',kDelayEven:'Laufzeit Gleichtakt',
  kSkew:'Modenlaufzeit-Differenz',kKb:'Kopplung kb',kTan:'tan δ effektiv',kC:'Kapazitätsbelag C′',kL:'Induktivitätsbelag L′',kZ0:'Z₀ (je Leiter, entkoppelt)',
  targetOf:'Ziel',quasi:'Quasistatisch (TEM): gilt, solange der Querschnitt klein gegen die Wellenlänge ist. Ohne Verluste, Rauheit, Dispersion und Ätzflanken (Rechteckquerschnitt).',
  noResult:'Keine Berechnung möglich',solveRun:'Suche läuft …',solveDone:(v,z,n,ms)=>`${v} → ${z} (${n} Rechnungen, ${ms})`,
  probe:(p)=>`x ${p.x} mm · y ${p.y} mm · |E| ${p.e} V/mm · φ ${p.phi} V · εr ${p.er}`,legendE:'|E| bei 1 V Anregung · logarithmisch',legendPhi:'Potential',
  viewNoteField:'Maßstäblich (X = Y). Feldlinien beginnen auf dem positiven Leiter, ihre Dichte folgt der Oberflächenladung.',viewNoteSchem:'Skizze, nicht maßstäblich. W, S, G und H anklicken zum Bearbeiten.',
  tolRunning:'Toleranzanalyse rechnet …',tolDone:(n,ms)=>`${n} Feldrechnungen · ${ms}`,solverReady:'Feldsolver bereit',solverBusy:'Feldsolver rechnet',solverLocal:'Feldsolver im Hauptthread (kein Worker)',
  edit:'bearbeiten',air:'Luft',contextNone:'Signallage wählen',
  warn:{
   'are assumed to be etched away above/below the trace.':'werden über/unter der Leitung als freigeätzt angenommen.',
   'Copper layer(s)':'Kupferlage(n)',
   'Coplanar ground is assumed to be stitched to the reference plane with vias (same potential).':'Die koplanare Masse ist als über Vias mit der Referenzfläche verbunden angenommen (gleiches Potential).',
   'Board surface on the open side is modelled with solder mask and air above it.':'Die offene Seite ist mit Lötstoppmaske und Luft darüber gerechnet.',
   'Iterative solve reached its limit; result may be inaccurate.':'Der iterative Löser hat sein Limit erreicht; das Ergebnis kann ungenau sein.',
   'No GND/PWR reference layer above or below the signal layer.':'Keine GND-/PWR-Referenzlage über oder unter der Signallage. Im Lagenaufbau eine Kupferlage als GND oder Versorgung kennzeichnen.',
   'Select a valid copper signal layer.':'Bitte eine Kupferlage als Signallage wählen.',
   'Width must be between 0.01 and 10 mm.':'Die Breite muss zwischen 0,01 und 10 mm liegen.','Gap must be between 0.01 and 10 mm.':'Der Abstand muss zwischen 0,01 und 10 mm liegen.',
   'Ground gap must be between 0.01 and 10 mm.':'Der Masseabstand muss zwischen 0,01 und 10 mm liegen.',
   'Target impedance must be between 5 and 300 Ω.':'Die Zielimpedanz muss zwischen 5 und 300 Ω liegen.','Target not reachable in the range 0.01–10 mm.':'Ziel im Bereich 0,01–10 mm nicht erreichbar.',
   'Target not reachable.':'Ziel nicht erreichbar.','Tolerance range leaves the valid geometry: ':'Der Toleranzbereich verlässt die gültige Geometrie: '}},
 en:{impTitle:'Impedance & field',export:'Result as JSON',signal:'Signal layer',line:'Line',single:'Single-ended',diff:'Differential pair',diffShort:'Differential',coplanar:'Coplanar ground (GCPW)',
  width:'Width W',spacing:'Gap S',groundGap:'Ground gap G',target:'Target impedance',vary:'Adjust',solve:'Solve for target',accuracy:'Accuracy',qFast:'Fast',qNormal:'Normal',qFine:'Fine',
  viewField:'Field',viewSchematic:'Sketch',odd:'Odd mode',even:'Even mode',qtyE:'|E|',qtyPhi:'Potential',lines:'Field lines',iso:'Equipotentials',png:'PNG',computing:'Field solver running …',
  varyWidth:'Width W',varySpacing:'Gap S',varyGround:'Ground gap G',varyRatio:'W and S together',
  tolTitle:'Tolerances',tolContext:'How far the impedance moves with fabrication spread. Uses the field solver.',tolRun:'Recalculate',tolInputs:'FABRICATION TOLERANCES',
  tolExplain:'W, S, G: etching · H: pressed dielectric thickness to the reference · T: signal copper · Dk: material.',lower:'Minimum',nominal:'Nominal',upper:'Maximum',sens:'SENSITIVITY PER PARAMETER',sensCaption:'Impedance change at +tolerance / −tolerance, one parameter at a time.',
  tolNote:'Extremes from one-at-a-time sensitivities plus two explicitly solved corners. Not a statistical yield; variations are treated as independent.',
  structure:{microstrip:'Microstrip','embedded-microstrip':'Embedded microstrip',stripline:'Symmetric stripline','asym-stripline':'Asymmetric stripline'},
  ref:'Reference',refs:'References',mask:'with solder mask',noMask:'no solder mask',above:'above',below:'below',
  main:{single:'Z₀',diff:'Zdiff'},model:'2D field solver',quick:'Quick formula',quickNone:'No closed-form model exists for this structure. The field solver is the only calculation here.',
  dev:'Difference',estimate:'Quick formula (field solver running …)',mesh:'Mesh',nodes:'nodes',meshUnc:'mesh dependence',
  kZodd:'Zodd',kZeven:'Zeven',kZcomm:'Zcommon',kEps:'εeff',kEpsOdd:'εeff odd',kEpsEven:'εeff even',kDelay:'Delay',kDelayOdd:'Delay odd',kDelayEven:'Delay even',
  kSkew:'Modal delay difference',kKb:'Coupling kb',kTan:'Effective tan δ',kC:'Capacitance C′',kL:'Inductance L′',kZ0:'Z₀ (per line, uncoupled)',
  targetOf:'Target',quasi:'Quasi-static (TEM): valid while the cross-section is small against the wavelength. No losses, roughness, dispersion or etch profile (rectangular conductors).',
  noResult:'No result',solveRun:'Searching …',solveDone:(v,z,n,ms)=>`${v} → ${z} (${n} solves, ${ms})`,
  probe:(p)=>`x ${p.x} mm · y ${p.y} mm · |E| ${p.e} V/mm · φ ${p.phi} V · εr ${p.er}`,legendE:'|E| for 1 V excitation · logarithmic',legendPhi:'Potential',
  viewNoteField:'True scale (X = Y). Field lines start on the positive conductor; their density follows the surface charge.',viewNoteSchem:'Sketch, not to scale. Click W, S, G or H to edit.',
  tolRunning:'Tolerance analysis running …',tolDone:(n,ms)=>`${n} field solves · ${ms}`,solverReady:'Field solver ready',solverBusy:'Field solver running',solverLocal:'Field solver on main thread (no worker)',
  edit:'edit',air:'Air',contextNone:'Select a signal layer',warn:{}}
};
const VIA_TXT={de:{viaTitle:'Via Fence',viaSubtitle:'GND-Vias links und rechts der Leitung · Pitch, Geometrie und Fertigungsabstände',viaHeuristic:'LAYOUT-RICHTWERT',viaFreq:'Maximale relevante Frequenz',viaPitch:'Pitch / Via-Abstand',viaPad:'Pad-Durchmesser',viaDrill:'Bohrung',viaEdge:'Leiterbahnkante → Pad',viaLength:'Zaunlänge',viaMinTrace:'Min. Trace-Abstand',viaRing:'Min. Restring',viaGapMin:'Min. Pad-zu-Pad',viaAuto:'λg/20 übernehmen',viaExport:'Via JSON exportieren',viaTopView:'Draufsicht · GND-Via-Reihen',viaPlacementLabel:'Via-Anordnung',viaPlacementHint:'Auswahl gilt für Zählung und Vorschau; die Impedanz wird nicht korrigiert.',viaOff:'Keine Vias',viaOnlyLeft:'Nur links',viaOnlyRight:'Nur rechts',viaBoth:'Beidseitig',viaDisabled:'Via Fence ist ausgeschaltet. Eine Via-Anordnung auswählen, um Pitch und Abstände zu prüfen.'},
 en:{viaTitle:'Via fence',viaSubtitle:'Ground stitching left and right of the trace · pitch, geometry and fabrication checks',viaHeuristic:'LAYOUT GUIDELINE',viaFreq:'Maximum relevant frequency',viaPitch:'Via pitch',viaPad:'Pad diameter',viaDrill:'Drill diameter',viaEdge:'Trace edge → via pad',viaLength:'Fence length',viaMinTrace:'Min trace clearance',viaRing:'Min annular ring',viaGapMin:'Min pad-to-pad',viaAuto:'Apply λg/20',viaExport:'Export via JSON',viaTopView:'Top view · GND via rows',viaPlacementLabel:'Via placement',viaPlacementHint:'Selection controls via counts and drawing; no impedance correction is applied.',viaOff:'No vias',viaOnlyLeft:'Left only',viaOnlyRight:'Right only',viaBoth:'Both sides',viaDisabled:'Via fence is disabled. Select a placement to evaluate pitch and clearances.'}};
const t=k=>{const d=de()?TXT.de:TXT.en;return d[k]!==undefined?d[k]:(TXT.en[k]!==undefined?TXT.en[k]:k);};
const tv=k=>(de()?VIA_TXT.de:VIA_TXT.en)[k]||k;
function tr(msg){if(!de())return String(msg);let s=String(msg);for(const [a,b] of Object.entries(TXT.de.warn))s=s.split(a).join(b);return s;}

/* ---------------------------------------------------------- solver channels */
// Two workers: one for the interactive result, one for background jobs (target search, tolerances).
// If workers are unavailable (file://, old browser), the same calls run on the main thread.
let workerMode='worker';
function local(msg){
 if(msg.op==='calculate')return F.calculate(msg.input,msg.opts||{});
 if(msg.op==='solveTarget')return F.solveTarget(msg.input,msg.target,msg.opts||{});
 if(msg.op==='tolerance')return F.tolerance(msg.input,msg.limits||{},msg.opts||{});
 throw new Error('unknown op');}
function channel(name){
 let w=null,cur=null,next=null,seq=0;
 const start=()=>{try{w=new Worker('./field-worker.js');w.onmessage=e=>finish(e.data);w.onerror=ev=>{ev.preventDefault?.();w=null;workerMode='local';renderSolverStatus();if(cur){const job=cur;cur=null;run(job);}};}catch{w=null;workerMode='local';}};
 const finish=data=>{const job=cur;cur=null;if(!job||data.id!==job.id)return;
  const stale=job.latest&&next;try{if(!stale)job.cb(data.ok?{ok:true,result:data.result}:{ok:false,error:data.error});}finally{if(next){const n=next;next=null;run(n);}else renderSolverStatus();}};
 function run(job){
  if(cur){next=job;return;}
  cur=job;job.id=++seq;renderSolverStatus();
  if(!w&&workerMode==='worker')start();
  if(w){try{w.postMessage({...job.msg,id:job.id});return;}catch{w=null;workerMode='local';}}
  setTimeout(()=>{let r;try{r={id:job.id,ok:true,result:local(job.msg)};}catch(e){r={id:job.id,ok:false,error:String(e.message||e)};}finish(r);},16);
 }
 return {run,busy:()=>!!cur,name};
}
const interactive=channel('interactive'),background=channel('background');

/* ---------------------------------------------------------------- inputs */
function signalLayers(){return project().layers.filter(l=>l.type==='copper');}
function syncLayer(){const sig=signalLayers();
 if(!sig.some(l=>l.id===state.signalId))state.signalId=(sig.find(l=>l.role==='signal')||sig[0]||{}).id||null;
 const picked=window.SimonlationStackup.getSelectedId(),layer=sig.find(l=>l.id===picked);
 if(picked!==selectedBefore&&layer&&['signal','mixed'].includes(layer.role))state.signalId=layer.id;selectedBefore=picked;return sig;}
const fieldInput=()=>({stackup:project(),signalId:state.signalId,kind:state.kind,coplanar:state.coplanar,widthMM:state.widthMM,spacingMM:state.spacingMM,groundGapMM:state.groundGapMM});
function analyticMode(structure){
 if(state.coplanar)return null;
 if(structure==='microstrip')return paired()?'diff-microstrip':'microstrip';
 if(structure==='stripline')return paired()?'diff-stripline':'stripline';
 return null;}
const primary=r=>r&&(r.zDiff!==undefined&&r.zDiff!==null?r.zDiff:r.z0);

/* ----------------------------------------------------------------- render */
let solveTimer=null;
function render(){
 const sig=syncLayer();
 document.querySelectorAll('[data-st]').forEach(el=>{const v=t(el.dataset.st);if(typeof v==='string')el.textContent=v;});
 document.querySelectorAll('[data-imp-label]').forEach(el=>el.textContent=tv(el.dataset.impLabel));
 {const L=de()?{svg:'SVG · Querschnitt',png:'PNG · Querschnitt',csv:'CSV · Lagentabelle',csvde:'CSV · Deutsch (Excel)',bridge:'JSON · Impedanz-Übergabe'}:{svg:'SVG · Cross-section',png:'PNG · Cross-section',csv:'CSV · Layer table',csvde:'CSV · German (Excel)',bridge:'JSON · Impedance handoff'};
  document.querySelectorAll('#exportMenu [data-export]').forEach(b=>{if(L[b.dataset.export])b.textContent=L[b.dataset.export];});}
 $('impSignal').innerHTML=sig.map(l=>`<option value="${safe(l.id)}" ${l.id===state.signalId?'selected':''}>${safe(l.name)} · ${safe(({signal:'Signal',ground:'GND',power:de()?'Versorgung':'Power',mixed:'Mixed'})[l.role]||l.role)}</option>`).join('');
 document.querySelectorAll('[data-kind]').forEach(b=>{const on=b.dataset.kind===state.kind;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
 document.querySelectorAll('[data-quality]').forEach(b=>{const on=b.dataset.quality===state.quality;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
 document.querySelectorAll('[data-imp-view]').forEach(b=>{const on=b.dataset.impView===state.view;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
 document.querySelectorAll('[data-field-mode]').forEach(b=>{const on=b.dataset.fieldMode===state.fieldMode;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
 document.querySelectorAll('[data-field-qty]').forEach(b=>{const on=b.dataset.fieldQty===state.fieldQty;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
 $('impCoplanar').checked=state.coplanar;$('fieldLines').checked=state.fieldLines;$('fieldIso').checked=state.fieldIso;
 $('fieldModeGroup').hidden=!paired();$('fieldOptions').hidden=state.view!=='field';
 $('impGapField').hidden=!paired();$('impGroundField').hidden=!state.coplanar;
 setValue('impWidth',state.widthMM);setValue('impGap',state.spacingMM);setValue('impGround',state.groundGapMM);setValue('impTarget',state.target);
 // optimiser choices
 const varyOpts=[['width',t('varyWidth')]];if(paired())varyOpts.push(['spacing',t('varySpacing')]);if(state.coplanar)varyOpts.push(['groundGap',t('varyGround')]);if(paired())varyOpts.push(['ratio',t('varyRatio')]);
 if(!varyOpts.some(o=>o[0]===state.vary))state.vary='width';
 $('impVary').innerHTML=varyOpts.map(([v,l])=>`<option value="${v}" ${v===state.vary?'selected':''}>${safe(l)}</option>`).join('');
 // structure detection (cheap) and quick formula (instant)
 const cs=F.crossSection(fieldInput());meta=cs.ok?cs.meta:null;
 analytic=null;
 if(meta){const mode=analyticMode(meta.structure);
  analytic=mode?E.calculate({stackup:project(),signalId:state.signalId,mode,widthMM:state.widthMM,spacingMM:state.spacingMM}):{ok:false,error:'none'};}
 renderStructure(cs);
 renderResults();
 renderTolInputs();
 renderVia();
 scheduleSolve();
 save();
}
function setValue(id,val){const el=$(id);if(!el||document.activeElement===el)return;el.value=String(+Number(val).toFixed(5));}
function renderStructure(cs){
 const box=$('impStructure'),ctxLine=$('impContext');
 if(!cs.ok){box.innerHTML=`<div class="sl-note sl-note--warn">${safe(tr(cs.error))}</div>`;ctxLine.textContent=t('contextNone');return;}
 const m=cs.meta,name=(t('structure')||{})[m.structure]||m.structure;
 const h=[m.hAboveMM!=null?`${t('above')} ${fmt(m.hAboveMM,3)} mm`:null,m.hBelowMM!=null?`${t('below')} ${fmt(m.hBelowMM,3)} mm`:null].filter(Boolean).join(' · ');
 const extra=[paired()?t('diff'):t('single'),state.coplanar?'GCPW':null,m.structure==='microstrip'?(m.maskMM>0?t('mask'):t('noMask')):null].filter(Boolean).join(' · ');
 box.innerHTML=`<span class="st-label">${de()?'Erkannt':'Detected'}</span><strong>${safe(name)}</strong><span>${safe(extra)}</span><span>${safe((m.referenceNames.length>1?t('refs'):t('ref'))+': '+m.referenceNames.join(' + '))}</span><span>H ${safe(h)} · T ${fmt(m.copperThicknessMM*1000,0)} µm</span>`;
 ctxLine.textContent=`${m.signalLayer} · ${name}${state.coplanar?' (GCPW)':''} · ${paired()?t('diff'):t('single')}`;
}
function currentResult(){
 const key=solveKey();
 if(field&&field.ok&&fieldKey===key)return {r:field,source:'field'};
 if(analytic&&analytic.ok)return {r:analytic,source:'quick'};
 return {r:field&&!field.ok&&fieldKey===key?field:null,source:'none'};
}
function renderResults(){
 const {r,source}=currentResult(),diff=paired();
 $('impMainLabel').textContent=t('main')[diff?'diff':'single'];
 if(!r||!r.ok){
  $('impMainResult').textContent='—';$('impTargetDelta').textContent='';$('impKpis').innerHTML='';
  $('impModel').textContent=busy?t('computing'):t('noResult');
  const err=r&&r.error?r.error:(meta?'':(F.crossSection(fieldInput()).error||''));
  $('impNotes').innerHTML=err?`<div class="sl-note sl-note--error">${safe(tr(err))}</div>`:'';$('impCompare').innerHTML='';
  $('impSolveBtn').disabled=true;$('impExportBtn').disabled=true;return;}
 const z=primary(r),delta=z-state.target,pct=100*delta/state.target;
 $('impMainResult').textContent=fmt(z,z>=100?1:2);
 const ok=Math.abs(pct)<=1;
 $('impTargetDelta').className='st-target '+(ok?'is-ok':'is-off');
 $('impTargetDelta').textContent=`${t('targetOf')} ${fmt(state.target,0)} Ω · ${delta>=0?'+':''}${fmt(pct,1)} %`;
 if(source==='field'){
  const unc=r.meshUncertaintyPct!=null?` · ${t('meshUnc')} ±${fmt(Math.max(.05,r.meshUncertaintyPct),2)} %`:'';
  const qn={fast:'qFast',normal:'qNormal',fine:'qFine'}[r.quality];
  $('impModel').textContent=`${t('model')} · ${qn?t(qn):r.quality} · ${r.mesh.nodes.toLocaleString(de()?'de-DE':'en-US')} ${t('nodes')}${unc} · ${r.ms} ms`;
 }else $('impModel').textContent=t('estimate');
 const kp=[];
 const ps=v=>`${fmt(v,2)} ps/mm`;
 if(diff&&source==='field'){
  kp.push([t('kZodd'),fmt(r.zOdd,2)+' Ω'],[t('kZeven'),fmt(r.zEven,2)+' Ω'],[t('kZcomm'),fmt(r.zCommon,2)+' Ω'],[t('kEpsOdd'),fmt(r.epsEffOdd,3)],[t('kEpsEven'),fmt(r.epsEffEven,3)],
   [t('kDelayOdd'),ps(r.delayPsPerMM)],[t('kDelayEven'),ps(r.delayEvenPsPerMM)],[t('kSkew'),fmt(r.modalSkewPsPerMM,3)+' ps/mm'],[t('kKb'),fmt(100*r.kb,1)+' %'],[t('kTan'),fmt(r.tanDeltaEff,4)]);
 }else if(diff){kp.push([t('kZodd'),fmt(r.zOdd,2)+' Ω'],[t('kZeven'),(r.zEvenApproximate?'≈ ':'')+fmt(r.zEven,2)+' Ω'],[t('kEps'),fmt(r.epsEff,3)],[t('kDelay'),ps(r.delayPsPerMM)]);}
 else if(source==='field'){kp.push([t('kEps'),fmt(r.epsEff,3)],[t('kDelay'),ps(r.delayPsPerMM)],[t('kC'),fmt(r.cPerM*1e12,1)+' pF/m'],[t('kL'),fmt(r.lPerM*1e9,1)+' nH/m'],[t('kTan'),fmt(r.tanDeltaEff,4)]);}
 else kp.push([t('kEps'),fmt(r.epsEff,3)],[t('kDelay'),ps(r.delayPsPerMM)]);
 $('impKpis').innerHTML=kp.map(([a,b])=>`<div><dt>${safe(a)}</dt><dd>${safe(b)}</dd></div>`).join('');
 // comparison with the closed-form model
 let cmp='';
 if(analytic&&analytic.ok&&source==='field'){const za=primary(analytic),d=100*(za-z)/z;
  cmp=`<span class="st-label">${t('quick')}</span><p>${safe(methodLabel(analytic.method))}: <b>${fmt(za,2)} Ω</b> · ${t('dev')} ${d>=0?'+':''}${fmt(d,1)} %</p>`;
  if(Math.abs(d)>3)cmp+=`<p class="st-small">${de()?'Die Schnellformel weicht hier deutlich ab (z. B. Lötstopp, Flankenkopplung oder starke Kopplung sind dort nicht enthalten).':'The quick formula deviates noticeably here (e.g. solder mask, sidewall coupling or tight coupling are not part of it).'}</p>`;}
 else if(source==='field')cmp=`<span class="st-label">${t('quick')}</span><p>${safe(t('quickNone'))}</p>`;
 $('impCompare').innerHTML=cmp;
 const warns=(r.warnings||[]).filter(w=>!/Quasi-static|Copper roles do not prove/.test(w));
 $('impNotes').innerHTML=warns.map(w=>`<div class="sl-note sl-note--warn">${safe(tr(w))}</div>`).join('')+`<div class="sl-note sl-note--info">${safe(t('quasi'))}</div>`;
 $('impSolveBtn').disabled=!(source==='field'||source==='quick');$('impExportBtn').disabled=source!=='field';
 drawView();
}
function methodLabel(m){if(!de())return m;return String(m).replace('Hammerstad–Jensen, finite-thickness correction','Hammerstad–Jensen mit Dickenkorrektur').replace(' + empirical IPC-style edge-coupling correction',' + empirische Kopplung (IPC-2141A)').replace('Wheeler symmetric stripline incl. finite thickness','Wheeler, symmetrische Stripline').replace('Cohn coupled stripline (exact even/odd for t→0) + Wheeler thickness scaling','Cohn, gekoppelte Stripline + Wheeler-Dickenkorrektur');}
function renderSolverStatus(){const el=$('solverStatus');if(!el)return;const b=interactive.busy()||background.busy();
 el.textContent=workerMode==='local'?t('solverLocal'):(b?t('solverBusy'):t('solverReady'));}

/* ------------------------------------------------------------ field solve */
function solveKey(){return JSON.stringify([fieldInput(),state.quality]);}
function scheduleSolve(){
 const key=solveKey();if(key===fieldKey&&field)return;
 clearTimeout(solveTimer);solveTimer=setTimeout(()=>{solveTimer=null;
  if(!F.crossSection(fieldInput()).ok){field=F.crossSection(fieldInput());fieldKey=key;busy=false;setBusy();renderResults();return;}
  busy=true;setBusy();
  interactive.run({latest:true,msg:{op:'calculate',input:fieldInput(),opts:{quality:state.quality,fields:true}},cb:res=>{
   busy=false;field=res.ok?res.result:{ok:false,error:res.error};fieldKey=key;setBusy();renderResults();
   if(window.SimonlationStudio?.current()==='tolerance')scheduleTolerance();
   resolveIdle();}});
 },90);
}
function setBusy(){$('impBusy').hidden=!busy;$('fieldStage').classList.toggle('is-busy',busy);renderSolverStatus();}
let idleWaiters=[];function resolveIdle(){if(busy||interactive.busy()||background.busy())return;const w=idleWaiters;idleWaiters=[];w.forEach(f=>f());}

/* ------------------------------------------------------------------ views */
function cssVar(n,f){return getComputedStyle(document.documentElement).getPropertyValue(n).trim()||f;}
function drawView(){
 const visible=window.SimonlationStudio?.current()==='impedance';
 const showField=state.view==='field';
 $('fieldCanvas').hidden=!showField;$('impSvg').toggleAttribute('hidden',showField);$('fieldLegend').hidden=!showField;
 $('viewNote').textContent=showField?t('viewNoteField'):t('viewNoteSchem');
 if(!visible)return;
 if(!showField){drawSketch();return;}
 const {r,source}=currentResult();
 if(source!=='field'||!r.fields){if(!busy){const c=$('fieldCanvas').getContext('2d');c&&c.clearRect(0,0,$('fieldCanvas').width,$('fieldCanvas').height);}$('fieldLegend').innerHTML='';return;}
 const stage=$('fieldStage'),w=Math.max(260,stage.clientWidth);
 const labels=[];
 for(const d of r.xs.dielectrics){const full=d.x0<=r.xs.domain.x0+1e-9&&d.x1>=r.xs.domain.x1-1e-9;if(!full||/resin fill/.test(d.name||''))continue;
  labels.push({y0:d.y0,y1:d.y1,text:`${(d.material&&d.material!=='x'?d.material:d.name)} · εr ${fmt(d.er,2)}`});}
 const top=Math.max(...r.xs.dielectrics.map(d=>d.y1),r.copperThicknessMM);if(r.hAboveMM==null)labels.push({y0:top,y1:r.xs.domain.y1,text:t('air')});
 const bot=Math.min(...r.xs.dielectrics.map(d=>d.y0),0);if(r.hBelowMM==null)labels.push({y0:r.xs.domain.y0,y1:bot,text:t('air')});
 view=FV.render($('fieldCanvas'),r,{mode:paired()?state.fieldMode:'single',quantity:state.fieldQty,lines:state.fieldLines,iso:state.fieldIso,theme:theme(),width:w,lang:de()?'de':'en',layerLabels:labels,maxHeight:Math.max(300,Math.min(560,innerHeight*.58))});
 renderLegend(view);
}
function renderLegend(v){if(!v||!v.scale){$('fieldLegend').innerHTML='';return;}
 const s=v.scale,grad=`linear-gradient(90deg,${s.ramp.join(',')})`;
 const lab=s.log?`${fmtSig(s.min,2)} … ${fmtSig(s.max,2)} ${s.unit}`:`${fmt(s.min,0)} V … ${s.max>0?'+':''}${fmt(s.max,0)} V`;
 $('fieldLegend').innerHTML=`<span class="st-legend-title">${safe(s.log?t('legendE'):t('legendPhi'))}</span><span class="st-legend-bar" style="background:${grad}"></span><span class="st-legend-range">${safe(lab)}</span>`;}
function drawSketch(){
 // Schematic sketch (not to scale) with click-to-edit labels.
 const svg=$('impSvg'),m=meta;if(!m){svg.innerHTML='';return;}
 const ink=cssVar('--sl-text','#24302e'),muted=cssVar('--sl-muted','#56645e'),bg=cssVar('--sl-bg-2','#ece8dd'),line=cssVar('--sl-line','#d6dacf');
 const diel=theme()==='dark'?'#2E5248':'#9FB8A8',maskC=theme()==='dark'?'#3F6B4F':'#7FA58E',cu='#D9A262',cuEdge='#9A6A33';
 const W=620,H=310,mid=310,diff=paired(),cop=state.coplanar;
 const tw=Math.max(46,Math.min(110,60*Math.sqrt(state.widthMM/.2))),gap=diff?Math.max(34,Math.min(100,48*Math.sqrt(state.spacingMM/.18))):0,ggap=cop?Math.max(26,Math.min(80,40*Math.sqrt(state.groundGapMM/.2))):0;
 const strip=m.hAboveMM!=null&&m.hBelowMM!=null,topRef=m.hAboveMM!=null,botRef=m.hBelowMM!=null;
 const yTrace=strip?150:(topRef?118:150),th=10;
 const yTopPlane=topRef?52:null,yBotPlane=botRef?250:null;
 const x1=diff?mid-gap/2-tw:mid-tw/2,x2=diff?mid+gap/2:null;
 let o=`<rect width="${W}" height="${H}" fill="${bg}"/>`;
 const dTop=topRef?yTopPlane+8:(m.structure==='microstrip'?yTrace+th:yTrace-46),dBot=botRef?yBotPlane:(m.structure==='microstrip'?yTrace:yTrace+th+46);
 const top=m.structure==='microstrip'&&!topRef?yTrace+th:dTop,bottom=m.structure==='microstrip'&&!botRef?yTrace:dBot;
 o+=`<rect x="36" y="${Math.min(top,bottom)}" width="548" height="${Math.abs(bottom-top)}" fill="${diel}" opacity=".85"/>`;
 if(m.structure==='microstrip'&&m.maskMM>0){const yy=topRef?yTrace+th:yTrace-5;o+=`<rect x="36" y="${botRef?yTrace-5:yTrace+th}" width="548" height="5" fill="${maskC}" opacity=".8"/>`;void yy;}
 const bar=(x,y,w,h)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="${cu}" stroke="${cuEdge}" stroke-width=".8"/>`;
 if(topRef)o+=bar(36,yTopPlane,548,8);if(botRef)o+=bar(36,yBotPlane,548,8);
 const ed=(field,label,x,y)=>`<g data-edit="${field}" role="button" tabindex="0" class="imp-label-action" aria-label="${safe(label)} ${t('edit')}"><rect x="${x-72}" y="${y-17}" width="144" height="26" rx="6" fill="${cssVar('--sl-panel','#fffefa')}" stroke="${line}"/><text x="${x}" y="${y+1}" font-size="13" font-weight="600" fill="${ink}" text-anchor="middle" font-family="var(--sl-font-mono)">${safe(label)} ✎</text></g>`;
 o+=`<g data-edit="impWidth">${bar(x1,yTrace,tw,th)}</g>`;if(diff)o+=`<g data-edit="impWidth">${bar(x2,yTrace,tw,th)}</g>`;
 if(cop){const gl=x1-ggap,gr=(diff?x2+tw:x1+tw)+ggap;o+=bar(36,yTrace,Math.max(4,gl-36),th)+bar(gr,yTrace,Math.max(4,584-gr),th);
  o+=`<path d="M${gl} ${yTrace+th+6}H${x1}" stroke="${ink}" stroke-width="1.2"/>`+ed('impGround',`G = ${fmt(state.groundGapMM,3)} mm`,Math.max(110,gl-10),yTrace+th+36);}
 o+=`<path d="M${x1} ${yTrace-8}v-6h${tw}v6" stroke="${ink}" stroke-width="1.2" fill="none"/>`+ed('impWidth',`W = ${fmt(state.widthMM,3)} mm`,x1+tw/2,yTrace-30);
 if(diff)o+=`<path d="M${x1+tw} ${yTrace+th/2}H${x2}" stroke="${ink}" stroke-dasharray="4 3" stroke-width="1.4"/>`+ed('impGap',`S = ${fmt(state.spacingMM,3)} mm`,mid,yTrace+th+(cop?70:36));
 const hTxt=[m.hAboveMM!=null?fmt(m.hAboveMM,3):null,m.hBelowMM!=null?fmt(m.hBelowMM,3):null].filter(Boolean).join(' + ');
 o+=ed('impH',`H = ${hTxt} mm`,500,botRef?yBotPlane-22:yTopPlane+34);
 o+=`<text x="36" y="24" font-size="11" letter-spacing=".8" fill="${muted}" font-family="var(--sl-font-mono)">${safe(((t('structure')||{})[m.structure]||'').toUpperCase())}${cop?' · GCPW':''} · ${de()?'SKIZZE':'SKETCH'}</text>`;
 svg.innerHTML=o;
}

/* ------------------------------------------------------------- tolerances */
let tolTimer=null;
function renderTolInputs(){
 for(const k of ['w','s','g','h','t','er']){setValue('impTol'+k.toUpperCase(),state.tolerances[k]);if(k!=='er')$('impUnit'+k.toUpperCase()).value=state.toleranceUnits[k];}
 $('impTolSField').hidden=!paired();$('impTolGField').hidden=!state.coplanar;
 if(window.SimonlationStudio?.current()==='tolerance')scheduleTolerance();
}
const tolLimits=()=>Object.fromEntries(['w','s','g','h','t','er'].map(k=>[k,{value:Number(state.tolerances[k]),unit:k==='er'?'percent':state.toleranceUnits[k]}]));
function scheduleTolerance(force=false){
 const key=JSON.stringify([fieldInput(),tolLimits()]);if(!force&&key===tolKey&&tol)return renderTol();
 const nominal=field&&field.ok&&fieldKey===solveKey()&&state.quality==='normal'?{...field,fields:undefined,xs:undefined}:null;
 clearTimeout(tolTimer);tolTimer=setTimeout(()=>{tolTimer=null;
  $('tolStatus').textContent=t('tolRunning');const t0=performance.now();
  background.run({latest:true,msg:{op:'tolerance',input:fieldInput(),limits:tolLimits(),opts:nominal?{nominal}:{}},cb:res=>{
   tol=res.ok?res.result:{ok:false,error:res.error};tolKey=key;tol._ms=Math.round(performance.now()-t0);renderTol();resolveIdle();}});
 },400);
}
function renderTol(){
 if(!tol)return;
 if(!tol.ok){['impTolNominal','impTolMin','impTolMax','tolRss'].forEach(id=>$(id).textContent='—');$('impSensitivity').innerHTML='';$('tolStatus').textContent=tr(tol.error);$('impTolBar').classList.add('imp-muted');return;}
 $('impTolNominal').textContent=fmt(tol.nominal,2)+' Ω';$('impTolMin').textContent=fmt(tol.min,2)+' Ω';$('impTolMax').textContent=fmt(tol.max,2)+' Ω';$('tolRss').textContent=fmt(tol.rssOhm,2)+' Ω';
 const pos=100*(tol.nominal-tol.min)/Math.max(1e-9,tol.max-tol.min);$('impTolIndicator').style.left=`${Math.max(1,Math.min(99,pos))}%`;$('impTolBar').classList.remove('imp-muted');
 const big=Math.max(...tol.sensitivities.map(s=>s.impactOhms),1e-9);
 const name=k=>({w:'W',s:'S',g:'G',h:'H',t:'T',er:'Dk'})[k]||k;
 $('impSensitivity').innerHTML=tol.sensitivities.map(s=>`<div class="sensitivity-row"><span>${name(s.key)}</span><div class="sensitivity-track"><i style="width:${100*s.impactOhms/big}%"></i></div><strong>${s.deltaPlus>=0?'+':''}${fmt(s.deltaPlus,2)} / ${s.deltaMinus>=0?'+':''}${fmt(s.deltaMinus,2)} Ω</strong></div>`).join('');
 $('tolStatus').textContent=t('tolDone')(tol.evaluations,(tol._ms/1000).toFixed(1).replace('.',de()?',':'.')+' s');
}

/* --------------------------------------------------------------- via fence */
function drawVia(v){
 const svg=$('viaSvg');if(!svg)return;
 const W=620,H=260,ink=cssVar('--sl-text','#24302e'),muted=cssVar('--sl-muted','#56645e'),grid=cssVar('--sl-line','#d6dacf'),accent=cssVar('--sl-accent-text','#a3432a'),bg=cssVar('--sl-bg-2','#ece8dd');
 let out=`<rect width="${W}" height="${H}" rx="8" fill="${bg}"/><defs><pattern id="viaGrid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="${grid}" stroke-width=".6"/></pattern><marker id="vArr" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" fill="${ink}"/></marker><marker id="vArrA" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" fill="${accent}"/></marker></defs><rect width="${W}" height="${H}" fill="url(#viaGrid)"/>`;
 const placement=state.via.placement,w=state.widthMM,sp=paired()?state.spacingMM:0,span=paired()?2*w+sp:w;
 if(!v?.ok){out+=`<text x="${W/2}" y="${H/2}" text-anchor="middle" fill="${ink}" font-size="13">${de()?'Via Fence ausgeschaltet':'Via fence disabled'}</text>`;svg.innerHTML=out;return;}
 const pad=v.padMM,drill=v.drillMM,edge=v.edgeClearanceMM,pitch=v.actualPitchMM;
 const sides=placement==='both'?['t','b']:placement==='left'?['t']:['b'];
 const halfT=span/2+edge+pad,usableW=W-190,usableH=H-96,scT=usableH/(2*halfT);
 const shown=Math.max(4,Math.min(12,Math.floor(usableW/(pitch*scT))+1)),lenMM=(shown-1)*pitch+pad,sc=Math.min(scT,usableW/lenMM);
 const cy=(H-30)/2+4,Y=mm=>cy+mm*sc,x0=40+pad*sc/2+(usableW-lenMM*sc)/2,traceL=24,traceR=W-150;
 const traces=paired()?[[-span/2,-span/2+w],[span/2-w,span/2]]:[[-w/2,w/2]];
 for(const [a,b] of traces)out+=`<rect x="${traceL}" y="${Y(a).toFixed(1)}" width="${traceR-traceL}" height="${Math.max(1.5,(b-a)*sc).toFixed(1)}" rx="2" fill="#D9A262"/>`;
 const rowY={t:-(span/2+edge+pad/2),b:span/2+edge+pad/2};
 for(const side of sides){const y=Y(rowY[side]);
  out+=`<rect x="${traceL}" y="${(y-pad*sc/2-3).toFixed(1)}" width="${traceR-traceL}" height="${(pad*sc+6).toFixed(1)}" fill="#5E8C3A" opacity=".18" rx="3"/>`;
  for(let i=0;i<shown;i++){const x=x0+i*pitch*sc;out+=`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(pad*sc/2).toFixed(1)}" fill="#D5A064" stroke="#9A6A33" stroke-width="1"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(drill*sc/2).toFixed(1)}" fill="${bg}"/>`;}
 }
 const s0=sides[0],ry=Y(rowY[s0]),dir=s0==='t'?-1:1,dimY=ry+dir*(pad*sc/2+18),xa=x0,xb=x0+pitch*sc;
 out+=`<path d="M${xa} ${ry}V${dimY+dir*4}M${xb} ${ry}V${dimY+dir*4}" stroke="${muted}" stroke-width=".8" stroke-dasharray="2 2"/><path d="M${xa} ${dimY}H${xb}" stroke="${ink}" stroke-width="1.2" marker-start="url(#vArr)" marker-end="url(#vArr)"/><text x="${(xa+xb)/2}" y="${dimY+(dir<0?-7:15)}" text-anchor="middle" font-size="12" font-weight="700" fill="${ink}">P = ${fmt(pitch,2)} mm</text>`;
 const sE=sides.at(-1),edgeTrace=sE==='b'?span/2:-span/2,edgePad=sE==='b'?span/2+edge:-(span/2+edge),dx=traceR+16;
 out+=`<path d="M${traceR} ${Y(edgeTrace)}H${dx+5}M${traceR} ${Y(edgePad)}H${dx+5}" stroke="${muted}" stroke-width=".8" stroke-dasharray="2 2"/><path d="M${dx} ${Y(edgeTrace)}V${Y(edgePad)}" stroke="${accent}" stroke-width="1.2" marker-start="url(#vArrA)" marker-end="url(#vArrA)"/><text x="${dx+10}" y="${(Y(edgeTrace)+Y(edgePad))/2+4}" font-size="11.5" font-weight="700" fill="${accent}">${fmt(edge,2)} mm</text>`;
 out+=`<text x="${dx+10}" y="${(Y(edgeTrace)+Y(edgePad))/2+19}" font-size="10.5" fill="${muted}">${de()?'Kante → Pad':'edge → pad'}</text><text x="${W-14}" y="${Y(rowY[sides[0]])+4}" text-anchor="end" font-size="11" fill="${muted}">Ø ${fmt(pad,2)} / ${fmt(drill,2)} mm</text>`;
 out+=`<text x="14" y="${H-12}" font-size="11" fill="${muted}">${de()?'Ausschnitt, maßstäblich (X = Y)':'Cut-out, true scale (X = Y)'}</text><text x="${W-14}" y="${H-12}" text-anchor="end" font-size="11" fill="${ink}">${de()?'Zaun':'Fence'} ${fmt(state.via.lengthMM,1)} mm · ${v.totalVias} Vias</text>`;
 svg.innerHTML=out;
}
const VIA_CHECKS={de:{'annular ring':'Restring','edge clearance':'Abstand Leiterbahn – Pad','via pad separation':'Abstand Pad – Pad','λg/10 pitch':'Pitch ≤ λg/10','λg/20 conservative':'Pitch ≤ λg/20 (konservativ)'},en:{'annular ring':'Annular ring','edge clearance':'Trace-to-pad clearance','via pad separation':'Pad-to-pad gap','λg/10 pitch':'Pitch ≤ λg/10','λg/20 conservative':'Pitch ≤ λg/20 (conservative)'}};
function viaCheck(c){const name=VIA_CHECKS[de()?'de':'en'][c.name]||c.name;const detail=String(c.detail).replace(/(\d+\.\d+)/g,m=>fmt(Number(m),3)).replace(' vs min ',de()?' · Soll ≥ ':' · min ').replace(' vs max ',de()?' · Soll ≤ ':' · max ');
 const soft=!c.pass&&c.name.startsWith('λg/20');return `<span class="${c.pass?'pass':soft?'warn':'fail'}">${c.pass?'✓':soft?'△':'!'} ${safe(name)} <small>${safe(detail)}</small></span>`;}
function renderVia(){
 const labels={none:tv('viaOff'),left:tv('viaOnlyLeft'),right:tv('viaOnlyRight'),both:tv('viaBoth')};
 for(const opt of $('viaPlacement').options)opt.textContent=labels[opt.value];$('viaPlacement').value=state.via.placement;
 for(const [id,key] of VIA_FIELDS)setValue(id,state.via[key]);
 const rows=state.via.placement==='both'?2:1;
 if(state.via.placement==='none'){lastVia=null;drawVia(null);$('viaResults').innerHTML='';$('viaWarnings').textContent=tv('viaDisabled');$('viaAutoPitch').disabled=true;$('viaExport').disabled=true;return;}
 const refs=E.findRefs(project(),state.signalId);
 const nearby=[...(refs.top?.dielectrics||[]),...(refs.bottom?.dielectrics||[])].map(x=>Number(x.epsilonR)).filter(Number.isFinite);
 const effective=nearby.length?Math.max(...nearby):4.2;
 lastVia=V.calculate({...state.via,epsilonEff:effective,rows});drawVia(lastVia);
 $('viaAutoPitch').disabled=!lastVia.ok;$('viaExport').disabled=!lastVia.ok;
 if(lastVia.ok){
  const html=[[de()?'Dk Substrat':'Substrate Dk',fmt(effective,2)],['λg',fmt(lastVia.guidedWavelengthMM,2)+' mm'],['λg/10',fmt(lastVia.max10MM,2)+' mm'],['λg/20',fmt(lastVia.max20MM,2)+' mm'],[de()?'Effektiver Pitch':'Actual pitch',fmt(lastVia.actualPitchMM,2)+' mm'],[de()?'Vias gesamt':'Total vias',String(lastVia.totalVias)]];
  $('viaResults').innerHTML=html.map(([a,b])=>`<div><small>${safe(a)}</small><strong>${safe(b)}</strong></div>`).join('');
  $('viaWarnings').innerHTML=`<p>${safe(de()?'Pitch mit größtem benachbartem Substrat-Dk ('+fmt(effective,2)+') berechnet, nicht mit εeff der Leitung.':'Pitch uses the largest adjacent substrate Dk ('+fmt(effective,2)+'), not the trace εeff.')}</p><div class="via-check-grid">${lastVia.checks.map(viaCheck).join('')}</div><p>${safe(de()?'Keine Impedanzkorrektur durch Vias. Für den Einfluss nahe liegender Masse die Option „Koplanare Masse“ im Tab Impedanz nutzen.':'No impedance correction from vias. For the effect of nearby ground use “Coplanar ground” in the impedance tab.')}</p>`;
 }else{$('viaResults').innerHTML='';$('viaWarnings').textContent=tr(lastVia.error);}
}
const VIA_FIELDS=[['viaFrequency','frequencyGHz'],['viaPitch','pitchMM'],['viaPad','padMM'],['viaDrill','drillMM'],['viaEdge','edgeClearanceMM'],['viaLength','lengthMM'],['viaMinTrace','minTraceClearanceMM'],['viaMinRing','minAnnularMM'],['viaMinGap','minViaGapMM']];

/* ---------------------------------------------------------------- export */
function download(content,name,type='application/json'){const blob=content instanceof Blob?content:new Blob([JSON.stringify(content,null,2)],{type});const u=URL.createObjectURL(blob);const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);}
function stripFields(r){if(!r)return r;const {fields,xs,...rest}=r;return {...rest,crossSection:xs};}
function resultDocument(){
 const {r,source}=currentResult();
 return {schema:'com.simonlation.impedance-result',version:3,appVersion:APP_VERSION,generatedAt:new Date().toISOString(),units:{length:'mm',impedance:'ohm',delay:'ps/mm',capacitance:'F/m',inductance:'H/m'},
  input:{signalId:state.signalId,kind:state.kind,coplanar:state.coplanar,widthMM:state.widthMM,spacingMM:paired()?state.spacingMM:null,groundGapMM:state.coplanar?state.groundGapMM:null,quality:state.quality},
  source,result:source==='field'?stripFields(r):r,quickFormula:analytic&&analytic.ok?analytic:null,tolerance:tol&&tol.ok?tol:null,viaFence:lastVia,stackup:project(),
  limits:'Quasi-static 2D field solution; rectangular conductors; no losses, roughness or dispersion. Not a fabrication specification without manufacturer confirmation.'};}
function exportResult(){if(currentResult().source!=='field')return;download(resultDocument(),'simonlation-impedance.json');}

/* ---------------------------------------------------------------- events */
function numberInput(id,cb,opts={}){const el=$(id);
 el.addEventListener('input',()=>{const v=Number(el.value);if(el.value.trim()===''||!Number.isFinite(v))return;if(opts.min!=null&&v<opts.min)return;cb(v);render();});
 el.addEventListener('change',render);el.addEventListener('keydown',e=>{if(e.key==='Enter')e.target.blur();});}
numberInput('impWidth',v=>state.widthMM=v,{min:.01});numberInput('impGap',v=>state.spacingMM=v,{min:.01});numberInput('impGround',v=>state.groundGapMM=v,{min:.01});numberInput('impTarget',v=>state.target=v,{min:1});
$('impSignal').addEventListener('change',()=>{state.signalId=$('impSignal').value;render();});
document.querySelectorAll('[data-kind]').forEach(b=>b.addEventListener('click',()=>{if(state.kind===b.dataset.kind)return;state.kind=b.dataset.kind;state.target=paired()?100:50;render();}));
$('impCoplanar').addEventListener('change',e=>{state.coplanar=e.target.checked;render();});
document.querySelectorAll('[data-quality]').forEach(b=>b.addEventListener('click',()=>{state.quality=b.dataset.quality;render();}));
document.querySelectorAll('[data-imp-view]').forEach(b=>b.addEventListener('click',()=>{state.view=b.dataset.impView;render();}));
document.querySelectorAll('[data-field-mode]').forEach(b=>b.addEventListener('click',()=>{state.fieldMode=b.dataset.fieldMode;render();}));
document.querySelectorAll('[data-field-qty]').forEach(b=>b.addEventListener('click',()=>{state.fieldQty=b.dataset.fieldQty;render();}));
$('fieldLines').addEventListener('change',e=>{state.fieldLines=e.target.checked;render();});$('fieldIso').addEventListener('change',e=>{state.fieldIso=e.target.checked;render();});
$('impVary').addEventListener('change',()=>{state.vary=$('impVary').value;save();});
$('impSolveBtn').addEventListener('click',()=>{
 const t0=performance.now();$('impSolveStatus').textContent=t('solveRun');$('impSolveBtn').disabled=true;
 background.run({msg:{op:'solveTarget',input:fieldInput(),target:state.target,opts:{vary:state.vary,quality:state.quality}},cb:res=>{
  $('impSolveBtn').disabled=false;
  if(!res.ok||!res.result.ok){$('impSolveStatus').textContent=tr(res.ok?res.result.error:res.error);resolveIdle();return;}
  const s=res.result;state.widthMM=+s.widthMM.toFixed(5);if(paired())state.spacingMM=+s.spacingMM.toFixed(5);if(state.coplanar)state.groundGapMM=+s.groundGapMM.toFixed(5);
  const solved=s.result;
  const label=state.vary==='spacing'?`S = ${fmt(state.spacingMM,4)} mm`:state.vary==='groundGap'?`G = ${fmt(state.groundGapMM,4)} mm`:state.vary==='ratio'?`W = ${fmt(state.widthMM,4)} · S = ${fmt(state.spacingMM,4)} mm`:`W = ${fmt(state.widthMM,4)} mm`;
  $('impSolveStatus').textContent=t('solveDone')(label,fmt(primary(solved),2)+' Ω',s.evaluations,((performance.now()-t0)/1000).toFixed(1).replace('.',de()?',':'.')+' s');
  render();resolveIdle();}});
});
$('impExportBtn').addEventListener('click',exportResult);
$('fieldPngBtn').addEventListener('click',()=>{const c=$('fieldCanvas');if(!c.width)return;c.toBlob(b=>b&&download(b,'simonlation-field.png','image/png'));});
// pointer probe on the field
$('fieldCanvas').addEventListener('pointermove',e=>{const rect=e.target.getBoundingClientRect(),p=FV.probe(view,e.clientX-rect.left,e.clientY-rect.top),box=$('fieldProbe');
 if(!p||p.inConductor){box.hidden=true;return;}
 box.hidden=false;box.textContent=t('probe')({x:fmt(p.xMM,3),y:fmt(p.yMM,3),e:fmtSig(p.eVPerMM,3),phi:fmt(p.phi,3),er:fmt(p.er,2)});});
$('fieldCanvas').addEventListener('pointerleave',()=>{$('fieldProbe').hidden=true;});
// tolerance inputs
for(const k of ['w','s','g','h','t','er']){
 numberInput('impTol'+k.toUpperCase(),v=>state.tolerances[k]=v,{min:0});
 if(k!=='er')$('impUnit'+k.toUpperCase()).addEventListener('change',()=>{state.toleranceUnits[k]=$('impUnit'+k.toUpperCase()).value;state.tolerances[k]=state.toleranceUnits[k]==='um'?10:10;render();});}
$('tolRunBtn').addEventListener('click',()=>scheduleTolerance(true));
// via fence
for(const [id,key] of VIA_FIELDS)numberInput(id,v=>state.via[key]=v,{min:0});
$('viaPlacement').addEventListener('change',()=>{state.via.placement=$('viaPlacement').value;render();});
$('viaAutoPitch').addEventListener('click',()=>{if(!lastVia?.ok)return;state.via.pitchMM=Number(lastVia.max20MM.toFixed(3));render();});
$('viaExport').addEventListener('click',()=>{if(!lastVia?.ok)return;download({schema:'com.simonlation.via-fence',version:1,appVersion:APP_VERSION,layout:state.via,transmissionLine:{kind:state.kind,widthMM:state.widthMM,spacingMM:state.spacingMM},result:lastVia,stackup:project()},'simonlation-via-fence.json');});
// sketch: click-to-edit
function editLabel(id,point){
 if(id==='impH'){const refs=E.findRefs(project(),state.signalId);const d=[...(refs.bottom?.dielectrics||[]),...(refs.top?.dielectrics||[])];
  if(d.length){window.SimonlationStackup.selectLayer(d[0].id);const insp=$('inspThickness');if(insp){insp.focus();insp.select();insp.scrollIntoView({behavior:'smooth',block:'nearest'});}}return;}
 $('impFloatingEditor')?.remove();
 const area=$('fieldStage'),rect=area.getBoundingClientRect(),popup=document.createElement('div');popup.id='impFloatingEditor';popup.className='imp-floating-editor';
 popup.style.left=Math.max(6,Math.min(rect.width-177,(point?.clientX||rect.left+rect.width/2)-rect.left-78))+'px';
 popup.style.top=Math.max(8,Math.min(rect.height-56,(point?.clientY||rect.top+rect.height/2)-rect.top+9))+'px';
 const field=id==='impGap'?'spacingMM':id==='impGround'?'groundGapMM':'widthMM',label=field==='widthMM'?'W':field==='spacingMM'?'S':'G';
 popup.innerHTML=`<label>${label} · mm</label><div><input type="number" min="0.01" max="10" step="0.005" value="${state[field]}"><button type="button" aria-label="OK">✓</button></div>`;
 area.appendChild(popup);const inp=popup.querySelector('input');
 const commit=()=>{const x=Number(inp.value);if(Number.isFinite(x)&&x>=.01&&x<=10){state[field]=x;popup.remove();render();}else inp.focus();};
 popup.querySelector('button').addEventListener('click',commit);inp.addEventListener('keydown',e=>{if(e.key==='Enter')commit();if(e.key==='Escape')popup.remove();e.stopPropagation();});inp.focus();inp.select();
}
$('impSvg').addEventListener('click',e=>{const l=e.target.closest('[data-edit]');if(l)editLabel(l.dataset.edit,e);});
$('impSvg').addEventListener('keydown',e=>{if(e.key!=='Enter'&&e.key!==' ')return;const l=e.target.closest('[data-edit]');if(l){e.preventDefault();editLabel(l.dataset.edit);}});
document.addEventListener('pointerdown',e=>{if(e.target.closest('#impFloatingEditor')||e.target.closest('#impSvg [data-edit]'))return;$('impFloatingEditor')?.remove();},true);
window.addEventListener('simonlation:stackup-change',render);
window.addEventListener('simonlation:tab',e=>{if(e.detail.id==='impedance')drawView();if(e.detail.id==='tolerance')scheduleTolerance();if(e.detail.id==='via')renderVia();});
let rz=null;if('ResizeObserver' in window)new ResizeObserver(()=>{clearTimeout(rz);rz=setTimeout(drawView,80);}).observe($('fieldStage'));
new MutationObserver(()=>drawView()).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});

render();
window.SimonlationImpedanceUI=Object.freeze({
 VERSION:APP_VERSION,
 snapshot:()=>structuredClone(state),
 /** current primary result (field solver if ready, otherwise quick formula) */
 result:()=>currentResult().r,source:()=>currentResult().source,
 field:()=>field,analytic:()=>analytic,tolerance:()=>tol,viaFence:()=>lastVia,structure:()=>meta,
 /** set({kind:'diff', widthMM:.12, …}) updates inputs and recalculates */
 set:(patch)=>{const allowed=['signalId','kind','coplanar','widthMM','spacingMM','groundGapMM','target','vary','quality','view','fieldMode','fieldQty','fieldLines','fieldIso'];
  for(const [k,v] of Object.entries(patch||{}))if(allowed.includes(k))state[k]=v;render();},
 /** resolves when no solver job is running */
 whenIdle:()=>new Promise(res=>{const check=()=>{if(!busy&&!interactive.busy()&&!background.busy()&&!solveTimer&&!tolTimer)res();else setTimeout(check,60);};check();}),
 document:resultDocument,exportResult});
})();
