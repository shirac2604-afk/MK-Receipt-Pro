import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import vm from "node:vm";
import ts from "typescript";

// Run the actual repository method with a small in-memory Supabase adapter.
// No test business, receipt, or attachment is written to a real project.
const business="a1383149-793c-4eab-a540-176c0549b79b";
const otherBusiness="b1383149-793c-4eab-a540-176c0549b79b";
const initial={
 id:"00000000-0000-4000-8000-000000000001",business_id:business,
 expense_date:"2026-12-01",supplier_name:"Dummy supplier",amount_agorot:12000,
 category:"Other",payment_method:"cash",notes:"Original note",
 attachment_storage_key:`${business}/expenses/dummy.pdf`,attachment_original_name:"dummy.pdf",
 created_at:"2026-12-01T10:00:00Z",updated_at:"2026-12-01T10:00:00Z"
};
const foreign={...initial,id:"00000000-0000-4000-8000-000000000002",business_id:otherBusiness,
 attachment_storage_key:`${otherBusiness}/expenses/dummy.pdf`};
let rows=[];
let lastQuery;
const supabase={from(table){
 const query={table,filters:[],fields:null,
  update(fields){this.fields=fields;return this},
  eq(column,value){this.filters.push([column,value]);return this},
  select(){return this},
  async maybeSingle(){
   lastQuery={table:this.table,filters:this.filters,fields:this.fields};
   const row=rows.find(candidate=>this.filters.every(([column,value])=>candidate[column]===value));
   if(!row)return {data:null,error:null};
   Object.assign(row,this.fields);
   return {data:{...row},error:null};
  }
 };
 return query;
}};
const source=readFileSync(new URL("../src/data/supabase/LiveDataRepository.ts",import.meta.url),"utf8");
const javascript=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const module={exports:{}};
vm.runInNewContext(javascript,{module,exports:module.exports,require(name){
 if(name==="../../lib/supabase")return {supabase};
 throw new Error(`Unexpected dependency: ${name}`);
}});
const repository=new module.exports.LiveDataRepository(business);
const changes={expenseDate:"2026-12-02",supplierName:"Updated dummy supplier",amountAgorot:14000,category:"Supplies",notes:"Updated note"};

test("expense edit limits the write to the selected business and keeps the attachment",async()=>{
 rows=[{...initial},{...foreign}];
 const result=await repository.updateExpense({id:initial.id,updatedAt:initial.updated_at},changes);
 assert.equal(lastQuery.table,"expenses");
 assert.deepEqual(Array.from(lastQuery.filters,([column,value])=>[column,value]),[
  ["business_id",business],["id",initial.id],["updated_at",initial.updated_at]
 ]);
 assert.deepEqual(Object.keys(lastQuery.fields).sort(),[
  "amount_agorot","category","expense_date","notes","supplier_name","updated_at"
 ]);
 assert.equal(result.amountAgorot,14000);
 assert.equal(rows[0].attachment_storage_key,initial.attachment_storage_key);
 assert.equal(rows[0].attachment_original_name,initial.attachment_original_name);
 assert.equal(rows[0].payment_method,initial.payment_method);
 assert.deepEqual(rows[1],foreign);
});

test("expense edit rejects another business and a stale version without changing either row",async()=>{
 rows=[{...initial},{...foreign}];
 await assert.rejects(repository.updateExpense({id:foreign.id,updatedAt:foreign.updated_at},changes),/EXPENSE_CHANGED/);
 await assert.rejects(repository.updateExpense({id:initial.id,updatedAt:"2026-11-30T10:00:00Z"},changes),/EXPENSE_CHANGED/);
 assert.deepEqual(rows,[initial,foreign]);
});
