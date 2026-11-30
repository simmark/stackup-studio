/* SIMONLATION · Field View 1.0
 * Draws a solved cross-section (from SimonlationFieldSolver) on a <canvas>:
 * |E| or potential as colour map, equipotential lines, field lines (spaced by displacement flux),
 * conductors, dielectric interfaces, labels and a scale bar. True scale (X = Y).
 * No state, no DOM beyond the canvas it is given. Requires field-solver.js for post-processing.
 */
(function(root){
'use strict';
const VERSION='1.0.0';
const hex=h=>{h=h.replace('#','');if(h.length===3)h=h.split('').map(c=>c+c).join('');return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)];};
const toLin=c=>{c/=255;return c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4);};
const toSrgb=c=>{c=c<=.0031308?12.92*c:1.055*Math.pow(c,1/2.4)-.055;return Math.round(Math.max(0,Math.min(1,c))*255);};
// OKLab interpolation keeps the ramp perceptually even
function oklab([r,g,b]){r=toLin(r);g=toLin(g);b=toLin(b);
 const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
 return [.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s];}
function rgb([L,a,b]){const l=(L+.3963377774*a+.2158037573*b)**3,m=(L-.1055613458*a-.0638541728*b)**3,s=(L-.0894841775*a-1.291485548*b)**3;
 return [toSrgb(4.0767416621*l-3.3077115913*m+.2309699292*s),toSrgb(-1.2684380046*l+2.6097574011*m-.3413193965*s),toSrgb(-.0041960863*l-.7034186147*m+1.707614701*s)];}
function ramp(stops,n=256){const labs=stops.map(s=>oklab(hex(s))),out=new Uint8ClampedArray(n*3);
 for(let i=0;i<n;i++){const t=i/(n-1)*(labs.length-1),k=Math.min(labs.length-2,Math.floor(t)),f=t-k,a=labs[k],b=labs[k+1];
  const c=rgb([a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f]);out[i*3]=c[0];out[i*3+1]=c[1];out[i*3+2]=c[2];}
 return out;}
const PALETTES={
 light:{seq:['#F5E2D6','#EBBCA4','#D98A68','#BB5031','#7E2F17','#4A1A0C'],div:['#1F5670','#7FAFC6','#EEEDE7','#E3A385','#A3432A'],
  copper:'#C98B4E',copperEdge:'#7A4E22',line:'rgba(36,48,46,.5)',fieldLine:'rgba(24,32,30,.88)',iface:'rgba(36,48,46,.55)',label:'#24302E',labelBg:'rgba(255,254,250,.86)',air:'#FFFEFA',halo:'rgba(255,254,250,.55)'},
 dark:{seq:['#3A2219','#5E2E1D','#8A3C22','#C2593A','#EE9473','#FBE0D2'],div:['#86C3E3','#3D6F86','#26302D','#9A5238','#F2A07F'],
  copper:'#D9A262',copperEdge:'#F3CE98',line:'rgba(232,237,232,.42)',fieldLine:'rgba(246,248,244,.9)',iface:'rgba(232,237,232,.5)',label:'#E8EDE8',labelBg:'rgba(18,26,24,.82)',air:'#121A18',halo:'rgba(18,26,24,.55)'}
};
const cache={};
function getRamp(theme,kind){const key=theme+kind;if(!cache[key])cache[key]=ramp(PALETTES[theme][kind]);return cache[key];}
function niceStep(v){const p=Math.pow(10,Math.floor(Math.log10(v))),m=v/p;return (m<1.5?1:m<3.5?2:m<7.5?5:10)*p;}

/** Region of interest around the traces, in mm. */
function viewWindow(result){
 const xs=result.xs,d=xs.domain,sig=xs.conductors.filter(c=>c.net!=='GND');
 const x0=Math.min(...sig.map(c=>c.x0)),x1=Math.max(...sig.map(c=>c.x1)),T=result.copperThicknessMM||0;
 const h=result.referenceHeightMM||.2,span=x1-x0;
 const side=(result.groundGapMM||0)+Math.max(2.2*h,.6*span,.12);
 let wx0=Math.max(d.x0,x0-side),wx1=Math.min(d.x1,x1+side);
 const up=result.hAboveMM!=null?result.hAboveMM:Math.max(2.2*h,.6*span),down=result.hBelowMM!=null?result.hBelowMM:Math.max(2.2*h,.6*span);
 const pad=Math.max(.04*h,.004);
 // planes sit on the domain boundary: leave room to draw them (copper bar outside the solved region)
 const bar=Math.max(T,.03*h);
 let wy0=result.hBelowMM!=null?d.y0-bar:Math.max(d.y0,-down),wy1=result.hAboveMM!=null?d.y1+bar:Math.min(d.y1,T+up);
 return {x0:wx0,x1:wx1,y0:wy0,y1:wy1};
}

/**
 * render(canvas, result, opts) → view state for probe()
 * opts: {mode:'single'|'odd'|'even', quantity:'E'|'phi', lines:true, iso:true, theme:'dark'|'light',
 *        width:<css px>, maxHeight, labels:true, lang:'de'|'en', layerLabels:[{y0,y1,text}]}
 */
function render(canvas,result,opts={}){
 const F=root.SimonlationFieldSolver,f=result.fields;if(!f||!F)return null;
 const theme=opts.theme==='light'?'light':'dark',P=PALETTES[theme];
 const mode=f.phi[opts.mode]?opts.mode:Object.keys(f.phi)[0],phi=f.phi[mode];
 const win=viewWindow(result);
 const cssW=Math.max(260,opts.width||canvas.clientWidth||600);
 const aspect=(win.y1-win.y0)/(win.x1-win.x0);
 let cssH=Math.round(cssW*aspect);const minH=opts.minHeight||260,maxH=opts.maxHeight||520;
 if(cssH<minH){ // show more of the open side(s) so X = Y holds; a closed stripline keeps its planes in view
  const need=(minH/cssW)*(win.x1-win.x0),extra=need-(win.y1-win.y0);
  const open0=result.hBelowMM==null,open1=result.hAboveMM==null;
  if(open0&&open1){win.y0-=extra/2;win.y1+=extra/2;}else if(open1)win.y1+=extra;else if(open0)win.y0-=extra;
  else{const ex=(win.y1-win.y0)/(minH/cssW)-(win.x1-win.x0);win.x0-=ex/2;win.x1+=ex/2;}
  cssH=Math.max(minH,Math.round(cssW*(win.y1-win.y0)/(win.x1-win.x0)));
 }
 if(cssH>maxH){const need=(win.y1-win.y0)/(maxH/cssW),extra=(need-(win.x1-win.x0))/2;
  win.x0=Math.max(result.xs.domain.x0,win.x0-extra);win.x1=Math.min(result.xs.domain.x1,win.x1+extra);cssH=maxH;}
 const sc=Math.min(cssW/(win.x1-win.x0),cssH/(win.y1-win.y0));
 const offX=(cssW-(win.x1-win.x0)*sc)/2,offY=(cssH-(win.y1-win.y0)*sc)/2;
 const X=x=>offX+(x-win.x0)*sc,Y=y=>cssH-offY-(y-win.y0)*sc;
 const dpr=Math.min(3,(typeof devicePixelRatio!=='undefined'&&devicePixelRatio)||1);
 canvas.width=Math.round(cssW*dpr);canvas.height=Math.round(cssH*dpr);canvas.style.width=cssW+'px';canvas.style.height=cssH+'px';
 const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);
 ctx.fillStyle=P.air;ctx.fillRect(0,0,cssW,cssH);
 const {x,y,nx,ny,owner}=f,cx=nx-1;
 const i0=Math.max(0,x.findIndex(v=>v>=win.x0)-1),i1=Math.min(nx-1,x.findIndex(v=>v>=win.x1)+1||nx-1);
 const j0=Math.max(0,y.findIndex(v=>v>=win.y0)-1),j1=Math.min(ny-1,y.findIndex(v=>v>=win.y1)+1||ny-1);
 // values per cell
 let vmin=0,vmax=1,valueAt,scaleInfo;
 if(opts.quantity==='phi'){
  const signed=mode==='odd';vmin=signed?-1:0;vmax=1;
  const R=getRamp(theme,signed?'div':'seq');
  valueAt=(i,j)=>{const k=j*nx+i;const v=(phi[k]+phi[k+1]+phi[k+nx]+phi[k+nx+1])/4;return Math.max(0,Math.min(255,Math.round((v-vmin)/(vmax-vmin)*255)));};
  scaleInfo={kind:signed?'diverging':'sequential',min:vmin,max:vmax,unit:'V',ramp:PALETTES[theme][signed?'div':'seq'],log:false};
  drawCells(R);
 }else{
  const E=F.fieldMagnitude(f,phi),vals=[];
  for(let j=j0;j<j1;j++)for(let i=i0;i<i1;i++){const k=j*nx+i;if(owner[k]>=0&&owner[k+1]>=0&&owner[k+nx]>=0&&owner[k+nx+1]>=0)continue;const v=E[j*cx+i];if(v>0)vals.push(v);}
  vals.sort((a,b)=>a-b);vmin=vals[Math.floor(vals.length*.03)]||1e-6;vmax=vals[Math.floor(vals.length*.995)]||1;
  const lo=Math.log(vmin),hi=Math.log(vmax),R=getRamp(theme,'seq');
  valueAt=(i,j)=>{const v=E[j*cx+i];if(!(v>0))return 0;return Math.max(0,Math.min(255,Math.round((Math.log(v)-lo)/(hi-lo)*255)));};
  scaleInfo={kind:'sequential',min:vmin,max:vmax,unit:'V/mm',ramp:PALETTES[theme].seq,log:true};
  drawCells(R);
 }
 function drawCells(R){
  for(let j=j0;j<j1;j++){const ya=Y(y[j+1]),yb=Y(y[j]);
   for(let i=i0;i<i1;i++){const k=j*nx+i;if(owner[k]>=0&&owner[k+1]>=0&&owner[k+nx]>=0&&owner[k+nx+1]>=0)continue;
    const c=valueAt(i,j)*3;ctx.fillStyle=`rgb(${R[c]},${R[c+1]},${R[c+2]})`;
    const xa=X(x[i]),xb=X(x[i+1]);ctx.fillRect(Math.floor(xa),Math.floor(ya),Math.ceil(xb-xa)+1,Math.ceil(yb-ya)+1);}}
 }
 // dielectric interfaces (full-width slabs) and local mask outlines
 ctx.save();ctx.strokeStyle=P.iface;ctx.lineWidth=1;ctx.setLineDash([4,4]);
 const slabYs=new Set();
 for(const d of result.xs.dielectrics){const full=d.x0<=result.xs.domain.x0+1e-9&&d.x1>=result.xs.domain.x1-1e-9;
  if(full){for(const yy of [d.y0,d.y1])if(yy>win.y0&&yy<win.y1)slabYs.add(+yy.toFixed(6));}
  else{ctx.strokeRect(X(d.x0),Y(d.y1),(d.x1-d.x0)*sc,(d.y1-d.y0)*sc);}}
 for(const yy of slabYs){ctx.beginPath();ctx.moveTo(0,Y(yy)+.5);ctx.lineTo(cssW,Y(yy)+.5);ctx.stroke();}
 ctx.restore();
 // equipotentials
 if(opts.iso!==false){
  const levels=mode==='odd'?[-.9,-.7,-.5,-.3,-.1,.1,.3,.5,.7,.9]:[.1,.2,.3,.4,.5,.6,.7,.8,.9];
  const sub={...f,x:f.x,y:f.y};
  const iso=F.contours(sub,phi,levels);ctx.save();ctx.strokeStyle=P.line;ctx.lineWidth=1;
  ctx.beginPath();for(const c of iso)for(const [a,b] of c.segments){if((a[0]<win.x0&&b[0]<win.x0)||(a[0]>win.x1&&b[0]>win.x1)||(a[1]<win.y0&&b[1]<win.y0)||(a[1]>win.y1&&b[1]>win.y1))continue;
   ctx.moveTo(X(a[0]),Y(a[1]));ctx.lineTo(X(b[0]),Y(b[1]));}ctx.stroke();ctx.restore();
 }
 // field lines
 if(opts.lines!==false){
  const lines=F.fieldLines(f,phi,{count:opts.lineCount||(mode==='odd'||mode==='even'?26:20)});
  ctx.save();ctx.lineJoin='round';
  const path=line=>{ctx.beginPath();ctx.moveTo(X(line[0][0]),Y(line[0][1]));for(let q=1;q<line.length;q++)ctx.lineTo(X(line[q][0]),Y(line[q][1]));};
  ctx.strokeStyle=P.halo;ctx.lineWidth=3;for(const line of lines)if(line.length>=2){path(line);ctx.stroke();}
  ctx.strokeStyle=P.fieldLine;ctx.fillStyle=P.fieldLine;ctx.lineWidth=1.25;
  for(const line of lines){if(line.length<2)continue;path(line);ctx.stroke();
   // arrow at ~40 % of the visible length
   let len=0;const seg=[];for(let q=1;q<line.length;q++){const l=Math.hypot(X(line[q][0])-X(line[q-1][0]),Y(line[q][1])-Y(line[q-1][1]));seg.push(l);len+=l;}
   if(len<70)continue;let target=len*.5,q=0;while(q<seg.length&&target>seg[q]){target-=seg[q];q++;}
   if(q>=seg.length)continue;const ax=X(line[q][0]),ay=Y(line[q][1]),bx=X(line[q+1][0]),by=Y(line[q+1][1]),ang=Math.atan2(by-ay,bx-ax);
   const px=ax+(bx-ax)*(target/seg[q]),py=ay+(by-ay)*(target/seg[q]);
   ctx.beginPath();ctx.moveTo(px+5*Math.cos(ang),py+5*Math.sin(ang));ctx.lineTo(px-4*Math.cos(ang)+3.2*Math.sin(ang),py-4*Math.sin(ang)-3.2*Math.cos(ang));ctx.lineTo(px-4*Math.cos(ang)-3.2*Math.sin(ang),py-4*Math.sin(ang)+3.2*Math.cos(ang));ctx.closePath();ctx.fill();}
  ctx.restore();
 }
 // conductors
 ctx.save();ctx.fillStyle=P.copper;ctx.strokeStyle=P.copperEdge;ctx.lineWidth=1;
 for(const c of result.xs.conductors){let x0=Math.max(win.x0,c.x0),x1=Math.min(win.x1,c.x1);if(x1<=x0)continue;
  let ya=Y(c.y1),yb=Y(c.y0);
  if(c.id==='ref-top'){ya=Y(c.y0)-Math.max(4,(result.copperThicknessMM||.035)*sc);yb=Y(c.y0);x0=win.x0;x1=win.x1;}
  if(c.id==='ref-bottom'){ya=Y(c.y0);yb=Y(c.y0)+Math.max(4,(result.copperThicknessMM||.035)*sc);x0=win.x0;x1=win.x1;}
  if(yb-ya<2){const m=(ya+yb)/2;ya=m-1;yb=m+1;}
  ctx.fillRect(X(x0),ya,(x1-x0)*sc,yb-ya);if(c.net!=='GND')ctx.strokeRect(X(x0)+.5,ya+.5,(x1-x0)*sc-1,yb-ya-1);}
 ctx.restore();
 // polarity marks on signal conductors
 if(mode!=='single'){ctx.save();ctx.font='600 12px "SL Mono",monospace';ctx.textAlign='center';ctx.fillStyle=P.label;
  for(const c of result.xs.conductors.filter(c0=>c0.net!=='GND')){const sign=mode==='odd'?(c.net==='P'?'+':'−'):'+';
   ctx.fillText(sign,X((c.x0+c.x1)/2),Y(c.y1)-6);}ctx.restore();}
 // labels for slabs
 if(opts.labels!==false&&opts.layerLabels){ctx.save();ctx.font='11px "SL Mono",monospace';ctx.textBaseline='middle';
  for(const L of opts.layerLabels){const ya=Y(Math.min(L.y1,win.y1)),yb=Y(Math.max(L.y0,win.y0));if(yb-ya<13||L.y1<=win.y0||L.y0>=win.y1)continue;
   const tw=ctx.measureText(L.text).width;const xx=cssW-tw-12,yy=(ya+yb)/2;ctx.fillStyle=P.labelBg;ctx.fillRect(xx-5,yy-8,tw+10,16);ctx.fillStyle=P.label;ctx.fillText(L.text,xx,yy);}
  ctx.restore();}
 // scale bar
 {const target=110/sc,step=niceStep(target),px=step*sc;ctx.save();ctx.strokeStyle=P.label;ctx.fillStyle=P.label;ctx.lineWidth=1.5;
  const bx=14,by=cssH-14;ctx.fillStyle=P.labelBg;ctx.fillRect(bx-6,by-22,px+12,28);ctx.fillStyle=P.label;
  ctx.beginPath();ctx.moveTo(bx,by-5);ctx.lineTo(bx,by);ctx.lineTo(bx+px,by);ctx.lineTo(bx+px,by-5);ctx.stroke();
  ctx.font='11px "SL Mono",monospace';ctx.textAlign='center';const lab=step>=1?step+' mm':(step*1000)+' µm';ctx.fillText(opts.lang==='en'?lab:lab.replace('.',','),bx+px/2,by-9);ctx.restore();}
 return {win,sc,offX,offY,cssW,cssH,mode,scale:scaleInfo,result};
}

/** Value under the pointer (css px relative to the canvas). */
function probe(view,px,py){
 if(!view)return null;const F=root.SimonlationFieldSolver,f=view.result.fields,phi=f.phi[view.mode];
 const xm=view.win.x0+(px-view.offX)/view.sc,ym=view.win.y0+(view.cssH-view.offY-py)/view.sc;
 if(xm<f.x[0]||xm>f.x[f.nx-1]||ym<f.y[0]||ym>f.y[f.ny-1])return null;
 const s=F.sampler(f,phi)(xm,ym),k=s.j*f.nx+s.i,cond=[k,k+1,k+f.nx,k+f.nx+1].every(q=>f.owner[q]>=0);
 return {xMM:xm,yMM:ym,phi:s.phi,eVPerMM:Math.hypot(s.ex,s.ey),er:f.er[s.j*(f.nx-1)+s.i],inConductor:cond};
}

root.SimonlationFieldView=Object.freeze({VERSION,render,probe,viewWindow,PALETTES});
})(typeof window!=='undefined'?window:globalThis);
