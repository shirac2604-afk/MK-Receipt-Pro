import React from "react";
import {Document,Font,Image,Page,Text,View,pdf} from "@react-pdf/renderer";
import type {Receipt} from "../domain/types";
import type {ReceiptBusinessProfile} from "../services/ReceiptPdfService";

const blue="#183b5a";
const regularFont="/fonts/rubik-hebrew-400-normal.woff";
const boldFont="/fonts/rubik-hebrew-700-normal.woff";
const money=(agorot:number)=>new Intl.NumberFormat("he-IL",{style:"currency",currency:"ILS",minimumFractionDigits:2}).format(agorot/100);
const date=(iso:string)=>new Intl.DateTimeFormat("he-IL",{year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(`${iso.slice(0,10)}T12:00:00`));
const dateTime=(iso:string)=>new Intl.DateTimeFormat("he-IL",{year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"}).format(new Date(iso));
const paymentLabels:Record<string,string>={cash:"מזומן",bank_transfer:"העברה בנקאית",bit:"Bit",paybox:"PayBox"};

// A browser PDF must provide actual bytes for the guarded Storage upload.
// Expo Print's web implementation only opens the print dialog.
export async function createBrowserReceiptPdf(
 receipt:Receipt,business:ReceiptBusinessProfile,
 fonts:{regular:string;bold:string}={regular:regularFont,bold:boldFont}
):Promise<Uint8Array>{
 if(receipt.status!=="active"||!Number.isSafeInteger(receipt.receiptNumber)||receipt.receiptNumber<=0||
    !Number.isSafeInteger(receipt.amountAgorot)||receipt.amountAgorot<=0)throw new Error("INVALID_RECEIPT_PDF_INPUT");
 if(business.logoDataUrl&&!/^data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(business.logoDataUrl))throw new Error("INVALID_BUSINESS_LOGO_DATA");
 Font.register({family:"MK-Rubik-Hebrew",fonts:[{src:fonts.regular,fontWeight:400},{src:fonts.bold,fontWeight:700}]});
 const h=React.createElement;
 const right={fontFamily:"MK-Rubik-Hebrew",direction:"rtl" as const,textAlign:"right" as const,color:blue};
 const text=(value:string,style:Record<string,unknown>={})=>h(Text,{style:{...right,fontSize:11,...style}},value);
 const row=(label:string,value:string)=>h(View,{style:{flexDirection:"row-reverse",justifyContent:"space-between",marginTop:7,borderBottom:"1pt solid #dfe7eb",paddingBottom:7}},
  text(label,{fontWeight:700}),text(value));
 const details=[business.address,business.phone,business.email].filter(Boolean).join(" · ");
 const footer=h(View,{fixed:true,style:{position:"absolute",bottom:36,left:40,right:40,borderTop:"1pt solid #dfe7eb",paddingTop:10}},
  text(`קבלה מספר ${receipt.receiptNumber}`,{fontSize:9}),
  text(business.slogan??"",{fontSize:9}),text("מסמך זה הופק באופן דיגיטלי ונשמר במערכת MK Receipt Pro",{fontSize:9}),
  text("קבלה דיגיטלית מאושרת",{fontSize:9,fontWeight:700}),
  ...(business.taxStatus==="עוסק פטור"?[text("עוסק פטור אינו רשאי להוציא חשבונית מס.",{fontSize:9})]:[]));
 const doc=h(Document,{language:"he",title:`קבלה ${receipt.receiptNumber}`},h(Page,{size:"A4",style:{padding:40,paddingBottom:100,backgroundColor:"#ffffff"}},
  footer,
  h(View,{style:{alignItems:"center",borderBottom:"3pt solid #4d76b8",paddingBottom:16}},
   ...(business.logoDataUrl?[h(Image,{src:business.logoDataUrl,style:{width:64,height:64,objectFit:"contain",marginBottom:5}})]:[]),
   text(business.businessName,{fontSize:22,fontWeight:700}),text(business.ownerName,{fontWeight:700}),
   text(business.taxStatus,{fontSize:9}),text(`מספר עסק: ${business.businessNumber}`,{fontSize:9}),
   ...(details?[text(details,{fontSize:9})]:[])),
  h(View,{style:{marginTop:26}},text(`קבלה מספר ${receipt.receiptNumber}`,{fontSize:20,fontWeight:700}),
   text(`תאריך הפקה: ${dateTime(receipt.issuedAt)}`),
   ...(business.taxStatus==="עוסק פטור"?[text("מסמך תקבול לעוסק פטור",{fontSize:9})]:[])),
  h(View,{style:{marginTop:18}},row("לכבוד",receipt.clientName),
   ...(receipt.clientPhone?[row("טלפון",receipt.clientPhone)]:[]),
   ...(receipt.clientEmail?[row("דוא״ל",receipt.clientEmail)]:[])),
  h(View,{style:{marginTop:26}},
   h(View,{style:{borderBottom:"1pt solid #dfe7eb",paddingBottom:7}},
    text("תיאור",{fontWeight:700}),text(receipt.description,{marginTop:6})),
   row("סכום שהתקבל",money(receipt.amountAgorot))),
  h(View,{style:{marginTop:26}},text("פרטי התשלום",{fontSize:13,fontWeight:700}),
   row("אמצעי תשלום",paymentLabels[receipt.paymentMethod]??receipt.paymentMethod),
   row("תאריך תשלום",date(receipt.paymentDate)),
   ...(receipt.referenceNumber?[row("אסמכתה",receipt.referenceNumber)]:[])),
  h(View,{wrap:false,style:{marginTop:36,backgroundColor:"#4d76b8",padding:12}},
   text(`סך הכול: ${money(receipt.amountAgorot)}`,{color:"#ffffff",fontSize:16,fontWeight:700}))
 ));
 const blob=await pdf(doc).toBlob();
 const bytes=new Uint8Array(await blob.arrayBuffer());
 if(blob.type!=="application/pdf"||bytes.length<1000||new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-")
  throw new Error("PDF_GENERATION_FAILED");
 return bytes;
}
