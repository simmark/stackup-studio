/* SIMONLATION · 2D Field Solver 1.0
 * Quasi-static TEM cross-section solver for PCB transmission lines.
 *
 * Method: Laplace equation ∇·(ε∇φ) = 0 on a graded rectilinear grid, finite-volume
 * discretisation (exact flux balance at dielectric interfaces), conductors as Dirichlet
 * nodes, conjugate gradients with incomplete-Cholesky preconditioning.
 * Capacitance per unit length from the discrete Gauss law (charge = net flux out of
 * each conductor). Z = 1 / (c·√(C·C₀)), εeff = C / C₀, with C₀ the same structure in air.
 *
 * Pure JavaScript, no DOM: runs in the browser, in a Web Worker and in Node.
 * Input and output are plain JSON-compatible objects (see docs/API.md).
 *
 * Limits (stated, not hidden): quasi-static (no dispersion, no skin-effect inductance),
 * rectangular conductor edges (no etch trapezoid yet), lossless conductors,
 * frequency-independent εr. tan δ is used only for the energy-weighted effective loss tangent.
 */
(function(root){
'use strict';
const VERSION='1.0.0';
const C_LIGHT=299792458, EPS0=8.8541878128e-12;
const TOL=1e-9;

/* ------------------------------------------------------------------ mesh */
// Size function h(x) = min(hMax, min_k(h_k + g·|x − x_k|)); points are placed so that
// every key coordinate is a grid line and the spacing follows h(x).
function gradedAxis(keys,g,hMax){
 keys=keys.slice().sort((a,b)=>a.x-b.x);
 const merged=[];
 for(const k of keys){const last=merged[merged.length-1];
  if(last&&Math.abs(k.x-last.x)<1e-9){last.h=Math.min(last.h,k.h);}else merged.push({x:k.x,h:k.h});}
 const h=x=>{let m=hMax;for(const k of merged){const v=k.h+g*Math.abs(x-k.x);if(v<m)m=v;}return m;};
 const out=[merged[0].x];
 for(let s=0;s<merged.length-1;s++){
  const a=merged[s].x,b=merged[s+1].x,L=b-a;if(L<=0)continue;
  const N=64,cum=[0];
  for(let i=1;i<=N;i++){const x0=a+L*(i-1)/N,x1=a+L*i/N;cum.push(cum[i-1]+(x1-x0)*(1/h(x0)+4/h((x0+x1)/2)+1/h(x1))/6);}
  const n=Math.max(1,Math.ceil(cum[N]-1e-9));
  for(let m=1;m<n;m++){const target=cum[N]*m/n;let i=1;while(cum[i]<target)i++;
   const f=(target-cum[i-1])/(cum[i]-cum[i-1]);out.push(a+L*(i-1+f)/N);}
  out.push(b);
 }
 return Float64Array.from(out);
}
const nearestIndex=(arr,v)=>{let lo=0,hi=arr.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(arr[m]<=v)lo=m;else hi=m;}return Math.abs(arr[lo]-v)<=Math.abs(arr[hi]-v)?lo:hi;};

// Mesh presets. 'normal' and 'fine' solve on two meshes and extrapolate the capacitances
// (Richardson, first order: the conductor-edge singularity dominates the discretisation error).
const QUALITY={fast:{div:8,g:.15,hMaxRel:.35},normal:{div:16,g:.12,hMaxRel:.25,extrapolate:true},fine:{div:32,g:.09,hMaxRel:.18,extrapolate:true}};
const qualityOf=(q)=>typeof q==='object'?q:(QUALITY[q]||QUALITY.normal);

/* --------------------------------------------------------- problem setup */
// xs (cross-section) = {
//   units:'mm', domain:{x0,x1,y0,y1,boundary:'ground'},
//   dielectrics:[{x0,x1,y0,y1,er,tand,name}]  later entries override earlier ones (background first),
//   conductors:[{id,net,x0,x1,y0,y1,name}]    net 'GND' | 'P' | 'N' (single-ended uses 'P')
// }
function buildMesh(xs,quality){
 const q=qualityOf(quality);
 const signal=xs.conductors.filter(c=>c.net!=='GND');
 const feat=[];
 for(const c of xs.conductors){const w=c.x1-c.x0,t=c.y1-c.y0;if(c.net!=='GND'&&w>TOL)feat.push(w);if(t>TOL)feat.push(t);}
 // gaps between neighbouring conductors at the same height (pair gap, coplanar gap)
 const sorted=xs.conductors.slice().sort((a,b)=>a.x0-b.x0);
 for(let i=0;i<sorted.length;i++)for(let j=0;j<sorted.length;j++){if(i===j)continue;const a=sorted[i],b=sorted[j];
  const overlapY=Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0)>=-TOL;const gap=b.x0-a.x1;if(overlapY&&gap>TOL)feat.push(gap);}
 // vertical distances from signal conductors to the nearest conductor above and below
 for(const s of signal)for(const c of xs.conductors){if(c===s)continue;
  if(c.y0>=s.y1-TOL&&c.y0-s.y1>TOL)feat.push(c.y0-s.y1);if(c.y1<=s.y0+TOL&&s.y0-c.y1>TOL)feat.push(s.y0-c.y1);}
 const minFeat=Math.max(1e-4,Math.min(...feat));
 const hFine=minFeat/q.div;
 const span=Math.max(...signal.map(c=>c.x1))-Math.min(...signal.map(c=>c.x0));
 const hMax=Math.max(hFine*4,q.hMaxRel*Math.max(span,minFeat));
 const kx=[{x:xs.domain.x0,h:hMax},{x:xs.domain.x1,h:hMax}],ky=[{x:xs.domain.y0,h:hMax},{x:xs.domain.y1,h:hMax}];
 for(const c of xs.conductors){
  const local=c.net==='GND'?hFine*1.6:hFine;
  for(const x of [c.x0,c.x1])if(x>xs.domain.x0+TOL&&x<xs.domain.x1-TOL)kx.push({x,h:local});
  for(const y of [c.y0,c.y1])if(y>xs.domain.y0+TOL&&y<xs.domain.y1-TOL)ky.push({x:y,h:local});
 }
 for(const d of xs.dielectrics){
  for(const y of [d.y0,d.y1])if(y>xs.domain.y0+TOL&&y<xs.domain.y1-TOL)ky.push({x:y,h:Math.max(hFine,(d.y1-d.y0)/2)});
  for(const x of [d.x0,d.x1])if(x>xs.domain.x0+TOL&&x<xs.domain.x1-TOL)kx.push({x,h:hFine*2});
 }
 return {x:gradedAxis(kx,q.g,hMax),y:gradedAxis(ky,q.g,hMax),hFine};
}

function assemble(xs,mesh){
 const {x,y}=mesh,nx=x.length,ny=y.length,N=nx*ny;
 // cell permittivity: background 1, dielectric rectangles in order (later wins)
 const cx=nx-1,cy=ny-1,er=new Float64Array(cx*cy).fill(1),tand=new Float64Array(cx*cy);
 for(const d of xs.dielectrics){
  const i0=nearestIndex(x,Math.max(d.x0,x[0])),i1=nearestIndex(x,Math.min(d.x1,x[nx-1]));
  const j0=nearestIndex(y,Math.max(d.y0,y[0])),j1=nearestIndex(y,Math.min(d.y1,y[ny-1]));
  for(let j=j0;j<j1;j++)for(let i=i0;i<i1;i++){er[j*cx+i]=d.er;tand[j*cx+i]=d.tand||0;}
 }
 // conductor membership: -1 free, 0 = GND (incl. domain boundary), 1.. = signal conductors
 const owner=new Int16Array(N).fill(-1);
 const nets=['GND'],netOf=[ 'GND' ];
 for(const c of xs.conductors){
  let idx=0;if(c.net!=='GND'){idx=nets.indexOf(c.net);if(idx<0){nets.push(c.net);idx=nets.length-1;}}
  const i0=nearestIndex(x,c.x0),i1=nearestIndex(x,c.x1),j0=nearestIndex(y,c.y0),j1=nearestIndex(y,c.y1);
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++)owner[j*nx+i]=idx;
 }
 for(let i=0;i<nx;i++){owner[i]=owner[i]<0?0:owner[i];owner[(ny-1)*nx+i]=owner[(ny-1)*nx+i]<0?0:owner[(ny-1)*nx+i];}
 for(let j=0;j<ny;j++){owner[j*nx]=owner[j*nx]<0?0:owner[j*nx];owner[j*nx+nx-1]=owner[j*nx+nx-1]<0?0:owner[j*nx+nx-1];}
 return {nx,ny,N,cx,cy,er,tand,owner,nets};
}

// Finite-volume couplings for a given cell permittivity array.
function couplings(sys,mesh,epsCell){
 const {nx,ny,N,cx}=sys,{x,y}=mesh;
 const aE=new Float64Array(N),aN=new Float64Array(N);
 const e=(i,j)=>(i<0||j<0||i>=nx-1||j>=ny-1)?0:epsCell[j*cx+i];
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
  const k=j*nx+i;
  if(i<nx-1){const dx=x[i+1]-x[i],dyN=j<ny-1?y[j+1]-y[j]:0,dyS=j>0?y[j]-y[j-1]:0;aE[k]=(e(i,j)*dyN+e(i,j-1)*dyS)/(2*dx);}
  if(j<ny-1){const dy=y[j+1]-y[j],dxE=i<nx-1?x[i+1]-x[i]:0,dxW=i>0?x[i]-x[i-1]:0;aN[k]=(e(i,j)*dxE+e(i-1,j)*dxW)/(2*dy);}
 }
 return {aE,aN};
}

/* ------------------------------------------------------------ linear solve */
function solvePotential(sys,co,volts,opts={}){
 const {nx,N,owner}=sys,{aE,aN}=co;
 const free=new Uint8Array(N);for(let k=0;k<N;k++)free[k]=owner[k]<0?1:0;
 const phi=new Float64Array(N);for(let k=0;k<N;k++)if(!free[k])phi[k]=volts[owner[k]]||0;
 const D=new Float64Array(N),b=new Float64Array(N);
 for(let k=0;k<N;k++){if(!free[k])continue;
  const w=aE[k-1]||0,s=k>=nx?aN[k-nx]:0,e=aE[k],n=aN[k];
  D[k]=w+s+e+n;
  let r=0;
  if(w&&!free[k-1])r+=w*phi[k-1];if(s&&!free[k-nx])r+=s*phi[k-nx];
  if(e&&!free[k+1])r+=e*phi[k+1];if(n&&!free[k+nx])r+=n*phi[k+nx];
  b[k]=r;
 }
 // IC(0) for the 5-point stencil (natural ordering)
 const d=new Float64Array(N);
 for(let k=0;k<N;k++){if(!free[k])continue;let v=D[k];
  if(free[k-1]&&aE[k-1]&&d[k-1])v-=aE[k-1]*aE[k-1]/d[k-1];
  if(k>=nx&&free[k-nx]&&aN[k-nx]&&d[k-nx])v-=aN[k-nx]*aN[k-nx]/d[k-nx];
  d[k]=v>1e-14*D[k]?v:D[k];}
 const apply=(v,out)=>{for(let k=0;k<N;k++){if(!free[k]){out[k]=0;continue;}let r=D[k]*v[k];
  if(free[k-1])r-=aE[k-1]*v[k-1];if(k>=nx&&free[k-nx])r-=aN[k-nx]*v[k-nx];
  if(free[k+1])r-=aE[k]*v[k+1];if(k+nx<N&&free[k+nx])r-=aN[k]*v[k+nx];out[k]=r;}};
 const yv=new Float64Array(N);
 const precond=(r,z)=>{
  for(let k=0;k<N;k++){if(!free[k]){yv[k]=0;continue;}let v=r[k];
   if(free[k-1])v+=aE[k-1]*yv[k-1];if(k>=nx&&free[k-nx])v+=aN[k-nx]*yv[k-nx];yv[k]=v/d[k];}
  for(let k=N-1;k>=0;k--){if(!free[k]){z[k]=0;continue;}let v=0;
   if(k+1<N&&free[k+1])v+=aE[k]*z[k+1];if(k+nx<N&&free[k+nx])v+=aN[k]*z[k+nx];z[k]=yv[k]+v/d[k];}
 };
 const xv=new Float64Array(N),r=Float64Array.from(b),z=new Float64Array(N),p=new Float64Array(N),Ap=new Float64Array(N);
 if(opts.x0)for(let k=0;k<N;k++)if(free[k])xv[k]=opts.x0[k];
 apply(xv,Ap);for(let k=0;k<N;k++)r[k]=free[k]?b[k]-Ap[k]:0;
 let bn=0;for(let k=0;k<N;k++)bn+=b[k]*b[k];bn=Math.sqrt(bn)||1;
 precond(r,z);p.set(z);let rz=0;for(let k=0;k<N;k++)rz+=r[k]*z[k];
 const tol=opts.tol||1e-10,maxIt=opts.maxIt||4000;let it=0,res=1;
 for(;it<maxIt;it++){
  apply(p,Ap);let pAp=0;for(let k=0;k<N;k++)pAp+=p[k]*Ap[k];
  if(!(pAp>0))break;const a=rz/pAp;let rn=0;
  for(let k=0;k<N;k++){xv[k]+=a*p[k];r[k]-=a*Ap[k];rn+=r[k]*r[k];}
  res=Math.sqrt(rn)/bn;if(res<tol)break;
  precond(r,z);let rz2=0;for(let k=0;k<N;k++)rz2+=r[k]*z[k];
  const beta=rz2/rz;rz=rz2;for(let k=0;k<N;k++)p[k]=z[k]+beta*p[k];
 }
 for(let k=0;k<N;k++)if(free[k])phi[k]=xv[k];
 return {phi,iterations:it+1,residual:res,converged:res<tol*10};
}

// Discrete Gauss law: net flux leaving the nodes of each conductor (units: ε0).
function charges(sys,co,phi){
 const {nx,ny,N,owner,nets}=sys,{aE,aN}=co,Q=new Float64Array(nets.length);
 for(let k=0;k<N;k++){const o=owner[k];if(o<0)continue;
  const i=k%nx,j=(k-i)/nx;
  if(i>0&&owner[k-1]!==o)Q[o]+=aE[k-1]*(phi[k]-phi[k-1]);
  if(i<nx-1&&owner[k+1]!==o)Q[o]+=aE[k]*(phi[k]-phi[k+1]);
  if(j>0&&owner[k-nx]!==o)Q[o]+=aN[k-nx]*(phi[k]-phi[k-nx]);
  if(j<ny-1&&owner[k+nx]!==o)Q[o]+=aN[k]*(phi[k]-phi[k+nx]);
 }
 return Q;
}

// Energy-weighted effective loss tangent and the field-energy share per dielectric.
function energyShares(sys,mesh,phi){
 const {nx,cx,cy,er,tand}=sys,{x,y}=mesh;let wSum=0,wTan=0,wAir=0;
 for(let j=0;j<cy;j++)for(let i=0;i<cx;i++){
  const k=j*nx+i,dx=x[i+1]-x[i],dy=y[j+1]-y[j];
  const ex=((phi[k+1]-phi[k])+(phi[k+nx+1]-phi[k+nx]))/(2*dx),ey=((phi[k+nx]-phi[k])+(phi[k+nx+1]-phi[k+1]))/(2*dy);
  const c=j*cx+i,w=er[c]*(ex*ex+ey*ey)*dx*dy;wSum+=w;wTan+=w*tand[c];if(er[c]===1)wAir+=w;
 }
 return {tanDeltaEff:wSum>0?wTan/wSum:0,airEnergyShare:wSum>0?wAir/wSum:0};
}

/* -------------------------------------------------------------- top level */
function validateXS(xs){
 if(!xs||!xs.domain||!Array.isArray(xs.conductors)||!Array.isArray(xs.dielectrics))return 'Cross-section description incomplete.';
 const sig=xs.conductors.filter(c=>c.net==='P'||c.net==='N');
 if(!sig.length)return 'No signal conductor.';
 for(const c of xs.conductors){if(![c.x0,c.x1,c.y0,c.y1].every(Number.isFinite)||c.x1<=c.x0||c.y1<c.y0)return 'Invalid conductor geometry: '+(c.name||c.id);}
 for(const d of xs.dielectrics){if(![d.y0,d.y1,d.er].every(Number.isFinite)||d.er<1||d.er>100)return 'Invalid dielectric: '+(d.name||'');}
 return null;
}
function solveOnce(xs,q,wantFields){
 const mesh=buildMesh(xs,q),sys=assemble(xs,mesh);
 if(sys.N>600000)return {ok:false,error:'Mesh too large ('+sys.N+' nodes). Reduce the domain or use quality "fast".'};
 const coD=couplings(sys,mesh,sys.er),coA=couplings(sys,mesh,new Float64Array(sys.er.length).fill(1));
 const paired=sys.nets.includes('N'),iP=sys.nets.indexOf('P'),iN=sys.nets.indexOf('N');
 const runs=paired?[{name:'odd',v:{[iP]:1,[iN]:-1}},{name:'even',v:{[iP]:1,[iN]:1}}]:[{name:'single',v:{[iP]:1}}];
 const res={ok:true,mesh,sys,paired,modes:{},phi:{},iterations:0,converged:true};
 for(const run of runs){
  const volts=new Array(sys.nets.length).fill(0);for(const [k,v] of Object.entries(run.v))volts[k]=v;
  const sd=solvePotential(sys,coD,volts),sa=solvePotential(sys,coA,volts);
  res.iterations+=sd.iterations+sa.iterations;res.converged=res.converged&&sd.converged&&sa.converged;
  // Mode capacitance per line (charge on P for the mode excitation): odd → C11−C12, even → C11+C12
  const C=charges(sys,coD,sd.phi)[iP]*EPS0,Cair=charges(sys,coA,sa.phi)[iP]*EPS0;
  res.modes[run.name]={C,Cair,energy:energyShares(sys,mesh,sd.phi)};
  if(wantFields)res.phi[run.name]=Float32Array.from(sd.phi);
 }
 return res;
}
/**
 * solve(xs, {quality:'fast'|'normal'|'fine'|{div,g,hMaxRel,extrapolate}, fields:true|false})
 * Returns per-unit-length mode capacitances, impedances, εeff, delay and (optionally) the potential field.
 */
function solve(xs,opts={}){
 const now=()=>(typeof performance!=='undefined'?performance:Date).now(),t0=now();
 const bad=validateXS(xs);if(bad)return {ok:false,error:bad};
 const quality=opts.quality||'normal',q=qualityOf(quality),wantFields=opts.fields!==false;
 const fine=solveOnce(xs,q,wantFields);if(!fine.ok)return fine;
 let coarse=null;
 if(q.extrapolate){coarse=solveOnce(xs,{...q,div:q.div/2,extrapolate:false},false);if(!coarse.ok)return coarse;}
 const out={ok:true,solver:'SIMONLATION 2D FV Laplace '+VERSION,quality:typeof quality==='string'?quality:'custom',
  mesh:{nx:fine.sys.nx,ny:fine.sys.ny,nodes:fine.sys.N,hFineMM:fine.mesh.hFine,extrapolated:!!coarse},modes:{},iterations:fine.iterations+(coarse?coarse.iterations:0)};
 if(!fine.converged||(coarse&&!coarse.converged))out.warning='Iterative solve reached its limit; result may be inaccurate.';
 for(const [name,m] of Object.entries(fine.modes)){
  let C=m.C,Cair=m.Cair,change=0;
  if(coarse){const c=coarse.modes[name];const C2=2*m.C-c.C,Ca2=2*m.Cair-c.Cair;
   change=Math.max(Math.abs(m.C-c.C)/m.C,Math.abs(m.Cair-c.Cair)/m.Cair);
   if(C2>0&&Ca2>0){C=C2;Cair=Ca2;}}
  const Z=1/(C_LIGHT*Math.sqrt(C*Cair)),epsEff=C/Cair;
  out.modes[name]={z:Z,epsEff,cPerM:C,cAirPerM:Cair,lPerM:1/(C_LIGHT*C_LIGHT*Cair),tanDeltaEff:m.energy.tanDeltaEff,airEnergyShare:m.energy.airEnergyShare,
   delayPsPerMM:Math.sqrt(epsEff)/C_LIGHT*1e9,meshChange:change};
 }
 // Discretisation estimate: half the difference between the two meshes (after extrapolation the
 // remaining error is normally smaller; checked against exact solutions in tests/field_solver_test.js).
 const changes=Object.values(out.modes).map(m=>m.meshChange);
 out.meshUncertaintyPct=coarse?Math.max(...changes)*50:null;
 if(fine.paired){const o=out.modes.odd,e=out.modes.even;
  Object.assign(out,{zOdd:o.z,zEven:e.z,zDiff:2*o.z,zCommon:e.z/2,epsEffOdd:o.epsEff,epsEffEven:e.epsEff,
   kb:(e.z-o.z)/(e.z+o.z),z0:Math.sqrt(o.z*e.z),epsEff:o.epsEff,delayPsPerMM:o.delayPsPerMM,
   delayEvenPsPerMM:e.delayPsPerMM,tanDeltaEff:o.tanDeltaEff,modalSkewPsPerMM:Math.abs(o.delayPsPerMM-e.delayPsPerMM)});
 }else{const m=out.modes.single;Object.assign(out,{z0:m.z,epsEff:m.epsEff,delayPsPerMM:m.delayPsPerMM,tanDeltaEff:m.tanDeltaEff,lPerM:m.lPerM,cPerM:m.cPerM});}
 if(wantFields){const {mesh,sys}=fine;
  out.fields={x:Array.from(mesh.x),y:Array.from(mesh.y),nx:sys.nx,ny:sys.ny,owner:Array.from(sys.owner),nets:sys.nets,er:Array.from(sys.er,v=>+v.toFixed(4)),phi:fine.phi};}
 out.ms=Math.round(now()-t0);
 return out;
}

/* ------------------------------------------------- cross-section from stackup */
const isDiel=l=>l&&(l.type==='core'||l.type==='prepreg');
const isPlane=l=>l&&l.type==='copper'&&(l.role==='ground'||l.role==='power');
/**
 * crossSection({stackup, signalId, kind:'single'|'diff', coplanar:false, widthMM, spacingMM, groundGapMM, groundWidthMM})
 * Builds the solver description from the stackup. The structure (microstrip, embedded,
 * symmetric or asymmetric stripline) is detected from the nearest GND/PWR layers.
 */
function crossSection(input){
 const {stackup,signalId}=input||{};
 const layers=stackup&&stackup.layers;if(!Array.isArray(layers))return {ok:false,error:'Missing stackup.'};
 const idx=layers.findIndex(l=>l.id===signalId&&l.type==='copper');if(idx<0)return {ok:false,error:'Select a valid copper signal layer.'};
 const sig=layers[idx];
 const paired=input.kind==='diff';const coplanar=!!input.coplanar;
 const W=Number(input.widthMM),S=paired?Number(input.spacingMM):0,G=coplanar?Number(input.groundGapMM):0;
 if(!(W>=.01&&W<=10))return {ok:false,error:'Width must be between 0.01 and 10 mm.'};
 if(paired&&!(S>=.01&&S<=10))return {ok:false,error:'Gap must be between 0.01 and 10 mm.'};
 if(coplanar&&!(G>=.01&&G<=10))return {ok:false,error:'Ground gap must be between 0.01 and 10 mm.'};
 const T=Number(sig.thicknessMM);if(!(T>=0&&T<=1))return {ok:false,error:'Copper thickness must be between 0 and 1 mm.'};
 const warnings=[];
 // walk away from the signal layer until a GND/PWR copper layer is found
 function side(dir){const list=[];let skipped=[];
  for(let i=idx+dir;i>=0&&i<layers.length;i+=dir){const l=layers[i];
   if(isPlane(l))return {plane:l,list,skipped};
   if(l.type==='copper'){skipped.push(l.name);list.push({kind:'copperGap',layer:l});continue;}
   list.push({kind:l.type==='soldermask'?'mask':'diel',layer:l});
  }
  return {plane:null,list,skipped};
 }
 const up=side(-1),down=side(1);
 if(!up.plane&&!down.plane)return {ok:false,error:'No GND/PWR reference layer above or below the signal layer.'};
 for(const s of [up,down])if(s.skipped.length)warnings.push('Copper layer(s) '+s.skipped.join(', ')+' are assumed to be etched away above/below the trace.');
 const maskOn=stackup.maskEnabled!==false;
 // vertical coordinates: y=0 at the bottom face of the signal copper, upwards positive
 const dielectrics=[],conductors=[];
 const fillEr=(dir)=>{ // εr that fills the etched space of a copper layer
  for(const d of [dir,-dir]){const n=layers[idx+d];if(n&&n.type==='prepreg')return {er:n.epsilonR,tand:n.lossTangent,name:n.name,material:n.material};}
  for(const d of [dir,-dir]){const n=layers[idx+d];if(isDiel(n))return {er:n.epsilonR,tand:n.lossTangent,name:n.name,material:n.material};}
  return null;};
 const span=paired?2*W+S:W,half=span/2;
 let yTop=T,yBot=0;let topSurface=null,botSurface=null;
 let maskTop=null,maskBot=null;
 // upwards
 for(const item of up.list){const l=item.layer,t=Number(l.thicknessMM);
  if(item.kind==='mask'){if(maskOn){maskTop={t,er:l.epsilonR,tand:l.lossTangent,name:l.name,material:l.material};}continue;}
  if(item.kind==='copperGap'){const f=fillEr(-1)||{er:4,tand:.02};dielectrics.push({y0:yTop,y1:yTop+t,er:f.er,tand:f.tand,name:l.name+' (resin fill)'});yTop+=t;continue;}
  dielectrics.push({y0:yTop,y1:yTop+t,er:l.epsilonR,tand:l.lossTangent,name:l.name,material:l.material});yTop+=t;
 }
 if(up.plane)topSurface=null;else topSurface=yTop;
 for(const item of down.list){const l=item.layer,t=Number(l.thicknessMM);
  if(item.kind==='mask'){if(maskOn){maskBot={t,er:l.epsilonR,tand:l.lossTangent,name:l.name,material:l.material};}continue;}
  if(item.kind==='copperGap'){const f=fillEr(1)||{er:4,tand:.02};dielectrics.push({y0:yBot-t,y1:yBot,er:f.er,tand:f.tand,name:l.name+' (resin fill)'});yBot-=t;continue;}
  dielectrics.push({y0:yBot-t,y1:yBot,er:l.epsilonR,tand:l.lossTangent,name:l.name,material:l.material});yBot-=t;
 }
 if(!down.plane)botSurface=yBot;
 const hUp=up.plane?yTop-T:null,hDown=down.plane?-yBot:null;
 const hRef=Math.min(...[hUp,hDown].filter(v=>v!==null));
 // structure name
 const outer=!!(topSurface!==null&&up.list.every(i=>i.kind==='mask'))||!!(botSurface!==null&&down.list.every(i=>i.kind==='mask'));
 let structure;
 if(up.plane&&down.plane){const a=hUp,b=hDown;structure=Math.abs(a-b)/((a+b)/2)<=.02?'stripline':'asym-stripline';}
 else if(outer)structure='microstrip';else structure='embedded-microstrip';
 // the copper layer itself: fill between traces
 const outerFace=structure==='microstrip';
 if(!outerFace){const f=fillEr(up.plane?1:-1);if(f)dielectrics.push({y0:0,y1:T,er:f.er,tand:f.tand,name:sig.name+' (resin fill)'});}
 // domain
 const ext=Math.max(hRef,.05);
 const xHalf=half+(coplanar?G+Math.max(3*ext,span):0)+Math.max(14*ext,4*span,1);
 const domain={x0:-xHalf,x1:xHalf,y0:down.plane?yBot:yBot-Math.max(16*ext,5*span,1.5),y1:up.plane?yTop:yTop+Math.max(16*ext,5*span,1.5),boundary:'ground'};
 // dielectric slabs span the full width; draw them first (background)
 for(const d of dielectrics){d.x0=domain.x0;d.x1=domain.x1;}
 // traces
 const traces=paired?[{net:'P',x0:-half,x1:-half+W},{net:'N',x0:half-W,x1:half}]:[{net:'P',x0:-W/2,x1:W/2}];
 for(const tr of traces)conductors.push({id:'trace-'+tr.net,net:tr.net,x0:tr.x0,x1:tr.x1,y0:0,y1:T,name:sig.name+(paired?(tr.net==='P'?' +':' −'):'')});
 if(coplanar){
  conductors.push({id:'cpw-left',net:'GND',x0:domain.x0,x1:-half-G,y0:0,y1:T,name:'Coplanar GND'});
  conductors.push({id:'cpw-right',net:'GND',x0:half+G,x1:domain.x1,y0:0,y1:T,name:'Coplanar GND'});
 }
 // conformal solder mask on an outer signal layer
 const mask=topSurface!==null&&up.list.every(i=>i.kind==='mask')?maskTop:(botSurface!==null&&down.list.every(i=>i.kind==='mask')?maskBot:null);
 const maskDir=mask===maskTop?1:-1;
 if(outerFace&&mask&&mask.t>0){
  const tm=mask.t,face=maskDir>0?T:0; // surface of the substrate is y=0 when the trace sits on top (maskDir>0)
  const base=maskDir>0?0:T;
  // layer over the bare substrate
  dielectrics.push({x0:domain.x0,x1:domain.x1,y0:maskDir>0?base:base-tm,y1:maskDir>0?base+tm:base,er:mask.er,tand:mask.tand,name:mask.name});
  // around each copper feature on the surface
  const copper=conductors.filter(c=>c.y0===0&&c.y1===T);
  for(const c of copper){const x0=Math.max(domain.x0,c.x0-tm),x1=Math.min(domain.x1,c.x1+tm);
   dielectrics.push({x0,x1,y0:maskDir>0?0:-tm,y1:maskDir>0?T+tm:T,er:mask.er,tand:mask.tand,name:mask.name});}
  void face;
 }
 // reference planes as conductors (thin slabs at the domain edges; the boundary is grounded anyway)
 if(up.plane)conductors.push({id:'ref-top',net:'GND',x0:domain.x0,x1:domain.x1,y0:yTop,y1:yTop,name:up.plane.name});
 if(down.plane)conductors.push({id:'ref-bottom',net:'GND',x0:domain.x0,x1:domain.x1,y0:yBot,y1:yBot,name:down.plane.name});
 if(!outerFace&&(topSurface!==null||botSurface!==null)&&(maskTop||maskBot))warnings.push('Board surface on the open side is modelled with solder mask and air above it.');
 if(!outerFace&&!up.plane&&maskTop&&maskOn)dielectrics.push({x0:domain.x0,x1:domain.x1,y0:yTop,y1:yTop+maskTop.t,er:maskTop.er,tand:maskTop.tand,name:maskTop.name});
 if(!outerFace&&!down.plane&&maskBot&&maskOn)dielectrics.push({x0:domain.x0,x1:domain.x1,y0:yBot-maskBot.t,y1:yBot,er:maskBot.er,tand:maskBot.tand,name:maskBot.name});
 if(coplanar)warnings.push('Coplanar ground is assumed to be stitched to the reference plane with vias (same potential).');
 const refNames=[up.plane&&up.plane.name,down.plane&&down.plane.name].filter(Boolean);
 return {ok:true,xs:{version:1,units:'mm',domain,dielectrics,conductors},
  meta:{structure,kind:paired?'diff':'single',coplanar,signalLayer:sig.name,referenceNames:refNames,hAboveMM:hUp,hBelowMM:hDown,referenceHeightMM:hRef,copperThicknessMM:T,widthMM:W,spacingMM:paired?S:null,groundGapMM:coplanar?G:null,
   maskMM:outerFace&&mask?mask.t:0,warnings}};
}

/** calculate(input): crossSection + solve, returning a flat result. */
function calculate(input,opts={}){
 const cs=crossSection(input);if(!cs.ok)return cs;
 const r=solve(cs.xs,opts);if(!r.ok)return r;
 return {...r,...cs.meta,warnings:[...cs.meta.warnings,...(r.warning?[r.warning]:[])],method:'2D field solver (quasi-static, finite volume)',modelClass:'numerical',xs:cs.xs};
}

/* ------------------------------------------------------ design operations */
const primary=r=>r.zDiff!==undefined?r.zDiff:r.z0;
const VARS={width:'widthMM',spacing:'spacingMM',groundGap:'groundGapMM'};
/**
 * solveTarget(input, targetOhm, {vary:'width'|'spacing'|'groundGap'|'ratio'})
 * Finds the geometry that meets the target with the 'normal' solver. Search runs on the fast
 * mesh with a correction factor from the normal mesh, then verifies on the normal mesh.
 * 'ratio' scales W and S (and G) together, keeping their proportions.
 */
function solveTarget(input,target,opts={}){
 const vary=opts.vary||'width',T=Number(target);
 if(!(T>=5&&T<=300))return {ok:false,error:'Target impedance must be between 5 and 300 Ω.'};
 if(vary==='spacing'&&input.kind!=='diff')return {ok:false,error:'Gap solve needs a differential pair.'};
 if(vary==='groundGap'&&!input.coplanar)return {ok:false,error:'Ground-gap solve needs coplanar ground.'};
 const base={...input};
 const apply=v=>{const x={...base};
  if(vary==='ratio'){x.widthMM=base.widthMM*v;if(x.kind==='diff')x.spacingMM=base.spacingMM*v;if(x.coplanar)x.groundGapMM=base.groundGapMM*v;}
  else x[VARS[vary]]=v;return x;};
 const v0=vary==='ratio'?1:Number(base[VARS[vary]]);
 const lim=vary==='ratio'?[.01/Math.max(base.widthMM,1e-9),10/Math.max(base.widthMM,base.spacingMM||0,base.groundGapMM||0,1e-9)]:[.01,10];
 let evals=0;
 const fast=v=>{evals++;const r=calculate(apply(v),{quality:'fast',fields:false});return r.ok?primary(r):NaN;};
 const normal=v=>{evals++;const r=calculate(apply(v),{quality:opts.quality||'normal',fields:false});return r;};
 let n0=normal(v0);if(!n0.ok)return n0;
 let k=primary(n0)/fast(v0);
 const f=v=>k*fast(v)-T;
 let a=v0,fa=f(a);if(!Number.isFinite(fa))return {ok:false,error:'Start geometry cannot be solved.'};
 for(let pass=0;pass<3;pass++){
  // bracket in log space
  let b=a,fb=fa,step=1.35,guard=0;
  while(fa*fb>0&&guard<40){guard++;const dir=(vary==='width'||vary==='ratio')?(fa>0?1:-1):(fa>0?-1:1);
   b=Math.min(lim[1],Math.max(lim[0],b*Math.pow(step,dir)));fb=f(b);if(!Number.isFinite(fb))return {ok:false,error:'Solver left the valid geometry range.'};
   if(b===lim[0]||b===lim[1]){if(fa*fb>0)return {ok:false,error:'Target not reachable in the range 0.01–10 mm.'};}
   step*=1.25;}
  if(fa*fb>0)return {ok:false,error:'Target not reachable.'};
  // Illinois regula falsi in log v
  let la=Math.log(a),lb=Math.log(b),side=0,x=a;
  for(let i=0;i<40;i++){const lx=(la*fb-lb*fa)/(fb-fa);x=Math.exp(lx);const fx=f(x);
   if(Math.abs(fx)<T*2e-5||Math.abs(lb-la)<1e-7)break;
   if(fx*fb>0){lb=lx;fb=fx;if(side===-1)fa/=2;side=-1;}else{la=lx;fa=fx;if(side===1)fb/=2;side=1;}}
  const check=normal(x);if(!check.ok)return check;
  const err=primary(check)-T;
  if(Math.abs(err)<=Math.max(.02,T*2e-4)||pass===2){
   const geo=apply(x);
   return {ok:true,vary,widthMM:geo.widthMM,spacingMM:geo.spacingMM,groundGapMM:geo.groundGapMM,value:vary==='ratio'?x:geo[VARS[vary]],
    result:check,errorOhm:err,evaluations:evals};}
  k=primary(check)/fast(x);a=x;fa=f(a);
 }
 return {ok:false,error:'No convergence.'};
}

/**
 * tolerance(input, limits) — limits: {w,s,g,h,t,er}: {value, unit:'percent'|'um'} (er only percent).
 * One-at-a-time central sensitivities on the fast mesh (scaled to the normal mesh), then the two
 * worst-case corners evaluated explicitly. Not a statistical yield; RSS is given for orientation.
 */
function tolerance(input,limits={},opts={}){
 const nominal=opts.nominal||calculate(input,{quality:'normal',fields:false});if(!nominal.ok)return nominal;
 const keys=['w','h','t','er'];if(input.kind==='diff')keys.splice(1,0,'s');if(input.coplanar)keys.splice(keys.indexOf('h'),0,'g');
 const lim={};
 for(const key of keys){const l=limits[key]||{value:0,unit:'percent'};const v=Number(l.value);
  if(!Number.isFinite(v)||v<0)return {ok:false,error:'Tolerance must be finite and non-negative.'};
  if(l.unit==='percent'&&v>50)return {ok:false,error:'Percentage tolerance exceeds 50 %.'};
  if(key==='er'&&l.unit!=='percent')return {ok:false,error:'Dk tolerance must be relative (%).'};
  lim[key]={value:v,unit:l.unit==='um'?'um':'percent'};}
 const idx=input.stackup.layers.findIndex(l=>l.id===input.signalId);
 const variant=signs=>{const st=JSON.parse(JSON.stringify(input.stackup)),x={...input,stackup:st};
  const take=(k,old)=>{const v=lim[k];if(!v||!signs[k])return old;return old+signs[k]*(v.unit==='um'?v.value/1000:old*v.value/100);};
  st.layers[idx].thicknessMM=take('t',st.layers[idx].thicknessMM);
  for(const dir of [-1,1])for(let j=idx+dir;j>=0&&j<st.layers.length;j+=dir){const l=st.layers[j];if(isPlane(l))break;
   if(isDiel(l)){l.thicknessMM=take('h',l.thicknessMM);l.epsilonR=take('er',l.epsilonR);}}
  x.widthMM=take('w',input.widthMM);if(input.kind==='diff')x.spacingMM=take('s',input.spacingMM);if(input.coplanar)x.groundGapMM=take('g',input.groundGapMM);
  return x;};
 let evals=0;const fz=signs=>{evals++;const r=calculate(variant(signs),{quality:'fast',fields:false});if(!r.ok)throw new Error(r.error);return primary(r);};
 try{
  const zf0=fz({}),k=primary(nominal)/zf0,Z0=primary(nominal);
  const sens=[];
  for(const key of keys){if(!lim[key].value){sens.push({key,minus:Z0,plus:Z0,deltaMinus:0,deltaPlus:0,impactOhms:0});continue;}
   const zm=k*fz({[key]:-1}),zp=k*fz({[key]:1});
   sens.push({key,minus:zm,plus:zp,deltaMinus:zm-Z0,deltaPlus:zp-Z0,impactOhms:Math.max(Math.abs(zm-Z0),Math.abs(zp-Z0))});}
  const hiSigns={},loSigns={};for(const s0 of sens){const up=s0.plus>=s0.minus?1:-1;hiSigns[s0.key]=up;loSigns[s0.key]=-up;}
  const zmax=k*fz(hiSigns),zmin=k*fz(loSigns);
  const rss=Math.sqrt(sens.reduce((a,s0)=>a+((s0.plus-s0.minus)/2)**2,0));
  sens.sort((a,b)=>b.impactOhms-a.impactOhms);
  return {ok:true,nominal:Z0,min:Math.min(zmin,zmax),max:Math.max(zmin,zmax),rssOhm:rss,worstLow:loSigns,worstHigh:hiSigns,sensitivities:sens,limits:lim,evaluations:evals,
   method:'Field solver: one-at-a-time sensitivities + explicit worst-case corners (monotonic assumption). Not a statistical yield.'};
 }catch(e){return {ok:false,error:'Tolerance range leaves the valid geometry: '+e.message};}
}

/* --------------------------------------------------- field post-processing */
// Bilinear interpolation of the potential and its gradient on the graded grid.
function sampler(f,phi){
 const {x,y,nx,ny}=f;
 const find=(arr,v)=>{let lo=0,hi=arr.length-1;if(v<=arr[0])return 0;if(v>=arr[hi])return hi-1;while(hi-lo>1){const m=(lo+hi)>>1;if(arr[m]<=v)lo=m;else hi=m;}return lo;};
 return (px,py)=>{const i=find(x,px),j=find(y,py),dx=x[i+1]-x[i],dy=y[j+1]-y[j],u=(px-x[i])/dx,v=(py-y[j])/dy,k=j*nx+i;
  const p00=phi[k],p10=phi[k+1],p01=phi[k+nx],p11=phi[k+nx+1];
  const val=p00*(1-u)*(1-v)+p10*u*(1-v)+p01*(1-u)*v+p11*u*v;
  const ex=-((p10-p00)*(1-v)+(p11-p01)*v)/dx,ey=-((p01-p00)*(1-u)+(p11-p10)*u)/dy;
  return {phi:val,ex,ey,i,j};};
}
/** Field lines from the positive conductor(s). Seeds are spaced by equal displacement flux,
 *  so the line density follows the surface charge (D is continuous across dielectric interfaces). */
function fieldLines(f,phi,{count=28,maxSteps=3000}={}){
 const {x,y,nx,ny,owner,er}=f,cx=nx-1,s=sampler(f,phi),lines=[];
 const erAt=(i,j)=>{i=Math.max(0,Math.min(nx-2,i));j=Math.max(0,Math.min(ny-2,j));return er?er[j*cx+i]:1;};
 const starts=[];
 for(let c=1;c<f.nets.length;c++){
  const pts=[];let vC=null;
  for(let j=1;j<ny-1;j++)for(let i=1;i<nx-1;i++){const k=j*nx+i;if(owner[k]!==c)continue;vC=phi[k];
   for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]){const kk=(j+dj)*nx+(i+di);if(owner[kk]>=0)continue;
    const flux=phi[k]-phi[kk];if(!(flux>0))continue;
    const dist=di?Math.abs(x[i+di]-x[i]):Math.abs(y[j+dj]-y[j]);
    const len=di?(y[j+1]-y[j-1])/2:(x[i+1]-x[i-1])/2;
    const e=di?(erAt(di>0?i:i-1,j)+erAt(di>0?i:i-1,j-1))/2:(erAt(i,dj>0?j:j-1)+erAt(i-1,dj>0?j:j-1))/2;
    pts.push({x:di?(x[i]+x[i+di])/2:x[i],y:dj?(y[j]+y[j+dj])/2:y[j],w:e*flux*len/dist});}
  }
  if(!pts.length||!(vC>0))continue;
  const mx=pts.reduce((a,p)=>a+p.x,0)/pts.length,my=pts.reduce((a,p)=>a+p.y,0)/pts.length;
  pts.sort((a,b)=>Math.atan2(a.y-my,a.x-mx)-Math.atan2(b.y-my,b.x-mx));
  starts.push({c,pts,total:pts.reduce((a,p)=>a+p.w,0)});
 }
 const grand=starts.reduce((a,s0)=>a+s0.total,0);
 for(const st of starts){const n=Math.max(3,Math.round(count*st.total/grand)),step=st.total/n;let acc=0,next=step/2;
  for(const p of st.pts){acc+=p.w;while(acc>=next){next+=step;
   const line=[[p.x,p.y]];let px=p.x,py=p.y;
   for(let k=0;k<maxSteps;k++){const a=s(px,py),m=Math.hypot(a.ex,a.ey);if(!(m>1e-12))break;
    const h=.4*Math.min(x[a.i+1]-x[a.i],y[a.j+1]-y[a.j]);
    const b=s(px+.5*h*a.ex/m,py+.5*h*a.ey/m),mb=Math.hypot(b.ex,b.ey);if(!(mb>1e-12))break;
    px+=h*b.ex/mb;py+=h*b.ey/mb;line.push([px,py]);
    if(px<=x[0]||px>=x[nx-1]||py<=y[0]||py>=y[ny-1])break;
    const q=s(px,py),kk=q.j*nx+q.i,corners=[kk,kk+1,kk+nx,kk+nx+1].map(z=>owner[z]);
    if(corners.some(o=>o>=0&&o!==st.c))break;
    if(k>6&&corners.some(o=>o===st.c))break;
   }
   lines.push(line);}}
 }
 return lines;
}
/** Equipotential contours (marching squares) for the given levels. Returns segments per level. */
function contours(f,phi,levels){
 const {x,y,nx,ny}=f,out=[];
 for(const L of levels){const segs=[];
  for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){const k=j*nx+i;
   const v=[phi[k],phi[k+1],phi[k+nx+1],phi[k+nx]],P=[[x[i],y[j]],[x[i+1],y[j]],[x[i+1],y[j+1]],[x[i],y[j+1]]];
   const pts=[];for(let e=0;e<4;e++){const a=v[e],b=v[(e+1)%4];if((a<L)!==(b<L)){const t=(L-a)/(b-a),A=P[e],B=P[(e+1)%4];pts.push([A[0]+t*(B[0]-A[0]),A[1]+t*(B[1]-A[1])]);}}
   if(pts.length===2)segs.push(pts);else if(pts.length===4){segs.push([pts[0],pts[1]]);segs.push([pts[2],pts[3]]);}
  }
  out.push({level:L,segments:segs});}
 return out;
}
/** |E| per cell (V/mm for 1 V excitation). */
function fieldMagnitude(f,phi){
 const {x,y,nx,ny}=f,cx=nx-1,cy=ny-1,E=new Float32Array(cx*cy);
 for(let j=0;j<cy;j++)for(let i=0;i<cx;i++){const k=j*nx+i,dx=x[i+1]-x[i],dy=y[j+1]-y[j];
  const ex=((phi[k+1]-phi[k])+(phi[k+nx+1]-phi[k+nx]))/(2*dx),ey=((phi[k+nx]-phi[k])+(phi[k+nx+1]-phi[k+1]))/(2*dy);E[j*cx+i]=Math.hypot(ex,ey);}
 return E;
}

root.SimonlationFieldSolver=Object.freeze({VERSION,solve,crossSection,calculate,solveTarget,tolerance,fieldLines,contours,fieldMagnitude,sampler,_internal:{gradedAxis,buildMesh}});
})(typeof self!=='undefined'?self:typeof window!=='undefined'?window:globalThis);
