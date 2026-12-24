import test from "node:test";
import assert from "node:assert/strict";
import {statement,displayedStatus,amounts,type Ledger} from "../../shared/statement";
const bill={id:1,number:"QA-1",date:"2026-10-27",clientId:2,client:"QA",projectId:4,project:"Child",status:"sent",total:55260};
const cash={id:3,invoiceId:1,date:"2026-11-01",cents:50000};
const data:Ledger={bills:[bill,bill,{...bill,id:2,status:"draft"},{...bill,id:3,status:"cancelled"}],cash:[cash,cash],
credits:[{id:3,invoiceId:1,date:"2026-11-02",cents:5260,reversed:"2026-12-02"}],
projects:[{id:4,name:"Child",parentProjectId:1}]};
const report=(from="",to="2026-11-30",mode="all",include=true)=>statement(data,from,to,"2","1",include,mode);
test("sent becomes paid only for a positive settled invoice",()=>{
 assert.equal(displayedStatus("sent",55260,amounts(55260,50000,5260).balanceCents),"paid");
 assert.equal(displayedStatus("sent",55260,1),"sent");
 assert.equal(displayedStatus("sent",0,0),"sent");
 for(const s of ["draft","cancelled"])assert.equal(displayedStatus(s,55260,0),s);
});
test("deduplicate allocations and bills, exclude cancelled and draft",()=>{
 assert.equal(report().length,1);assert.equal(report()[0].cash,50000);assert.equal(report()[0].due,0);
 assert.equal(report("","2026-11-01")[0].due,5260);
 assert.equal(report("","2026-11-02","open").length,0);
});
test("opening and reversed retainer reconcile",()=>{
 const r=report("2026-12-01","2026-12-02","open")[0];
 assert.deepEqual([r.opening,r.billed,r.cash,r.credit,r.due],[0,0,0,-5260,5260]);
 const p=report("2026-11-01","2026-11-02","paid")[0];
 assert.equal(p.opening,55260);assert.equal(p.opening+p.billed-p.cash-p.credit,p.due);
});
test("client and project scope",()=>{
 assert.equal(report("","2026-11-01","all",false).length,0);
 assert.equal(statement(data,"","2026-11-01","9","",true,"all").length,0);
 assert.equal(statement(data,"","2026-11-01","","",true,"open").length,1);
});
test("cash stays on source and credit moves once by date",()=>{
 const move={id:1,date:"2026-11-03",sourceId:1,targetId:2,bankId:null,amountCents:258,actor:"qa",clientId:2,note:"QA",createdAt:"2026-11-03"};
 const d={...data,bills:[{...bill,total:32580},{...bill,id:2,total:258}],cash:[{...cash,cents:33000}],credits:[],movements:[move,move]};
 const before=statement(d,"","2026-11-02","","",true,"all");
 assert.equal(before[0].available,420);assert.equal(before[1].due,258);
 const after=statement(d,"2026-11-03","2026-11-04","","",true,"all");
 assert.equal(after[0].available,162);assert.equal(after[1].customer,258);assert.equal(after[1].cash,0);assert.equal(after[1].due,0);
});
