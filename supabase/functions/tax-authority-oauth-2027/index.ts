// Intentionally closed: registration, official OAuth and security approval are outstanding.
// No import of the review-only prototype. Even accidental deployment must not accept
// codes or refresh tokens, read secrets, or contact an upstream service.
Deno.serve((req)=>{
  const status=req.method==="POST"?503:405;
  const error=req.method==="POST"?"TAX_AUTHORITY_2027_BROKER_ON_HOLD":"METHOD_NOT_ALLOWED";
  return new Response(JSON.stringify({ok:false,error}),{status,headers:{
    "content-type":"application/json; charset=utf-8",
    "cache-control":"no-store",
  }});
});
