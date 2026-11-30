import assert from "node:assert/strict";
import {test} from "node:test";
import {belongsToBusiness,calculateYearSummary} from "../src/web/accessPolicy.ts";

test("a receipt PDF cannot be opened from another business or a traversed path",()=>{
  const businessId="a1383149-793c-4eab-a540-176c0549b79b";
  assert.equal(belongsToBusiness(businessId,`${businessId}/r1/receipt.pdf`),true);
  assert.equal(belongsToBusiness(businessId,"different-business/r1/receipt.pdf"),false);
  assert.equal(belongsToBusiness(businessId,`${businessId}/../different-business/r1.pdf`),false);
  assert.equal(belongsToBusiness(businessId,null),false);
});

test("the yearly summary excludes cancelled receipts and other years without subtracting expenses from turnover",()=>{
  const result=calculateYearSummary([
    {payment_date:"2026-07-10",status:"active",amount_agorot:12000},
    {payment_date:"2026-07-11",status:"cancelled",amount_agorot:14000},
    {payment_date:"2025-07-11",status:"active",amount_agorot:28000}
  ],[{expense_date:"2026-07-11",amount_agorot:5000},{expense_date:"2025-07-11",amount_agorot:4000}],2026);
  assert.deepEqual(result,{income:12000,spending:5000,balance:7000,receiptCount:1});
});
