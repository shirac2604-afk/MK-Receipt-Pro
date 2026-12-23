import {createClient} from "@supabase/supabase-js";
import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,validateSupabasePublicConfig} from "../config/supabasePublic";

validateSupabasePublicConfig();

// A browser tab keeps its own session. Closing the tab clears the auth token;
// the browser never stores the business session in long-lived localStorage.
const memory=new Map<string,string>();
const storage={
  getItem(key:string){try{return sessionStorage.getItem(key)}catch{return memory.get(key)??null}},
  setItem(key:string,value:string){try{sessionStorage.setItem(key,value)}catch{memory.set(key,value)}},
  removeItem(key:string){try{sessionStorage.removeItem(key)}catch{memory.delete(key)}}
};

export const supabase=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{
  auth:{storage,storageKey:"mkreceiptpro.web.auth",autoRefreshToken:true,persistSession:true,detectSessionInUrl:false}
});
