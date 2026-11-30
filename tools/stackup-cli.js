#!/usr/bin/env node
/* SIMONLATION Stackup Studio · command line (no browser needed).
 * Same engine as the app. Prints JSON to stdout, so scripts, the Workbench and AI agents can use it.
 *
 *   node tools/stackup-cli.js calc      --stackup board.stackup.json --layer F.Cu [--kind diff] [--w 0.12] [--s 0.15] [--g 0.2] [--coplanar] [--quality normal]
 *   node tools/stackup-cli.js target    --stackup board.stackup.json --layer F.Cu --kind diff --target 100 [--vary width|spacing|groundGap|ratio] …
 *   node tools/stackup-cli.js tolerance --stackup board.stackup.json --layer F.Cu --w 0.25 [--tol "w=10%,h=10%,t=10%,er=5%,s=15um"]
 *   node tools/stackup-cli.js layers    --stackup board.stackup.json
 * --stackup may be omitted: the built-in 4-layer example (1.6 mm, FR-4) is used.
 */
'use strict';
const fs=require('fs'),path=require('path');
require(path.join(__dirname,'..','field-solver.js'));
const F=globalThis.SimonlationFieldSolver;

function args(argv){const o={_:[]};for(let i=0;i<argv.length;i++){const a=argv[i];
 if(a.startsWith('--')){const k=a.slice(2);const v=argv[i+1]&&!argv[i+1].startsWith('--')?argv[++i]:true;o[k]=v;}else o._.push(a);}return o;}
function example(){
 const L=(id,type,name,t,material,er,tand,role='')=>({id,type,name,thicknessMM:t,material,epsilonR:er,lossTangent:tand,role,locked:false});
 return {schema:'com.simonlation.stackup',version:1,projectName:'4-layer example',targetThicknessMM:1.6,maskEnabled:true,watermarkEnabled:true,layers:[
  L('m1','soldermask','F.Mask',.01,'Solder resist',3.3,.02),L('c1','copper','F.Cu',.035,'Copper',1,0,'signal'),L('d1','prepreg','Dielectric 1',.18,'FR-4',4.2,.02),
  L('c2','copper','In1.Cu',.035,'Copper',1,0,'ground'),L('d2','core','Dielectric 2',1.1,'FR-4',4.2,.02),L('c3','copper','In2.Cu',.035,'Copper',1,0,'power'),
  L('d3','prepreg','Dielectric 3',.18,'FR-4',4.2,.02),L('c4','copper','B.Cu',.035,'Copper',1,0,'signal'),L('m2','soldermask','B.Mask',.01,'Solder resist',3.3,.02)]};}
function tolSpec(s){const out={};if(!s)return {w:{value:10,unit:'percent'},s:{value:10,unit:'percent'},g:{value:10,unit:'percent'},h:{value:10,unit:'percent'},t:{value:10,unit:'percent'},er:{value:5,unit:'percent'}};
 for(const part of String(s).split(',')){const m=part.trim().match(/^(w|s|g|h|t|er)\s*=\s*([\d.]+)\s*(%|um|µm)$/i);if(!m)throw new Error('Bad tolerance: '+part);
  out[m[1].toLowerCase()]={value:Number(m[2]),unit:m[3]==='%'?'percent':'um'};}return out;}
function main(){
 const a=args(process.argv.slice(2)),cmd=a._[0];
 if(!cmd||a.help){process.stdout.write(fs.readFileSync(__filename,'utf8').split('\n').slice(1,10).join('\n')+'\n');return 0;}
 const stackup=a.stackup?JSON.parse(fs.readFileSync(a.stackup,'utf8')):example();
 if(cmd==='layers'){console.log(JSON.stringify(stackup.layers.map(l=>({id:l.id,name:l.name,type:l.type,thicknessMM:l.thicknessMM,epsilonR:l.epsilonR,role:l.role})),null,2));return 0;}
 const layer=stackup.layers.find(l=>l.type==='copper'&&(l.name===a.layer||l.id===a.layer))||stackup.layers.find(l=>l.type==='copper');
 const input={stackup,signalId:layer.id,kind:a.kind==='diff'?'diff':'single',coplanar:!!a.coplanar,widthMM:Number(a.w||.25),spacingMM:Number(a.s||.15),groundGapMM:Number(a.g||.2)};
 const quality=a.quality||'normal';let out;
 if(cmd==='calc'){out=F.calculate(input,{quality,fields:false});if(out.ok)delete out.xs;}
 else if(cmd==='target'){out=F.solveTarget(input,Number(a.target||50),{vary:a.vary||'width',quality});if(out.ok)delete out.result.xs;}
 else if(cmd==='tolerance')out=F.tolerance(input,tolSpec(a.tol));
 else throw new Error('Unknown command '+cmd);
 console.log(JSON.stringify(out,(k,v)=>typeof v==='number'?+v.toPrecision(8):v,2));
 return out.ok?0:2;
}
try{process.exitCode=main();}catch(e){console.error(e.message);process.exitCode=1;}
