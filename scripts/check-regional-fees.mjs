import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const ctx = vm.createContext({window:{},document:{addEventListener(){}}});
for (const file of ['data','projects-a','projects-b','app']) vm.runInContext(readFileSync(new URL('../js/'+file+'.js',import.meta.url),'utf8'),ctx);
const {calc}=ctx.window.ProjectCostLab;
const input={project:'ext_single',qty:20,spec:'mid',access:'typical',occupied:'live_in',listed:'no',vat:'ex',contig:0,addons:['fees']};
const fixtures=[['uk',60674.40,6067.44],['yorks',54606.96,5460.70],['london_inner',78876.72,7887.67]];
const pennies=n=>Math.round(n*100);
let failures=0;
for(const [region,works,fee] of fixtures){
 const r=calc({...input,region});
 console.log(region, 'works',r.works.mid.toFixed(2),'fee',r.addons[0].mid.toFixed(2),'expected',fee.toFixed(2));
 try {assert.equal(pennies(r.works.mid),pennies(works));assert.equal(pennies(r.addons[0].mid),pennies(fee));}catch(e){console.error(e.message);failures++;}
}
assert.equal(failures,0,'December regional fee fixture');
for(const [region,works] of fixtures){
 const r=calc({...input,region,addons:['fees','kitchen_fit'],vat:'std',contig:25});
 const factor=works/60674.4;
 for(const [key,spread,extraSpread] of [['low',.3,.45],['mid',0,0],['high',-.3,-.45]]){
  const w=calc({...input,region,addons:[]}).works[key];
  const extra=16000*factor*(1-extraSpread);
  assert.equal(pennies(r.addons[0][key]),pennies(w*.1));
  assert.equal(pennies(r.addons[1][key]),pennies(extra));
  assert.equal(pennies(r.total[key]),pennies((w*1.1+extra)*1.2*1.25));
 }
 const off=calc({...input,region,addons:[]});assert.equal(off.exVat.mid,off.works.mid);
}
assert.equal(calc({...input,contig:30}).contig,25);
assert.equal(calc({...input,contig:23}).contig,25);
assert.equal(calc({...input,contig:-5}).contig,0);
console.log('Regional fee, fixed extras, VAT, and contingency regression passed');
