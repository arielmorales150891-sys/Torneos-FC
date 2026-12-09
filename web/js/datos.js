/* Capa de datos: Supabase (lectura pública, escritura por RPC con código) y el código guardado en el navegador. */
import {SUPABASE_URL,SUPABASE_KEY} from './config.js';

const CODE_KEY='fc-codigo';
export const sb=window.supabase&&SUPABASE_URL?window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}):null;

export const getCode=()=>{try{return localStorage.getItem(CODE_KEY)||''}catch(e){return ''}};
export const setCode=c=>{try{c?localStorage.setItem(CODE_KEY,c):localStorage.removeItem(CODE_KEY)}catch(e){}};

/* updated_at es el token de versión: se compara con precisión de microsegundos (Date la pierde) */
export function tok(s){
  if(!s)return '';
  const m=String(s).match(/^(.*?)(?:\.(\d+))?([+-]\d\d(?::?\d\d)?|Z)?$/);
  const ms=Date.parse(m[1]+(m[3]?(m[3]==='Z'?'Z':m[3].length===3?m[3]+':00':m[3]):'Z'));
  return ms+'.'+((m[2]||'')+'000000').slice(0,6);
}

async function rpc(fn,args){const {data,error}=await sb.rpc(fn,args);if(error)throw error;return data}
export const verifyCode=code=>rpc('verify_code',{p_code:code});
export const saveTournament=(code,id,data,base)=>rpc('save_tournament',{p_code:code,p_id:id,p_data:data,p_base:base||null});
export const deleteTournament=(code,id)=>rpc('delete_tournament',{p_code:code,p_id:id});
export const saveDraw=(code,data)=>rpc('save_draw',{p_code:code,p_data:data});
export const signupStatus=(code,tid)=>rpc('signup_status',{p_code:code,p_tournament:tid});
export const setSignup=(code,tid,open)=>rpc('set_signup',{p_code:code,p_tournament:tid,p_open:open});
export const deleteRegistration=(code,id)=>rpc('delete_registration',{p_code:code,p_id:id});
export const signupInfo=tok=>rpc('signup_info',{p_token:tok});
export const register=(tok,name,teams)=>rpc('register',{p_token:tok,p_name:name,p_teams:teams});
export async function listRegistrations(tid){
  const {data,error}=await sb.from('registrations').select('id,tournament_id,name,teams,created_at').eq('tournament_id',tid).order('created_at');
  if(error)throw error;return data;
}

export async function listTournaments(full){
  const {data,error}=await sb.from('tournaments').select(full?'id,name,data,updated_at':'id,name').order('name');
  if(error)throw error;return data;
}
export async function getTournament(id){
  const {data,error}=await sb.from('tournaments').select('id,data,updated_at').eq('id',id).maybeSingle();
  if(error)throw error;return data;
}
export async function getDraw(){
  const {data,error}=await sb.from('draws').select('data,updated_at').eq('id','actual').maybeSingle();
  if(error)throw error;return data;
}

/* Escucha cambios de una tabla. El evento solo avisa: quien escucha vuelve a leer.
   onReady se llama cada vez que la suscripción queda activa (también al reconectar). */
export function watch(table,filter,onChange,onReady){
  const ch=sb.channel(table+':'+(filter||'todo')+':'+Math.random().toString(36).slice(2))
    .on('postgres_changes',{event:'*',schema:'public',table,...(filter?{filter}:{})},p=>onChange(p))
    .subscribe(s=>{if(s==='SUBSCRIBED'&&onReady)onReady()});
  return ()=>{try{sb.removeChannel(ch)}catch(e){}};
}

export const ERR={
  codigo_invalido:'Ese código no es válido.',
  demasiados_intentos:'Demasiados intentos fallidos. Espera unos minutos y vuelve a probar.',
  datos_invalidos:'Los datos del torneo no son válidos.',
  demasiado_grande:'El torneo es demasiado grande para guardarlo.',
  no_existe:'El torneo todavía no está guardado; espera un momento y vuelve a intentar.',
};
