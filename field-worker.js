/* SIMONLATION Stackup Studio · field solver worker.
 * Messages in:  {id, op:'calculate'|'solveTarget'|'tolerance', input, target, opts, limits}
 * Messages out: {id, ok, result} or {id, ok:false, error}
 * Potential fields are sent as transferable Float32Arrays. */
importScripts('./field-solver.js');
const F=self.SimonlationFieldSolver;
self.onmessage=e=>{
 const {id,op,input,target,opts,limits}=e.data||{};
 try{
  let result;
  if(op==='calculate')result=F.calculate(input,opts||{});
  else if(op==='solveTarget')result=F.solveTarget(input,target,opts||{});
  else if(op==='tolerance')result=F.tolerance(input,limits||{},opts||{});
  else throw new Error('Unknown operation '+op);
  if(result&&result.xs)delete result.xs.__proto__;
  const transfer=[];
  const phi=result&&result.fields&&result.fields.phi;
  if(phi)for(const k of Object.keys(phi))transfer.push(phi[k].buffer);
  self.postMessage({id,ok:true,result},transfer);
 }catch(err){self.postMessage({id,ok:false,error:String(err&&err.message||err)});}
};
