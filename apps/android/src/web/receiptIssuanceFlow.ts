import type {Receipt} from "../domain/types";

// Persist only identifiers, never customer details. A network error after an
// irreversible RPC must keep the operation visible until it is reconciled.
export type PendingReceiptIssue={phase:"reserving"|"reserved"|"issuing"|"issued";reservationId?:string;receiptId?:string};
export interface ReceiptIssueStore{
 read():PendingReceiptIssue|null;
 write(value:PendingReceiptIssue):void;
 clear():void;
}
export interface ReceiptIssueOperations<Input>{
 prepare(input:Input):Promise<void>;
 newReservationId():string;
 reserve(reservationId:string):Promise<{reservationId:string}>;
 issue(reservationId:string,input:Input):Promise<Receipt>;
 findByReservation(reservationId:string):Promise<Receipt|null>;
 findById(receiptId:string):Promise<Receipt>;
 savePdf(receipt:Receipt):Promise<string>;
}

export class BrowserReceiptIssueFlow<Input>{
 private busy=false;
 private readonly store:ReceiptIssueStore;
 private readonly operations:ReceiptIssueOperations<Input>;
 constructor(store:ReceiptIssueStore,operations:ReceiptIssueOperations<Input>){this.store=store;this.operations=operations}

 async start(input:Input):Promise<{receipt:Receipt;pdfKey:string}>{
  if(this.busy)throw new Error("RECEIPT_ISSUE_IN_PROGRESS");
  if(this.store.read())throw new Error("RECEIPT_ISSUE_REQUIRES_RECOVERY");
  this.busy=true;
  try{
   await this.operations.prepare(input);
   if(this.store.read())throw new Error("RECEIPT_ISSUE_REQUIRES_RECOVERY");
   // Store the marker before contacting the number allocator. If its response
   // is lost, allocating another number automatically is unsafe.
   const reservationId=this.operations.newReservationId();
   this.store.write({phase:"reserving",reservationId});
   const reserved=await this.operations.reserve(reservationId);
   if(reserved.reservationId!==reservationId)throw new Error("RECEIPT_RESERVATION_MISMATCH");
   this.store.write({phase:"reserved",reservationId});
   this.store.write({phase:"issuing",reservationId});
   let receipt:Receipt;
   try{receipt=await this.operations.issue(reservationId,input)}
   catch(error){
    // The receipt might already exist even though the response was lost.
    try{receipt=await this.operations.findByReservation(reservationId) as Receipt}
    catch{throw new Error("RECEIPT_ISSUE_UNCERTAIN")} 
    if(!receipt)throw new Error("RECEIPT_ISSUE_UNCERTAIN");
   }
   this.store.write({phase:"issued",reservationId,receiptId:receipt.id});
   return await this.complete(receipt);
  }finally{this.busy=false}
 }

 // A retry never allocates a number and never calls the issuance RPC again.
 async recover():Promise<{receipt:Receipt;pdfKey:string}>{
  if(this.busy)throw new Error("RECEIPT_ISSUE_IN_PROGRESS");
  const pending=this.store.read();
  if(!pending)throw new Error("NO_RECEIPT_ISSUE_TO_RECOVER");
  if(!pending.reservationId)throw new Error("RECEIPT_RESERVATION_UNCERTAIN");
  this.busy=true;
  try{
   if(pending.phase==="reserving"||pending.phase==="reserved"){
    const reserved=await this.operations.reserve(pending.reservationId);
    if(reserved.reservationId!==pending.reservationId)throw new Error("RECEIPT_RESERVATION_MISMATCH");
    this.store.write({phase:"reserved",reservationId:pending.reservationId});
    throw new Error("RECEIPT_RESERVATION_READY_REENTER_DETAILS");
   }
   const receipt=pending.receiptId
    ?await this.operations.findById(pending.receiptId)
    :await this.operations.findByReservation(pending.reservationId);
   if(!receipt)throw new Error("RECEIPT_ISSUE_UNCERTAIN");
   this.store.write({phase:"issued",reservationId:pending.reservationId,receiptId:receipt.id});
   return await this.complete(receipt);
  }finally{this.busy=false}
 }

 // A reservation that was confirmed but never issued can be resumed with
 // freshly entered details. Do not persist private customer details locally.
 async resume(input:Input):Promise<{receipt:Receipt;pdfKey:string}>{
  if(this.busy)throw new Error("RECEIPT_ISSUE_IN_PROGRESS");
  const pending=this.store.read();
  if(!pending?.reservationId||!["reserving","reserved"].includes(pending.phase))throw new Error("RECEIPT_ISSUE_REQUIRES_RECOVERY");
  this.busy=true;
  try{
   await this.operations.prepare(input);
   const reserved=await this.operations.reserve(pending.reservationId);
   if(reserved.reservationId!==pending.reservationId)throw new Error("RECEIPT_RESERVATION_MISMATCH");
   this.store.write({phase:"reserved",reservationId:pending.reservationId});
   this.store.write({phase:"issuing",reservationId:pending.reservationId});
   let receipt:Receipt;
   try{receipt=await this.operations.issue(pending.reservationId,input)}
   catch{
    try{receipt=await this.operations.findByReservation(pending.reservationId) as Receipt}
    catch{throw new Error("RECEIPT_ISSUE_UNCERTAIN")}
    if(!receipt)throw new Error("RECEIPT_ISSUE_UNCERTAIN");
   }
   this.store.write({phase:"issued",reservationId:pending.reservationId,receiptId:receipt.id});
   return await this.complete(receipt);
  }finally{this.busy=false}
 }

 private async complete(receipt:Receipt){
  const pdfKey=await this.operations.savePdf(receipt);
  this.store.clear();
  return {receipt,pdfKey};
 }
}
