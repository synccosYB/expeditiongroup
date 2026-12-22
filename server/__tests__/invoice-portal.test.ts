import test from "node:test";
import assert from "node:assert/strict";
import { invoiceAccess, portalInvoice } from "../invoice-portal";

const invoice = { id: 22, clientId: 9, projectId: 8, isVisibleToClient: true, status: "paid",
  project: { id: 8, clientId: 9, isVisibleToClient: false, name: "Private" } };
const grant = { invoiceId: 22, clientId: 9, projectId: 8, allowed: true };
test("sharing one bill does not grant project access", () => {
  assert.equal(invoiceAccess(invoice, 9, true).visible, false);
  assert.equal(invoiceAccess(invoice, 9, true, grant).visible, true);
  const safe = portalInvoice(invoice, true);
  assert.equal(safe.project, null);
  assert.equal(safe.projectId, null);
  assert.equal(invoiceAccess({...invoice,id:23}, 9, true, grant).visible, false);
});
test("deny draft, cancelled, hidden, missing, disabled or mismatched", () => {
  for (const patch of [{status:"draft"},{status:"cancelled"},{isVisibleToClient:false},
    {project:null},{project:{...invoice.project,clientId:100}},{clientId:100}]) {
    assert.equal(invoiceAccess({...invoice,...patch},9,true,grant).visible,false);
  }
  assert.equal(invoiceAccess(invoice,9,false,grant).visible,false);
  assert.equal(invoiceAccess(invoice,10,true,grant).visible,false);
});
test("default preserves issued access and explicit hide wins", () => {
  const bill = {...invoice,project:{...invoice.project,isVisibleToClient:true}};
  assert.equal(invoiceAccess(bill,9,true).visible,true);
  assert.equal(invoiceAccess(bill,9,true,{...grant,allowed:false}).visible,false);
  assert.equal(invoiceAccess({...bill,status:"draft"},9,true).visible,false);
  assert.equal(invoiceAccess({...bill,project:null,projectId:null},9,true).visible,true);
  assert.equal(portalInvoice(bill,false).project,null);
});
