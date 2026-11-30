// 2D field solver: checks against exact solutions and established closed forms.
// Run: node tests/field_solver_test.js
const assert=require('assert');
require('../field-solver.js');require('../impedance-engine.js');
const F=globalThis.SimonlationFieldSolver,E=globalThis.SimonlationImpedance;
const L=(id,type,t,er=1,role='',tand=.02)=>({id,type,name:id,thicknessMM:t,epsilonR:er,lossTangent:tand,role,material:'x',locked:false});
const strip=(h1,h2,T,er,er2)=>({maskEnabled:false,layers:[L('g1','copper',.035,1,'ground'),L('d1','prepreg',h1,er),L('s','copper',T,1,'signal'),L('d2','core',h2,er2||er),L('g2','copper',.035,1,'ground')]});
const micro=(h,T,er,mask=0,mer=3.3)=>({maskEnabled:!!mask,layers:[...(mask?[L('m','soldermask',mask,mer)]:[]),L('s','copper',T,1,'signal'),L('d','prepreg',h,er),L('g','copper',.035,1,'ground'),L('c','core',1,er),L('b','copper',.035,1,'ground')]});
// complete elliptic integral K(k) via AGM (exact to machine precision)
const K=k=>{let a=1,b=Math.sqrt(1-k*k);for(let i=0;i<60;i++){const a2=(a+b)/2;b=Math.sqrt(a*b);a=a2;}return Math.PI/(2*a);};
const Kp=k=>K(Math.sqrt(1-k*k));
const rel=(a,b)=>Math.abs(a-b)/b;
let n=0;const near=(a,b,tol,msg)=>{n++;assert.ok(rel(a,b)<=tol,`${msg}: ${a.toFixed(3)} vs ${b.toFixed(3)} (${(100*(a-b)/b).toFixed(2)} %, limit ${(tol*100).toFixed(1)} %)`);};

// 1) Exact: zero-thickness symmetric stripline, Z·√εr = 30π·K(k)/K(k'), k = sech(πW/2b)
for(const w of [.1,.2,.4]){const b=.4,k=1/Math.cosh(Math.PI*w/(2*b));
 const r=F.calculate({stackup:strip(.2,.2,0,4.2),signalId:'s',kind:'single',widthMM:w},{fields:false});
 near(r.z0,30*Math.PI/Math.sqrt(4.2)*K(k)/Kp(k),.008,`stripline t=0 W=${w}`);}
// 2) Exact: zero-thickness edge-coupled stripline (Cohn), Z·√εr = 30π·K(k')/K(k)
for(const [w,s] of [[.1,.1],[.15,.25],[.1,.4]]){const b=.4,a=Math.PI*w/(2*b),c=Math.PI*(w+s)/(2*b);
 const z=k=>30*Math.PI/Math.sqrt(4.2)*Kp(k)/K(k);
 const r=F.calculate({stackup:strip(.2,.2,0,4.2),signalId:'s',kind:'diff',widthMM:w,spacingMM:s},{fields:false});
 near(r.zOdd,z(Math.tanh(a)/Math.tanh(c)),.008,`coupled stripline t=0 odd W=${w} S=${s}`);
 near(r.zEven,z(Math.tanh(a)*Math.tanh(c)),.008,`coupled stripline t=0 even W=${w} S=${s}`);
 near(r.zDiff,2*r.zOdd,1e-12,'Zdiff = 2·Zodd');}
// 3) Zero-thickness microstrip vs Hammerstad–Jensen (stated accuracy 0.01 % Z_air, 0.2 % εeff)
for(const [w,h] of [[.1,.18],[.3,.18],[1,.2],[3,1.53]]){const ex=E.hammerstad(w,h,0,4.2);
 const r=F.calculate({stackup:micro(h,0,4.2),signalId:'s',kind:'single',widthMM:w},{fields:false});
 near(r.z0,ex.z0,.01,`microstrip t=0 W=${w} H=${h} Z0`);near(r.epsEff,ex.epsEff,.005,`microstrip t=0 W=${w} εeff`);}
// 4) Finite thickness: Wheeler stripline and Hammerstad–Jensen microstrip (both ≈1 % closed forms)
for(const [w,h,t] of [[.15,.2,.018],[.3,.2,.018],[.15,.2,.035]]){
 const r=F.calculate({stackup:strip(h,h,t,4.2),signalId:'s',kind:'single',widthMM:w},{fields:false});
 near(r.z0,E.stripline(w,h,h,t,4.2).z0,.01,`stripline Wheeler W=${w} T=${t}`);}
{const r=F.calculate({stackup:micro(.18,.035,4.2),signalId:'s',kind:'single',widthMM:.25},{fields:false});
 near(r.z0,E.hammerstad(.25,.18,.035,4.2).z0,.01,'microstrip H-J W=0.25 T=35 µm');}
// 5) Thick coupled stripline: even mode vs Cohn thick-strip formula (W/b ≥ 0.35); odd mode is
//    known to be underestimated by Cohn's capacitance at S/t < 5, so only the even mode is pinned to 1.5 %.
{const W=.25,S=.15,h=.15,t=.035,b=2*h+t,th=Math.PI*S/(2*b);
 const Cf=2*Math.log((2*b-t)/(b-t))-(t/b)*Math.log(t*(2*b-t)/((b-t)**2)),Ae=1+Math.log(1+Math.tanh(th))/Math.LN2;
 const even=30*Math.PI*(b-t)/(Math.sqrt(4.2)*(W+b*Cf*Ae/(2*Math.PI)));
 const r=F.calculate({stackup:strip(h,h,t,4.2),signalId:'s',kind:'diff',widthMM:W,spacingMM:S},{fields:false});
 near(r.zEven,even,.015,'thick coupled stripline even mode (Cohn)');
 assert.ok(r.zOdd<r.zEven,'odd < even');n++;}
// 6) Physics / structure checks
{const base=F.calculate({stackup:micro(.18,.035,4.2),signalId:'s',kind:'single',widthMM:.25},{fields:false});
 const mask=F.calculate({stackup:micro(.18,.035,4.2,.025,3.5),signalId:'s',kind:'single',widthMM:.25},{fields:false});
 assert.ok(mask.z0<base.z0&&mask.z0>base.z0*.9,'solder mask lowers microstrip Z by a few percent');
 assert.ok(mask.epsEff>base.epsEff,'solder mask raises εeff');n+=2;
 const cpw=F.calculate({stackup:micro(.18,.035,4.2),signalId:'s',kind:'single',coplanar:true,widthMM:.25,groundGapMM:.15},{fields:false});
 assert.ok(cpw.z0<base.z0,'coplanar ground lowers Z');n++;
 const far=F.calculate({stackup:micro(.18,.035,4.2),signalId:'s',kind:'single',coplanar:true,widthMM:.25,groundGapMM:3},{fields:false});
 near(far.z0,base.z0,.01,'GCPW with a very wide gap approaches microstrip');
 assert.equal(base.structure,'microstrip');n++;
 const asym=F.calculate({stackup:strip(.1,.3,.035,4.2),signalId:'s',kind:'single',widthMM:.12},{fields:false});
 assert.equal(asym.structure,'asym-stripline');n++;
 const sym=F.calculate({stackup:strip(.2,.2,.035,4.2),signalId:'s',kind:'single',widthMM:.12},{fields:false});
 assert.equal(sym.structure,'stripline');n++;
 // mixed dielectrics: result lies between the two homogeneous cases
 const lo=F.calculate({stackup:strip(.2,.2,.035,4.3),signalId:'s',kind:'single',widthMM:.15},{fields:false});
 const hi=F.calculate({stackup:strip(.2,.2,.035,3.8),signalId:'s',kind:'single',widthMM:.15},{fields:false});
 const mix=F.calculate({stackup:strip(.2,.2,.035,3.8,4.3),signalId:'s',kind:'single',widthMM:.15},{fields:false});
 assert.ok(mix.z0>lo.z0&&mix.z0<hi.z0,'mixed εr lies between homogeneous cases');n++;
 near(mix.epsEff,(3.8+4.3)/2,.02,'stripline εeff ≈ mean εr for equal heights');
 // effective loss tangent of a homogeneous stripline equals the material tan δ
 assert.ok(Math.abs(sym.tanDeltaEff-.02)<1e-3,'homogeneous stripline tanδeff = tanδ');n++;
 // embedded microstrip: inner layer with a plane on one side only
 const emb={maskEnabled:true,layers:[L('m','soldermask',.01,3.3),L('top','copper',.035,1,'signal'),L('p','prepreg',.1,4),L('s','copper',.035,1,'signal'),L('c','core',.2,4.2),L('g','copper',.035,1,'ground')]};
 const e=F.calculate({stackup:emb,signalId:'s',kind:'single',widthMM:.15},{fields:false});
 assert.equal(e.structure,'embedded-microstrip');assert.ok(e.warnings.some(w=>/etched away/.test(w)),'skipped copper layer is reported');n++;
 assert.ok(e.epsEff>3&&e.epsEff<4.2,'embedded εeff between air-loaded and bulk');n++;
}
// 7) Errors are explicit
{const r=F.calculate({stackup:{layers:[L('s','copper',.035,1,'signal'),L('d','core',1,4.2),L('x','copper',.035,1,'signal')]},signalId:'s',kind:'single',widthMM:.2},{fields:false});
 assert.equal(r.ok,false);n++;}
// 8) Field output and post-processing
{const r=F.calculate({stackup:micro(.18,.035,4.2),signalId:'s',kind:'diff',widthMM:.15,spacingMM:.15},{quality:'fast'});
 assert.ok(r.fields&&r.fields.phi.odd&&r.fields.phi.even,'odd/even potentials returned');
 const lines=F.fieldLines(r.fields,r.fields.phi.odd,{count:20});assert.ok(lines.length>=10&&lines.every(l=>l.length>2),'field lines traced');
 const iso=F.contours(r.fields,r.fields.phi.odd,[-.5,0,.5]);assert.ok(iso.every(c=>c.segments.length>0),'equipotentials found');
 const mag=F.fieldMagnitude(r.fields,r.fields.phi.odd);assert.ok(mag.length===(r.fields.nx-1)*(r.fields.ny-1)&&Math.max(...mag)>0,'|E| per cell');n+=4;}
console.log(`PASS field solver: ${n} checks (exact stripline/coupled stripline, Hammerstad–Jensen, Wheeler, Cohn thick even mode, structure detection, mask, GCPW, mixed εr, fields)`);
