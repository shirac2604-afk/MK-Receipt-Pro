export const MAX_EXPENSE_ATTACHMENT_BYTES=9*1024*1024;

export function validateDecodedPdf(buffer:ArrayBuffer,maxBytes:number=MAX_EXPENSE_ATTACHMENT_BYTES):ArrayBuffer{
 const bytes=new Uint8Array(buffer);
 if(bytes.byteLength<=0||bytes.byteLength>maxBytes)throw new Error("ATTACHMENT_TOO_LARGE");
 if(bytes.length<12||String.fromCharCode(...bytes.subarray(0,5))!=="%PDF-")throw new Error("ATTACHMENT_CONTENT_INVALID");
 const tail=bytes.subarray(Math.max(0,bytes.length-2048));
 if(!String.fromCharCode(...tail).includes("%%EOF"))throw new Error("ATTACHMENT_CONTENT_INVALID");
 return buffer;
}
