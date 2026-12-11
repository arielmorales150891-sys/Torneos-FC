/* Interfaz de Torneos: vistas y eventos del prototipo; el almacenamiento pasa a Supabase (datos.js). */
import {LET,uid,esc,shuffle,lines,clean,blank,newPart,FMT,part,label,byId,played,sorted,res,leg2,winner,agg,srcLabel,nameOf,mKeys,hits,deps,table,seedOrder,roundName,legsOf,setLegs,valid,estimate,generate,optimize,champion,MAXLIVE,liveIds,liveL,clash,needPens,blocked,resolvedCount} from './logica.js';
import {sb,getCode,setCode,tok,verifyCode,saveTournament,deleteTournament,saveDraw,listTournaments,getTournament,getDraw,watch,ERR,
  listRegistrations,signupStatus,setSignup,deleteRegistration} from './datos.js';
import {KINDS,kindOf,sortear,prefTeams} from './sorteo.js';
import {createStage} from './sorteo-vivo.js';
import {createSignup} from './inscripcion.js';
import {createBracket} from './llaves.js';
import {drawTournament,seedFits,LVL_DEF} from './sorteo-torneo.js';
import {createTournamentStage} from './sorteo-torneo-vivo.js';

const KEY='fc-torneos-v2';
const $=s=>document.querySelector(s);
const shareBase=()=>location.origin+location.pathname;
let db={cur:null,list:[]},view='cal',hidePlayed=false,cur=null,tt=null;
try{const s=localStorage.getItem(KEY);if(s){const d=JSON.parse(s);if(d&&typeof d.cur==='string')db.cur=d.cur}}catch(e){}
/* modo: 'own' = organizador (edita, con código); 'view' = participantes (solo lectura, en vivo) */
const viewId=()=>{const h=location.hash.slice(1);return /^ver-[a-z0-9]+$/.test(h)?h.slice(4):null};
const isDrawHash=()=>location.hash==='#sorteo';
const koId=()=>{const m=location.hash.match(/^#llaves-([a-z0-9]+)$/);return m?m[1]:null};
const tdId=()=>{const m=location.hash.match(/^#sorteo-([a-z0-9]+)$/);return m?m[1]:null};
const signupToken=()=>{const m=location.hash.match(/^#inscripcion-([a-z0-9]{16})$/);return m?m[1]:null};
const stage=createStage(),signup=createSignup();
const bracket=createBracket(),tstage=createTournamentStage();
/* Las llaves a pantalla completa se recalculan al girar el celular, cambiar el tamaño o entrar en pantalla completa. */
let krt=null;const kfit=()=>{if(document.body.classList.contains('kmode')){clearTimeout(krt);krt=setTimeout(render,120)}};
window.addEventListener('resize',kfit);document.addEventListener('fullscreenchange',kfit);
let vd=null,vdOk=false,dst=null;
let code=getCode(),me='',owner=!!code&&!!sb;
let mode=(viewId()||koId()||tdId()||isDrawHash()||signupToken()||!owner)?'view':'own',vt=null,vList=null,vMsg='Cargando torneo…',vAt=null,unsub=null,ownUnsub=null,sync='',ready=false,stale=false;
const ver=new Map(); /* id del torneo → updated_at leído del servidor (token de versión) */
const saveLocal=()=>{try{localStorage.setItem(KEY,JSON.stringify({cur:db.cur}))}catch(e){}};
const save=()=>{if(mode==='view')return;const t=T();if(t)t.upd=Date.now();saveLocal();queueSync(t)};
const T=()=>mode==='view'?vt:db.list.find(t=>t.id===db.cur);
const D=()=>db.draw||(db.draw={mode:'ind',kind:'equipos',src:'',names:'',teams:'',rep:false,res:null,n:0});

/* ---------- sincronización con Supabase ---------- */
const pend=new Set();let st=null,busy=false;
function queueSync(t){if(!sb||!owner||!t)return;pend.add(t.id);clearTimeout(st);sync='saving';syncTxt();st=setTimeout(flush,700)}
async function flush(){
  if(busy){clearTimeout(st);st=setTimeout(flush,500);return}busy=true;let retry=0;
  for(const id of [...pend]){pend.delete(id);const t=db.list.find(x=>x.id===id);if(!t)continue;
    let r;try{r=await saveTournament(code,id,t,ver.get(id))}catch(e){pend.add(id);sync='err';retry=5000;continue}
    if(r.ok){ver.set(id,r.updated_at);sync='ok';continue}
    if(r.error==='conflicto'){pend.delete(id);const n=clean(r.data);if(n){replaceT(n,r.updated_at);toast(`Otro organizador cambió «${n.name||'Torneo'}»; se cargó su versión.`)}sync='ok';continue}
    if(r.error==='borrado'){pend.delete(id);dropT(id);toast(`Otro organizador borró «${t.name||'Torneo'}».`);sync='ok';continue}
    if(r.error==='codigo_invalido'){busy=false;logout('Tu código ya no es válido. Pide uno nuevo al organizador.');return}
    if(r.error==='demasiados_intentos'){pend.add(id);retry=60000}
    sync='err';toast(ERR[r.error]||'No se pudieron guardar los cambios.');
  }
  busy=false;syncTxt();
  if(retry&&pend.size){clearTimeout(st);st=setTimeout(flush,retry)}
}
function replaceT(n,at){const i=db.list.findIndex(x=>x.id===n.id);if(i<0)db.list.push(n);else db.list[i]=n;ver.set(n.id,at);softRender()}
function dropT(id){db.list=db.list.filter(x=>x.id!==id);ver.delete(id);pend.delete(id);if(db.cur===id)db.cur=null;softRender()}
/* re-dibuja sin quitarle el foco a quien está escribiendo */
function softRender(){const a=document.activeElement;if(a&&$('#app').contains(a)&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)){stale=true;return}render()}
document.addEventListener('focusout',()=>{if(stale)setTimeout(()=>{const a=document.activeElement;if(stale&&!(a&&$('#app').contains(a)&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))){stale=false;render()}},0)});
function syncTxt(){const e=$('#syncs');if(e)e.textContent=!sb?'Sin conexión con la base de datos.':sync==='saving'?'Guardando cambios…':sync==='err'?'No se pudieron guardar los cambios. Se reintentará; revisa tu conexión.':'Guardado. Los participantes ven esta versión.'}
/* los guardados del sorteo van en fila: si dos salen casi juntos, el más viejo no puede pisar al nuevo */
let dq=Promise.resolve();
function syncDraw(now){if(!sb||!owner)return;clearTimeout(dst);dst=setTimeout(()=>{const snap=JSON.parse(JSON.stringify(D()));dq=dq.then(async()=>{
  try{const r=await saveDraw(code,snap);if(!r.ok){if(r.error==='codigo_invalido')return logout('Tu código ya no es válido. Pide uno nuevo al organizador.');toast(ERR[r.error]||'No se pudo publicar el sorteo en vivo.')}}
  catch(e){toast('No se pudo publicar el sorteo en vivo.')}})},now?0:700)}
async function delRemote(id){
  pend.delete(id);ver.delete(id);
  try{const r=await deleteTournament(code,id);if(!r.ok)toast(ERR[r.error]||'No se pudo borrar en línea.')}catch(e){toast('No se pudo borrar en línea; revisa tu conexión.')}
}
/* cambio remoto de un torneo mientras se organiza */
async function onRemote(id){
  if(pend.has(id))return; /* hay cambios propios sin guardar: el guardado detectará el conflicto */
  if(busy){setTimeout(()=>onRemote(id),600);return}
  try{
    const r=await getTournament(id);if(pend.has(id))return;if(busy){setTimeout(()=>onRemote(id),600);return}
    if(!r){if(ver.has(id))dropT(id);return}
    if(tok(r.updated_at)===tok(ver.get(id)))return;
    const n=clean(r.data);if(n)replaceT(n,r.updated_at);
  }catch(e){}
}
async function loadOwner(){
  if(ownUnsub){ownUnsub();ownUnsub=null}
  try{
    const [rows,dr]=await Promise.all([listTournaments(true),getDraw()]);
    const local=db.list.filter(x=>!ver.has(x.id));
    db.list=[];ver.clear();
    rows.forEach(r=>{const t=clean(r.data);if(t){db.list.push(t);ver.set(t.id,r.updated_at)}});
    local.forEach(t=>{db.list.push(t);queueSync(t)});
    if(dr&&dr.data&&!db.draw)db.draw=dr.data;
    if(!T()&&db.list.length)db.cur=db.list[0].id;
  }catch(e){toast('No se pudieron cargar los torneos. Revisa tu conexión.')}
  ready=true;render();
  ownUnsub=watch('tournaments',null,p=>{const id=(p.new&&p.new.id)||(p.old&&p.old.id);if(id)onRemote(id)},null);
  if(regUnsub)regUnsub();
  regUnsub=watch('registrations',null,onRegChange,()=>{for(const id of [...regs.keys()])regs.delete(id);softRender()});
}
function startView(){
  if(unsub){try{unsub()}catch(e){}unsub=null}
  vt=null;vList=null;vMsg='Cargando torneo…';view='live';
  if(!sb){vMsg='No se pudo conectar con la base de datos.';render();return}
  if(signupToken()){render();return}
  if(isDrawHash()){vd=null;vdOk=false;vMsg='Cargando sorteo…';render();
    const tm2=setTimeout(()=>{if(!vdOk){vMsg='No se pudo cargar el sorteo. Revisa tu conexión.';render()}},10000);
    const load=()=>getDraw().then(r=>{clearTimeout(tm2);vdOk=true;vd=r?r.data:null;render()},()=>{});
    unsub=watch('draws','id=eq.actual',load,load);load();
    return}
  render();
  if(koId())bracket.reset();
  const id=viewId()||koId()||tdId(),tm=setTimeout(()=>{if(!vt&&!vList){vMsg='No se pudo cargar. Revisa el enlace y tu conexión.';render()}},10000);
  if(id){
    let lt=null;
    const load=()=>getTournament(id).then(r=>{clearTimeout(tm);
      if(r){vt=clean(r.data);vAt=new Date()}else{vt=null;vMsg='Este torneo no está publicado o fue borrado.'}
      render()},()=>{});
    unsub=watch('tournaments','id=eq.'+id,()=>{clearTimeout(lt);lt=setTimeout(load,250)},load);load();
  }else{
    listTournaments(false).then(q=>{clearTimeout(tm);vList=q;render()},()=>{clearTimeout(tm);vMsg='No se pudieron cargar los torneos.';render()});
  }
}
/* ---------- inscripciones (organizador) ---------- */
const regs=new Map(); /* id del torneo → inscritos (null mientras carga) */
const sup=new Map();  /* id del torneo → {open, token} del formulario (null mientras carga) */
let regUnsub=null,delReg=null;
async function loadRegs(tid){
  if(!tid||regs.get(tid)!==undefined)return;
  regs.set(tid,null);
  try{regs.set(tid,await listRegistrations(tid))}catch(e){regs.set(tid,[])}
  refreshSrc();softRender();
}
async function loadSup(tid){
  sup.set(tid,null);
  try{const r=await signupStatus(code,tid);
    if(!r.ok&&r.error==='codigo_invalido')return logout('Tu código ya no es válido. Pide uno nuevo al organizador.');
    sup.set(tid,r.ok?{open:r.open,token:r.token}:{open:false,token:null});
  }catch(e){sup.set(tid,{open:false,token:null})}
  softRender();
}
function onRegChange(p){
  if(p.eventType==='INSERT'&&p.new){const r=p.new,a=regs.get(r.tournament_id);if(Array.isArray(a)&&!a.some(x=>x.id===r.id))a.push(r)}
  else if(p.eventType==='DELETE'&&p.old){for(const [k,a] of regs)if(Array.isArray(a))regs.set(k,a.filter(x=>x.id!==p.old.id))}
  else return;
  refreshSrc();if(mode==='own'&&(view==='setup'||view==='draw'))softRender();
}
/* el sorteo que toma nombres de las inscripciones se mantiene al día */
function refreshSrc(now){
  const d=db.draw;if(!d||!d.src)return;const rs=regs.get(d.src);if(!Array.isArray(rs))return;
  const nm=rs.map(r=>r.name).join('\n');
  if(nm!==d.names){d.names=nm;saveLocal();syncDraw();if(!now&&mode==='own'&&view==='draw')softRender()}
}
async function ensureSaved(t){
  if(ver.has(t.id))return true;
  pend.add(t.id);clearTimeout(st);
  for(let i=0;i<30&&!ver.has(t.id);i++){if(!busy&&pend.has(t.id))await flush();else await new Promise(r=>setTimeout(r,200))}
  return ver.has(t.id);
}
async function toggleSignup(t,open){
  if(!t||!sb)return;
  if(open&&!(await ensureSaved(t)))return toast('No se pudo guardar el torneo. Revisa tu conexión.');
  let r;try{r=await setSignup(code,t.id,open)}catch(e){return toast('No se pudo cambiar. Revisa tu conexión.')}
  if(!r.ok){if(r.error==='codigo_invalido')return logout('Tu código ya no es válido. Pide uno nuevo al organizador.');return toast(ERR[r.error]||'No se pudo cambiar el estado de las inscripciones.')}
  sup.set(t.id,{open:r.open,token:r.token});render();toast(open?'Inscripciones abiertas: comparte el enlace.':'Inscripciones cerradas.');
}
async function removeReg(id){
  let r;try{r=await deleteRegistration(code,id)}catch(e){return toast('No se pudo quitar. Revisa tu conexión.')}
  if(!r.ok){if(r.error==='codigo_invalido')return logout('Tu código ya no es válido. Pide uno nuevo al organizador.');return toast(ERR[r.error]||'No se pudo quitar.')}
  for(const [k,a] of regs)if(Array.isArray(a))regs.set(k,a.filter(x=>x.id!==id));
  refreshSrc();render();toast('Inscrito quitado.');
}
function addRegs(t){
  const rs=regs.get(t.id);if(!Array.isArray(rs)||t.started)return;
  const have=new Set(t.parts.flatMap(p=>[p.p1,p.p2]).map(x=>String(x||'').trim().toLowerCase()).filter(Boolean));
  const nuevos=rs.map(r=>r.name).filter(n=>!have.has(n.toLowerCase()));
  if(!nuevos.length)return toast('Todos los inscritos ya están en la lista.');
  t.parts=t.parts.filter(p=>p.p1.trim());
  let msg=`Se agregaron ${nuevos.length} inscritos.`;
  if(t.mode==='pairs'){const s=shuffle(nuevos);for(let i=0;i+1<s.length;i+=2)t.parts.push({...newPart(),p1:s[i],p2:s[i+1]});if(s.length%2)msg+=` ${s[s.length-1]} quedó sin pareja.`}
  else nuevos.forEach(x=>t.parts.push({...newPart(),p1:x}));
  save();render();toast(msg);
}
function vSignup(t){
  if(!sb)return '';
  if(!sup.has(t.id))loadSup(t.id);
  if(regs.get(t.id)===undefined)loadRegs(t.id);
  const s=sup.get(t.id),rs=regs.get(t.id),url=s&&s.token?shareBase()+'#inscripcion-'+s.token:'';
  const st=s==null?'':s.open?'<b class="tag">Abiertas</b>':'<b class="tag off">Cerradas</b>';
  const ctl=s==null?'<p class="hint">Cargando…</p>':s.open
    ?`<div class="link"><input id="ilink" readonly value="${esc(url)}" aria-label="Enlace del formulario de inscripción"><button class="btn pri" data-act="icopy">Copiar</button></div>
<div class="seg"><a class="btn lk" href="${esc(url)}" target="_blank" rel="noopener">Ver formulario</a><button class="btn" data-act="iclose">Cerrar inscripciones</button></div>`
    :`<div class="seg"><button class="btn pri" data-act="iopen">${s.token?'Reabrir inscripciones':'Abrir inscripciones'}</button></div>`;
  const list=!Array.isArray(rs)?'':rs.length
    ?`<ol class="rlist">${rs.map(r=>`<li><span class="rn"><b>${esc(r.name)}</b>${r.teams&&r.teams.length?`<span class="tm">${esc(r.teams.join(' · '))}</span>`:''}</span><button class="btn ic" data-act="idel" data-id="${esc(r.id)}" aria-label="Quitar a ${esc(r.name)}">×</button></li>`).join('')}</ol>`
    :'<p class="hint">Todavía no hay inscritos.</p>';
  const acts=Array.isArray(rs)&&rs.length?`<div class="seg">${t.started||finalOk(t)?'':`<button class="btn" data-act="iadd">Agregar inscritos a ${t.mode==='pairs'?'parejas':'participantes'}</button>`}<button class="btn" data-act="isort">Usar en el sorteo</button></div>`:'';
  return `<section class="card"><div class="sum"><h2>Inscripciones${Array.isArray(rs)?` (${rs.length})`:''}</h2>${st}</div>
<p class="hint">Comparte un formulario para que cada participante se inscriba con su nombre y sus equipos favoritos. La preferencia no influye en el sorteo.</p>${ctl}${list}${acts}</section>`;
}
/* ---------- acceso de organizador ---------- */
/* Las vistas públicas no muestran ninguna entrada de organizador: se entra abriendo …/#organizador. */
const isOrgHash=()=>location.hash==='#organizador';
const navX=()=>'';
function orgEntry(){if(!isOrgHash())return;if(owner){location.hash='';return}if(sb)openLogin()}
function openLogin(){
  modal(`<h3>Entrar como organizador</h3><p class="hint">Escribe el código que te dieron. Este navegador lo recordará hasta que salgas.</p>
<label class="fld"><span>Código de acceso</span><input id="codeIn" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="xxxx-xxxx-xxxx"></label><p class="err" id="merr"></p>
<div class="mrow"><button class="btn" data-act="close">Cancelar</button><button class="btn pri" data-act="doLogin">Entrar</button></div>`);
  $('#codeIn').focus();
}
async function doLogin(){
  const c=$('#codeIn').value.trim(),er=$('#merr');if(!c)return er.textContent='Escribe el código.';
  er.textContent='Comprobando…';
  let r;try{r=await verifyCode(c)}catch(e){return er.textContent='No se pudo comprobar. Revisa tu conexión.'}
  if(!r.ok)return er.textContent=ERR[r.error]||'No se pudo comprobar el código.';
  code=c;setCode(c);me=r.label;owner=true;close();toast('Hola, '+me+'. Ya puedes organizar.');
  if(viewId()||isDrawHash()||koId()||tdId()||isOrgHash()){location.hash='';return}
  mode='own';if(unsub){try{unsub()}catch(e){}unsub=null}view='cal';ready=false;render();loadOwner();
}
function logout(msg){
  setCode('');code='';me='';owner=false;pend.clear();clearTimeout(st);ver.clear();
  if(ownUnsub){ownUnsub();ownUnsub=null}
  if(regUnsub){regUnsub();regUnsub=null}regs.clear();sup.clear();
  db={cur:db.cur,list:[]};mode='view';close();startView();if(msg)toast(msg);
}
/* respaldo del prototipo: un torneo suelto o el volcado completo {cur, list, draw} */
function importBackup(txt){
  const d=JSON.parse(txt),items=d&&Array.isArray(d.list)?d.list:[d],out=[];
  for(const x of items){const t=clean(x&&typeof x==='object'?JSON.parse(JSON.stringify(x)):null);if(!t)continue;
    t.id=uid();t.name=(t.name||'Torneo')+' (importado)';out.push(t)}
  if(!out.length)throw 0;return out;
}

/* ---------- vistas (del prototipo) ---------- */
function side(t,s){
  const id=res(t,s);
  if(!id)return `<span class="nm ph">${esc(srcLabel(t,s))}</span>`;
  const p=part(t,id);return `<span class="nm">${esc(label(t,p))}</span>${p.team?`<span class="tm">${esc(p.team)}</span>`:''}`;
}
function meta(t,m){
  const iv=x=>x===2?' · Vuelta':' · Ida';
  if(m.st==='liga')return 'Liga'+(t.legs===2?iv(m.leg):'');
  if(m.st==='grupo')return 'Grupo '+m.g+(t.legs===2?iv(m.leg):'');
  return m.lbl+(m.leg2of?' · Vuelta':leg2(t,m)?' · Ida':'');
}
const scoreH=m=>played(m)?`${esc(m.sa)} – ${esc(m.sb)}${m.pa!=null?`<small>${esc(m.pa)}-${esc(m.pb)} pen.</small>`:''}`:'vs';
function vCal(t,ro){
  const all=sorted(t),K=all.map(m=>mKeys(t,m)),done=all.filter(played).length;
  const nx=all.find(m=>!played(m)&&res(t,m.A)&&res(t,m.B)),lvs=liveL(t);
  let warns=0,rows='';
  all.forEach((m,i)=>{
    const w=i>0&&hits(K[i-1],K[i]);if(w)warns++;
    if(hidePlayed&&played(m))return;
    let wt='';
    if(w){const real=[...K[i]].filter(k=>K[i-1].has(k)&&part(t,k));wt=real.length?real.map(k=>label(t,part(t,k))).join(' y ')+(real.length>1?' juegan':' juega')+' dos seguidos':'Podría jugar dos seguidos, según el resultado anterior'}
    const ready=!!(res(t,m.A)&&res(t,m.B)),pl=played(m),isL=lvs.includes(m),isN=!lvs.length&&m===nx,canL=isL||(lvs.length<MAXLIVE&&!clash(t,m,lvs));
    const acts=ro?'':`<div class="acts">${pl?'':`<button class="btn ic" data-act="up" data-id="${m.id}" aria-label="Subir" ${i===0?'disabled':''}>↑</button><button class="btn ic" data-act="down" data-id="${m.id}" aria-label="Bajar" ${i===all.length-1?'disabled':''}>↓</button><button class="btn ic" data-act="swap" data-id="${m.id}" aria-label="Invertir local y visita">⇄</button><button class="btn" data-act="live" data-id="${m.id}" ${ready&&canL?'':'disabled'} title="${canL?'':(lvs.length>=MAXLIVE?'Ya hay '+MAXLIVE+' partidos en juego':'Uno de estos jugadores ya está en juego')}">${isL?'Quitar en juego':'En juego'}</button>`}<button class="btn${ready&&!pl?' pri':''}" data-act="res" data-id="${m.id}" ${ready?'':'disabled'}>${pl?'Editar':'Resultado'}</button></div>`;
    rows+=`<li class="row${pl?' done':''}${isN?' next':''}${isL?' live':''}${w&&!ro?' warn':''}"${ro?' style="grid-template-columns:56px minmax(0,1fr)"':''}><div class="num">${i+1}</div>
<div><div class="meta">${esc(meta(t,m))}${isL?'<b class="tag live">En juego</b>':isN?'<b class="tag">Siguiente</b>':''}</div>
<div class="vs"><div class="sd">${side(t,m.A)}</div><div class="sc">${scoreH(m)}</div><div class="sd r">${side(t,m.B)}</div></div>
${w&&!ro?`<div class="wn">${esc(wt)}</div>`:''}</div>${acts}</li>`;
  });
  const sig=all.map(m=>m.id).join(),same=t.proof&&t.proof.sig===sig;
  const st=warns===0?'<span class="ok">Nadie juega dos partidos seguidos.</span>':
    `${warns} ${warns===1?'vez alguien juega':'veces alguien juega'} dos seguidos. ${same?(t.proof.proven?'Es el mínimo posible: ningún orden lo evita.':'Es el mejor orden encontrado.'):'El orden fue editado a mano.'}`;
  const ch=champion(t);
  return `${ch?`<div class="champ"><span>Campeón</span><span class="cd">${esc(label(t,ch))}</span>${ch.team?`<span>${esc(ch.team)}</span>`:''}</div>`:''}
<section class="card"><div class="sum"><div><div class="big">${done} de ${all.length}</div><span class="hint">partidos jugados</span></div>
<div class="seg">${ro?'':'<button class="btn" data-act="opt">Optimizar orden</button>'}<button class="btn" data-act="hide">${hidePlayed?'Mostrar jugados':'Ocultar jugados'}</button></div></div>
${ro?'':`<p class="hint">${st} Usa ↑ ↓ para mover partidos pendientes; los jugados quedan fijos. Marca «En juego» (hasta 4 a la vez) para que los participantes vean qué se está jugando.${lvs.length?` En juego ahora: ${lvs.length} de ${MAXLIVE}.`:''}</p><p class="hint" id="syncs"></p>`}</section>
<ol class="cal">${rows||'<li class="hint">No hay partidos para mostrar.</li>'}</ol>`;
}
function vLive(t){
  const all=sorted(t),lvs=liveL(t),nx=all.find(m=>!played(m)&&res(t,m.A)&&res(t,m.B));
  const heroes=lvs.length?lvs:(nx?[nx]:[]);
  const after=all.filter(m=>!played(m)&&!heroes.includes(m)).slice(0,4),last=all.filter(played).slice(-4).reverse();
  const mini=ms=>`<ul class="mini">${ms.map(m=>`<li><div class="sd">${side(t,m.A)}</div><div class="sc">${scoreH(m)}</div><div class="sd r">${side(t,m.B)}</div></li>`).join('')}</ul>`;
  const ch=champion(t),done=all.filter(played).length,on=lvs.length>0;
  return `${ch?`<div class="champ"><span>Campeón</span><span class="cd">${esc(label(t,ch))}</span>${ch.team?`<span>${esc(ch.team)}</span>`:''}</div>`:''}
${heroes.length?`<div class="heroes${heroes.length>1?' multi':''}">${heroes.map((m,i)=>`<section class="hero${on?' on':''}"><div class="meta"><b class="tag${on?' live':''}">${on?(heroes.length>1?'En juego · Consola '+(i+1):'En juego ahora'):'Próximo partido'}</b>${esc(meta(t,m))}</div>
<div class="vs"><div class="sd">${side(t,m.A)}</div><div class="sc">vs</div><div class="sd r">${side(t,m.B)}</div></div></section>`).join('')}</div>`:''}
<section class="card"><div class="sum"><div><div class="big">${done} de ${all.length}</div><span class="hint">partidos jugados</span></div><span class="hint">${vAt?'Actualizado '+vAt.toLocaleTimeString('es',{hour:'2-digit',minute:'2-digit'}):''} · se actualiza solo</span></div></section>
${after.length?`<section class="card"><h2>Después</h2>${mini(after)}</section>`:''}
${last.length?`<section class="card"><h2>Últimos resultados</h2>${mini(last)}</section>`:''}`;
}
function tbl(t,g,q,title){
  const r=table(t,g);
  return `<section class="card"><h2>${esc(title)}</h2><div class="scroll"><table><thead><tr><th>#</th><th>${t.mode==='pairs'?'Pareja':'Jugador'}</th><th>PJ</th><th>G</th><th>E</th><th>P</th><th>GF</th><th>GC</th><th>DG</th><th>Pts</th></tr></thead><tbody>${
    r.map((x,i)=>{const p=part(t,x.id);return `<tr class="${i<q?'q':''}"><td>${i+1}</td><td><b>${esc(label(t,p))}</b>${p.team?` <span class="tm">${esc(p.team)}</span>`:''}</td><td>${x.pj}</td><td>${x.g}</td><td>${x.e}</td><td>${x.p}</td><td>${x.gf}</td><td>${x.gc}</td><td>${x.gf-x.gc}</td><td class="pts">${x.pts}</td></tr>`}).join('')
  }</tbody></table></div>${q?`<p class="hint">Sombreados: posiciones que clasifican a las llaves.</p>`:''}</section>`;
}
function vTab(t){
  if(t.format==='groups')return Object.keys(t.groupsMap||{}).map(g=>tbl(t,g,t.adv,'Grupo '+g)).join('');
  return tbl(t,'L',t.format==='leagueko'?t.koSize:0,'Tabla de la liga');
}
function vKO(t,ro){
  const ko=t.matches.filter(m=>m.st==='elim'&&!m.leg2of),R=Math.max(...ko.map(m=>m.rd));
  const card=m=>{const w=winner(t,m),a=res(t,m.A),b=res(t,m.B),g=agg(t,m);
    const ln=(s,id,goals,pen)=>`<div class="ln${w&&w===id?' win':''}"><span>${id?esc(label(t,part(t,id))):`<i class="hint">${esc(srcLabel(t,s))}</i>`}</span><b>${esc(goals??'')}${pen!=null?` (${esc(pen)})`:''}</b></div>`;
    const note=g&&g.legs?`<div class="lbl">${g.two?'Global':'Ida jugada'}</div>`:'';
    return `<div class="bm"><div class="lbl">${esc(m.lbl)}${leg2(t,m)?' · ida y vuelta':''}</div>${ln(m.A,a,g&&g.a,g&&g.pa)}${ln(m.B,b,g&&g.b,g&&g.pb)}${note}</div>`};
  const ctl=(k,txt)=>{if(ro)return '';const n=legsOf(t,k);return `<div class="kl">${txt?`<span>${txt}</span>`:''}<div class="seg sm"><button data-act="klegs" data-k="${k}" data-v="1" class="${n===1?'on':''}">1 partido</button><button data-act="klegs" data-k="${k}" data-v="2" class="${n===2?'on':''}">Ida y vuelta</button></div></div>`};
  let cols='';
  for(let r=0;r<=R;r++){const ms=ko.filter(m=>m.rd===r&&!m.third),th=ko.find(m=>m.rd===r&&m.third);if(!ms.length)continue;
    const nm=roundName(Math.pow(2,R-r+1));
    cols+=`<div class="rcol"><div class="rh"><h3>${esc(nm)}</h3>${ctl(String(r),'')}</div><div class="rc">${ms.map(card).join('')}${th?`<div class="rh">${ctl('third','3er lugar')}</div>`+card(th):''}</div></div>`}
  const ch=champion(t);
  return `${ch?`<div class="champ"><span>Campeón</span><span class="cd">${esc(label(t,ch))}</span></div>`:''}<section class="card"><div class="sum"><h2>Llaves</h2><a class="btn pri lk" href="#llaves-${esc(t.id)}" target="_blank" rel="noopener">Abrir llaves en vivo ↗</a></div>${ro?'':'<p class="hint">Elige por ronda si se juega a 1 partido o ida y vuelta. Puedes cambiarlo con el torneo en curso mientras la ronda siguiente no tenga resultados. En ida y vuelta gana el global; si empata, penales en la vuelta.</p>'}<div class="scroll"><div class="bracket">${cols}</div></div></section>`;
}
function drawCards(r,anim){
  return `<div class="dgrid">${r.units.map((u,i)=>`<div class="dcard${anim?'':' still'}" style="--i:${i}"><small>${r.pairs?'Pareja':'Participante'} ${i+1}</small><b>${esc((u.p||[]).join(' / '))}</b>${u.team?`<span class="chip">${esc(u.team)}</span>`:''}</div>`).join('')}</div>
${r.left?`<p class="err">${esc(r.left)} quedó sin pareja (número impar de nombres).</p>`:''}`;
}
function vDraw(){
  const d=D(),k=kindOf(d),pairs=k!=='equipos',useT=k!=='parejas',names=lines(d.names),teams=lines(d.teams),units=pairs?Math.floor(names.length/2):names.length,t=T();
  const srcT=d.src?db.list.find(x=>x.id===d.src):null;
  if(d.src&&!srcT)d.src='';
  if(srcT&&regs.get(srcT.id)===undefined)loadRegs(srcT.id);
  const rs=srcT?regs.get(srcT.id):null,pubs=db.list;
  const r=d.res;
  const res=r?`<section class="card"><div class="sum"><h2>Resultado · sorteo #${d.n}</h2><div class="seg"><button class="btn pri" data-act="ddraw">Volver a sortear</button><button class="btn" data-act="dcopy">Copiar</button>${t&&!t.started?'<button class="btn" data-act="duse">Usar en el torneo activo</button>':''}<button class="btn" data-act="dclear">Borrar sorteo</button></div></div>
${drawCards(r,true)}</section>`:'';
  return `<section class="card"><div class="sum"><h2>Sorteo</h2><button class="btn pri" data-act="dshare">Compartir sorteo en vivo</button></div><p class="hint">Arma parejas y reparte equipos al azar. Puedes volver a sortear las veces que quieras; quien mire el enlace en vivo verá cómo sale cada resultado.</p>
<div class="fld"><span>Origen de los nombres</span><div class="seg"><button data-act="dsrc" data-v="" class="${srcT?'':'on'}">Desde cero</button><button data-act="dsrc" data-v="regs" class="${srcT?'on':''}" ${pubs.length?'':'disabled title="Primero crea un torneo"'}>Inscripciones de un torneo</button></div></div>
${srcT?`<label class="fld"><span>Torneo</span><select data-d="src">${pubs.map(x=>`<option value="${esc(x.id)}" ${x.id===srcT.id?'selected':''}>${esc(x.name||'Sin nombre')}</option>`).join('')}</select></label>`:''}
<div class="fld"><span>Qué sortear</span><div class="seg">${Object.entries(KINDS).map(([v,l])=>`<button data-act="dkind" data-v="${v}" class="${k===v?'on':''}">${l}</button>`).join('')}</div></div>
<div class="two"><label class="fld"><span>Participantes <span class="cnt" id="cn">${names.length} nombres${pairs?` · ${units} parejas`:''}</span></span><textarea data-d="names" placeholder="Un nombre por línea" ${srcT?'readonly':''}>${esc(d.names)}</textarea>${srcT?`<span class="hint">${rs==null?'Cargando inscritos…':`Vienen de las inscripciones de «${esc(srcT.name||'Sin nombre')}» y se actualizan con cada nueva.`}</span>`:''}</label>
${useT?`<label class="fld"><span>Equipos <span class="cnt" id="ct">${teams.length} equipos</span></span><textarea data-d="teams" placeholder="Un equipo por línea">${esc(d.teams)}</textarea></label>`:''}</div>
${useT?`<div class="seg"><label class="chk"><input type="checkbox" data-d="rep" ${d.rep?'checked':''}>Permitir equipos repetidos si no alcanzan</label></div>`:''}
${useT&&srcT?'<p class="hint">Las preferencias de los inscritos no influyen en el reparto: los equipos del bombo se sortean al azar.</p>':''}
<div class="gen">${useT?'<button class="btn" data-act="dsug">Agregar equipos sugeridos</button>':''}${useT&&srcT?'<button class="btn" data-act="dpref">Usar equipos preferidos</button>':''}<button class="btn" data-act="dreset">Limpiar todo</button><button class="btn pri" data-act="ddraw">Sortear</button></div></section>${res}`;
}
function a2use(){
  const t=T(),r=D().res;if(!t||!r)return;
  t.mode=r.pairs?'pairs':'ind';t.parts=r.units.map(u=>({...newPart(),p1:u.p[0],p2:u.p[1]||'',team:u.team}));
  save();view='setup';render();toast('Participantes cargados en «'+t.name+'».');
}
function doDraw(){
  const d=D(),k=kindOf(d),out=sortear(lines(d.names),k==='parejas'?[]:lines(d.teams),k,d.rep);
  if(out.error)return toast(out.error);
  const srcT=d.src?db.list.find(x=>x.id===d.src):null;
  Object.assign(d,{kind:k,mode:k==='equipos'?'ind':'pairs',res:out.res,n:(d.n||0)+1,at:Date.now(),title:srcT?srcT.name:''});
  saveLocal();syncDraw(true);render();
}
function koPreview(t,n){
  if(t.format!=='groups'&&t.format!=='leagueko')return '';
  const src=[];
  if(t.format==='leagueko'){if(n<3)return '';for(let i=1;i<=t.koSize;i++)src.push(i+'°')}
  else{if(n<2*t.groups)return '';for(let p=1;p<=t.adv;p++)for(let i=0;i<t.groups;i++)src.push(p+'°'+LET[i])}
  if(src.length<2)return '';
  let P=1;while(P<src.length)P*=2;
  const o=seedOrder(P),pr=[],by=[];
  for(let i=0;i<P;i+=2){const a=src[o[i]-1],b=src[o[i+1]-1];if(a&&b)pr.push(a+' vs '+b);else by.push(a||b)}
  return `<p class="hint"><b>Cruces de la primera ronda:</b> ${esc(pr.join(' · '))}${by.length?` · <b>Pasan directo:</b> ${esc(by.join(', '))}`:''}. Primero contra último, segundo contra penúltimo, y así; 1° y 2° solo pueden cruzarse en la final.</p>`;
}
/* ---------- sorteo de grupos / llaves del torneo ---------- */
const okIds=t=>t.parts.filter(p=>p.p1.trim()&&(t.mode==='ind'||p.p2.trim())).map(p=>p.id);
/* la lista final sigue valiendo mientras los participantes válidos sean exactamente los confirmados */
function finalOk(t){const f=t.final,ids=okIds(t);if(!f||!Array.isArray(f.ids)||f.ids.length!==ids.length)return false;const s=new Set(ids);return f.ids.every(id=>s.has(id))}
const seedKind=t=>t.format==='groups'?'groups':t.format==='ko'?'ko':null;
function vSeed(t,n,e){
  const k=seedKind(t);if(!k||t.started)return '';
  const what=k==='groups'?'grupos':'llaves',fin=finalOk(t),pl=t.mode==='pairs'?'parejas':'participantes';
  if(!fin)return `<section class="card"><h2>Sorteo de ${what}</h2>
<p class="hint">Cuando la lista de ${pl} sea la final, confírmala para habilitar el sorteo de ${what}. Después ya no se pueden agregar ni quitar ${pl}; sí corregir nombres y equipos.</p>
${e?`<p class="err">${esc(e)}</p>`:''}<div class="seg"><button class="btn pri" data-act="tconf" ${e?'disabled':''}>Confirmar ${n} ${pl} como lista final</button></div></section>`;
  const ids=okIds(t),fits=seedFits(t,ids),sd=t.seed;
  const lv=t.useLvl?`<div class="lvls">${t.parts.filter(p=>ids.includes(p.id)).map(p=>`<label class="lvl"><span>${esc(label(t,p))}${p.team?`<small>${esc(p.team)}</small>`:''}</span><select data-lvl="${esc(p.id)}" aria-label="Nivel de ${esc(label(t,p))}">${[...Array(10)].map((_,i)=>{const v=10-i;return `<option value="${v}" ${(p.lvl||LVL_DEF)===v?'selected':''}>${v}</option>`}).join('')}</select></label>`).join('')}</div>
<p class="hint">10 es el mejor nivel. ${k==='groups'?'Se arman bombos por nivel y cada bombo reparte uno por grupo, así los mejores quedan en grupos distintos.':'Los mejores quedan como cabezas de serie, ubicados para no cruzarse entre sí al inicio; los demás se sortean.'} El ranking no se muestra en las pantallas públicas.</p>`:'';
  let out='';
  if(fits&&k==='groups')out=`<div class="tgroups lite">${Object.entries(sd.groups).map(([g,l])=>`<div class="tgc"><h3>Grupo ${esc(g)}</h3><ol>${l.map(id=>`<li class="tsl on">${esc(nameOf(t,{p:id}))}</li>`).join('')}</ol></div>`).join('')}</div>`;
  if(fits&&k==='ko')out=`<div class="tko lite">${sd.pairs.map(([a,b],i)=>`<div class="tkc"><small>Llave ${i+1}</small><div class="tsl on">${esc(nameOf(t,{p:a}))}</div><div class="tsl on${b?'':' bye'}">${b?esc(nameOf(t,{p:b})):'Pasa directo'}</div></div>`).join('')}</div>`;
  return `<section class="card"><div class="sum"><h2>Sorteo de ${what}</h2><button class="btn" data-act="tshare">Compartir sorteo en vivo</button></div>
<div class="sum"><p class="ok" style="margin:0">✓ Lista final: ${n} ${pl}</p><button class="btn" data-act="tunconf">Editar lista</button></div>
<label class="chk"><input type="checkbox" data-f="useLvl" ${t.useLvl?'checked':''}>Usar ranking de nivel (opcional)</label>${lv}
<div class="seg"><button class="btn pri" data-act="tdraw">${fits?'Volver a sortear':'Sortear '+what}</button></div>
${fits?`${out}<p class="hint">Sorteo #${esc(sd.n)}${sd.lvl?' con ranking':''}. Al generar el calendario se ${k==='groups'?'usarán estos grupos':'usarán estos cruces'}.</p>`:sd?'<p class="hint">El sorteo anterior ya no coincide con la configuración (formato, cantidad de grupos o lista). Vuelve a sortear.</p>':''}</section>`;
}
function vSetup(t){
  const lock=t.started,n=t.parts.filter(p=>p.p1.trim()&&(t.mode==='ind'||p.p2.trim())).length,pairs=t.mode==='pairs';
  const gMin=Math.max(1,Math.floor(n/t.groups));
  if(!lock){if(t.adv>gMin)t.adv=gMin;if(t.koSize>Math.max(2,n))t.koSize=Math.max(2,n)}
  const dis=lock?'disabled':'',fin=!lock&&finalOk(t),pdis=lock||fin?'disabled':'',sfit=fin&&seedFits(t,okIds(t));
  const sel=(f,a,b,v)=>`<select data-f="${f}" data-num ${dis}>${[...Array(b-a+1)].map((_,i)=>`<option ${a+i===v?'selected':''}>${a+i}</option>`).join('')}</select>`;
  const chk=(f,txt)=>`<label class="chk"><input type="checkbox" data-f="${f}" ${t[f]?'checked':''} ${dis}>${txt}</label>`;
  let opts='';
  const lg=`<div class="fld"><span>${t.format==='groups'?'Fase de grupos':'Liga'}</span><div class="seg"><button data-act="legs" data-v="1" class="${t.legs===1?'on':''}" ${dis}>Solo ida</button><button data-act="legs" data-v="2" class="${t.legs===2?'on':''}" ${dis}>Ida y vuelta</button></div></div>`;
  const kl=`<div class="fld"><span>Llaves</span><div class="seg"><button data-act="kdef" data-v="1" class="${t.koLegsDef!==2?'on':''}" ${dis}>1 partido</button><button data-act="kdef" data-v="2" class="${t.koLegsDef===2?'on':''}" ${dis}>Ida y vuelta</button></div></div>${t.koLegsDef===2?chk('finalOne','Final a partido único'):''}`;
  if(t.format==='league')opts=lg;
  if(t.format==='ko')opts=kl+(sfit?'':chk('draw','Sorteo aleatorio de llaves'))+chk('third','Partido por el 3er lugar');
  if(t.format==='groups')opts=`<label class="fld"><span>Grupos</span>${sel('groups',2,8,t.groups)}</label><label class="fld"><span>Clasifican por grupo</span>${sel('adv',1,gMin,t.adv)}</label>${lg}${kl}${sfit?'':chk('draw','Sorteo aleatorio de grupos')}${chk('third','Partido por el 3er lugar')}`;
  if(t.format==='leagueko')opts=`<label class="fld"><span>Clasifican a llaves</span>${sel('koSize',2,Math.max(2,n),Math.min(t.koSize,Math.max(2,n)))}</label>${lg}${kl}${chk('third','Partido por el 3er lugar')}`;
  const rows=t.parts.map((p,i)=>`<div class="prow" style="--c:${pairs?3:2}"><span class="pn">${i+1}</span><input data-pf="p1" data-id="${p.id}" placeholder="${pairs?'Jugador 1':'Jugador'}" value="${esc(p.p1)}" aria-label="Jugador">${pairs?`<input data-pf="p2" data-id="${p.id}" placeholder="Jugador 2" value="${esc(p.p2)}" aria-label="Jugador 2">`:''}<input data-pf="team" data-id="${p.id}" list="teams" placeholder="Equipo (opcional)" value="${esc(p.team)}" aria-label="Equipo"><button class="btn ic" data-act="rmp" data-id="${p.id}" aria-label="Quitar" ${pdis}>×</button></div>`).join('');
  const e=valid(t,n);
  return `${lock?`<div class="lock"><span>El torneo ya tiene calendario. Puedes corregir nombres y equipos; para cambiar formato o participantes, reinícialo.</span><button class="btn danger" data-act="reset">Reiniciar torneo</button></div>`:''}
<section class="card"><h2>Datos del torneo</h2>
<label class="fld"><span>Nombre</span><input data-f="name" value="${esc(t.name)}"></label>
<div class="fld"><span>Modalidad</span><div class="seg"><button data-act="mode" data-v="ind" class="${!pairs?'on':''}" ${dis}>Individual</button><button data-act="mode" data-v="pairs" class="${pairs?'on':''}" ${dis}>Parejas (2 vs 2)</button></div></div>
<div class="fld"><span>Formato</span><div class="fmts">${Object.entries(FMT).map(([k,[a,b]])=>`<button class="fmt${t.format===k?' on':''}" data-act="fmt" data-v="${k}" ${dis}><b>${a}</b><small>${b}</small></button>`).join('')}</div></div>
${opts?`<div class="opts">${opts}</div>`:''}${t.format!=='league'?'<p class="hint">Lo de las llaves se puede cambiar por ronda en la pestaña Llaves, incluso con el torneo en curso.</p>':''}${koPreview(t,n)}</section>
${vSignup(t)}
<section class="card"><h2>${pairs?'Parejas':'Participantes'} (${n})</h2>${fin?'<p class="hint">Lista final confirmada: para agregar o quitar, toca «Editar lista» en el sorteo.</p>':''}
<div class="plist">${rows||'<p class="hint">Aún no hay participantes.</p>'}</div>
${lock||fin?'':`<div class="seg"><button class="btn" data-act="addp">Agregar ${pairs?'pareja':'participante'}</button></div>
<label class="fld"><span>Agregar varios de una vez</span><textarea id="bulk" placeholder="Un nombre por línea"></textarea></label>
<div class="seg"><button class="btn" data-act="bulk">${pairs?'Agregar y sortear parejas':'Agregar lista'}</button></div>`}</section>
${vSeed(t,n,e)}
<div class="gen"><span class="hint">Una sola consola: los partidos se juegan uno tras otro y nadie repite seguido si se puede evitar.</span>${lock?`<button class="btn" data-act="backup">Respaldo</button><button class="btn" data-act="del">Borrar torneo</button>`:`<span class="${e?'err':'hint'}">${e||`Se generarán ${estimate(t,n)} partidos.`}</span><button class="btn" data-act="backup">Respaldo</button><button class="btn" data-act="del">Borrar torneo</button><button class="btn pri" data-act="gen" ${e?'disabled':''}>Generar calendario</button>`}</div>`;
}
function render(){
  const pick=$('#pick'),sub=$('#sub'),tk=signupToken();
  document.body.classList.toggle('fmode',!!tk);
  document.body.classList.toggle('smode',!tk&&mode==='view'&&(isDrawHash()||!!tdId()));
  const kmode=!tk&&mode==='view'&&!!koId();document.body.classList.toggle('kmode',kmode);
  if(kmode){pick.hidden=true;$('#tabs').innerHTML='';$('#app').innerHTML=bracket.html({t:vt,msg:vMsg,at:vAt});
    document.title=(vt?vt.name+' · ':'')+'Llaves en vivo';return}
  if(document.title!=='Torneos'&&!kmode)document.title='Torneos';
  if(tk){pick.hidden=true;$('#tabs').innerHTML='';let el=$('#signup');if(!el){$('#app').innerHTML='<div id="signup"></div>';el=$('#signup')}signup.show(el,tk);return}
  if(mode==='view'||!ready){
    pick.hidden=true;const t=vt;
    if(mode==='view'&&tdId()){
      sub.hidden=false;sub.textContent=t?(t.format==='groups'?'Sorteo de grupos':'Sorteo de llaves')+' · '+(t.name||'Torneo'):'Sorteo en vivo';
      $('#tabs').innerHTML='';
      let el=$('#tds-root');if(!el){$('#app').innerHTML='<div id="tds-root"></div>';el=$('#tds-root')}
      tstage.show(el,{t,msg:vMsg});return}
    if(mode==='view'&&isDrawHash()){
      sub.hidden=false;sub.textContent='Sorteo en vivo';
      $('#tabs').innerHTML=navX();
      let el=$('#stage-root');if(!el){$('#app').innerHTML='<div id="stage-root"></div>';el=$('#stage-root')}
      stage.show(el,{ok:vdOk,msg:vMsg,d:vd});return}
    if(!ready&&mode==='own'){$('#tabs').innerHTML='';$('#app').innerHTML='<section class="card"><p class="hint">Cargando…</p></section>';return}
    sub.hidden=false;sub.textContent=t?t.name+' · vista para participantes':'Vista para participantes';
    if(!t){
      $('#tabs').innerHTML=navX();
      $('#app').innerHTML=vList?`<section class="card"><h2>Torneos publicados</h2>${vList.length?`<div class="vl">${vList.map(x=>`<a href="#ver-${esc(x.id)}">${esc(x.name||'Torneo')}</a>`).join('')}</div>`:'<p class="hint">Todavía no hay torneos publicados.</p>'}</section>`:`<section class="card"><p class="hint">${esc(vMsg)}</p></section>`;
      return;
    }
    const tabs=[['live','En vivo'],['cal','Calendario']];
    if(t.format!=='ko')tabs.push(['tab','Posiciones']);if(t.format!=='league')tabs.push(['ko','Llaves']);
    if(!t.started)tabs.length=0;
    if(!tabs.some(x=>x[0]===view))view='live';
    $('#tabs').innerHTML=tabs.map(([k,v])=>`<button class="${k===view?'on':''}" data-act="tab" data-v="${k}">${v}</button>`).join('')+(navX());
    $('#app').innerHTML=!t.started?'<section class="card"><p class="hint">El organizador todavía no genera el calendario.</p></section>':view==='live'?vLive(t):view==='cal'?vCal(t,true):view==='tab'?vTab(t):vKO(t,true);
    return;
  }
  pick.hidden=false;sub.hidden=true;sub.textContent='';
  if(!T()&&db.list.length)db.cur=db.list[0].id;
  const t=T();
  if(!t){ /* sin torneos todavía: crear el primero, importar un respaldo o ir al sorteo */
    $('#tsel').hidden=true;$('#shareBtn').hidden=true;$('#outBtn').title=me?'Salir ('+me+')':'Salir';
    if(view!=='draw')view='home';
    $('#tabs').innerHTML=[['home','Torneos'],['draw','Sorteo']].map(([k,v])=>`<button class="${k===view?'on':''}" data-act="tab" data-v="${k}">${v}</button>`).join('');
    $('#app').innerHTML=view==='draw'?vDraw():`<section class="card empty"><h2>Todavía no hay torneos</h2><p class="hint">Crea tu primer torneo para armar el calendario, abrir inscripciones y compartirlo con los participantes.</p><div class="seg"><button class="btn pri" data-act="new">Crear torneo</button><button class="btn" data-act="impopen">Importar respaldo</button></div></section>`;
    syncTxt();return}
  $('#tsel').hidden=false;
  $('#tsel').innerHTML=db.list.map(x=>`<option value="${esc(x.id)}" ${x.id===t.id?'selected':''}>${esc(x.name||'Sin nombre')}</option>`).join('');
  $('#shareBtn').hidden=!t.started;$('#outBtn').title=me?'Salir ('+me+')':'Salir';
  const tabs=[['setup','Configurar']];
  if(t.started){tabs.push(['cal','Calendario']);if(t.format!=='ko')tabs.push(['tab','Posiciones']);if(t.format!=='league')tabs.push(['ko','Llaves'])}
  tabs.push(['draw','Sorteo']);
  if(!tabs.some(x=>x[0]===view))view=t.started?'cal':'setup';
  $('#tabs').innerHTML=tabs.map(([k,v])=>`<button class="${k===view?'on':''}" data-act="tab" data-v="${k}">${v}</button>`).join('');
  $('#app').innerHTML=view==='draw'?vDraw():view==='setup'?vSetup(t):view==='cal'?vCal(t):view==='tab'?vTab(t):vKO(t);
  syncTxt();
}
function openShare(){
  const t=T(),url=shareBase()+'#ver-'+t.id;
  if(sb&&owner){queueSync(t);clearTimeout(st);flush()}
  modal(`<h3>Compartir con participantes</h3>
<p class="hint">Verán «${esc(t.name)}» en solo lectura: partido en juego, próximos, resultados, tabla y llaves. Se actualiza solo cada vez que guardas.</p>
<div class="link"><input id="slink" readonly value="${esc(url)}" aria-label="Enlace para participantes"><button class="btn pri" data-act="copyLink">Copiar</button></div>
${sb?'':'<p class="err">Sin conexión con la base de datos: los participantes no verán los cambios.</p>'}
<ol class="steps"><li>Envía el enlace por WhatsApp o donde quieras.</li><li>Cualquiera con el enlace lo ve, sin cuenta ni contraseña.</li></ol>
<div class="mrow"><a class="btn" href="#ver-${esc(t.id)}" style="display:inline-flex;align-items:center;text-decoration:none;color:inherit" data-act="close">Ver como participante</a><button class="btn" data-act="close">Cerrar</button></div>`);
}
function toast(m){const e=$('#toast');e.textContent=m;e.classList.add('show');clearTimeout(tt);tt=setTimeout(()=>e.classList.remove('show'),3200)}
function modal(h){$('#mbox').innerHTML=h;$('#modal').hidden=false;const f=$('#mbox').querySelector('input,textarea,.pri,.danger');f&&f.focus()}
const close=()=>{$('#modal').hidden=true};
const ask=(title,txt,act,btn)=>modal(`<h3>${title}</h3><p class="hint">${txt}</p><div class="mrow"><button class="btn" data-act="close">Cancelar</button><button class="btn danger" data-act="${act}">${btn}</button></div>`);
function globTxt(t,m,A,B){if(!m.leg2of)return '';const f=byId(t,m.leg2of);if(!played(f))return 'Primero carga el resultado de la ida.';
  return isNaN(A)||isNaN(B)?`Ida: ${nameOf(t,f.A)} ${f.sa} – ${f.sb} ${nameOf(t,f.B)}`:`Global: ${nameOf(t,m.A)} ${A+f.sb} – ${B+f.sa} ${nameOf(t,m.B)}`}
function openRes(id){
  const t=T(),m=byId(t,id);cur=id;
  const need=played(m)&&needPens(t,m,m.sa,m.sb);
  modal(`<h3>${esc(meta(t,m))}</h3>
<div class="rs"><label><span>${esc(nameOf(t,m.A))}</span><input id="ra" type="number" inputmode="numeric" min="0" value="${m.sa??''}"></label><b>–</b><label><span>${esc(nameOf(t,m.B))}</span><input id="rb" type="number" inputmode="numeric" min="0" value="${m.sb??''}"></label></div>
<p class="hint" id="glob">${esc(globTxt(t,m,m.sa??NaN,m.sb??NaN))}</p>
<div id="pens" ${need?'':'hidden'}><p class="hint">${m.leg2of?'Empate en el global':'Empate en eliminatoria'}: ¿cómo quedaron los penales?</p><div class="rs"><label><span>Penales</span><input id="pa" type="number" inputmode="numeric" min="0" value="${m.pa??''}"></label><b>–</b><label><span>Penales</span><input id="pb" type="number" inputmode="numeric" min="0" value="${m.pb??''}"></label></div></div>
<p class="err" id="merr"></p>
<div class="mrow">${played(m)?'<button class="btn" data-act="clr">Borrar resultado</button>':''}<button class="btn" data-act="close">Cancelar</button><button class="btn pri" data-act="saveRes">Guardar</button></div>`);
}
function setResult(t,m,v){
  if(blocked(t,m))return 'Ya hay partidos jugados que dependen de este resultado. Borra primero esos resultados.';
  const b=resolvedCount(t);Object.assign(m,v);if(v.sa!=null)t.live=liveIds(t).filter(x=>x!==m.id);
  let msg=v.sa==null?'Resultado borrado':'Resultado guardado';
  if(resolvedCount(t)>b){optimize(t);msg+='. El calendario se reordenó con los clasificados.'}
  save();close();render();toast(msg);return '';
}

/* ---------- eventos ---------- */
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');if(!b||b.disabled)return;
  const t=T(),a=b.dataset.act,id=b.dataset.id,v=b.dataset.v;
  if(a==='login')return openLogin();
  if(a==='doLogin')return doLogin();
  if(a==='logout')return logout('Saliste del modo organizador.');
  if(a==='kfull'){if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen().catch(()=>{});return}
  if(mode==='view'&&!['tab','hide','close'].includes(a))return;
  if(a==='share')return openShare();
  if(a==='dkind'){Object.assign(D(),{kind:v,mode:v==='equipos'?'ind':'pairs',res:null});saveLocal();syncDraw(true);render();return}
  if(a==='dsrc'){const d=D();
    if(!v){d.src='';d.title='';syncDraw();render();return}
    const pubs=db.list;if(!pubs.length)return toast('Primero crea un torneo y abre sus inscripciones.');
    const st=t||pubs[0];d.src=st.id;d.title=st.name||'';loadRegs(d.src);refreshSrc(true);syncDraw();render();return}
  if(a==='dpref'){const d=D(),rs=regs.get(d.src);if(!Array.isArray(rs))return;const pt=prefTeams(rs);
    if(!pt.length)return toast('Los inscritos no eligieron equipos.');
    d.teams=pt.join('\n');saveLocal();syncDraw();render();toast(`${pt.length} equipos preferidos en el bombo. El reparto sigue siendo al azar.`);return}
  if(a==='iopen'||a==='iclose')return toggleSignup(t,a==='iopen');
  if(a==='icopy'){const x=$('#ilink');x.select();(navigator.clipboard?navigator.clipboard.writeText(x.value):Promise.reject()).then(()=>toast('Enlace copiado.'),()=>toast('Seleccionado: cópialo con Ctrl+C.'));return}
  if(a==='idel'){const r=(regs.get(t.id)||[]).find(x=>String(x.id)===id);if(!r)return;delReg=r.id;return ask('¿Quitar inscrito?',`Se borra la inscripción de «${esc(r.name)}».`,'doIdel','Quitar')}
  if(a==='doIdel'){close();return removeReg(delReg)}
  if(a==='iadd'){if(finalOk(t))return toast('La lista final está confirmada: toca «Editar lista» para agregar inscritos.');return addRegs(t)}
  if(a==='isort'){const d=D();d.src=t.id;d.title=t.name||'';view='draw';refreshSrc(true);render();window.scrollTo(0,0);return}
  if(a==='ddraw')return doDraw();
  if(a==='kdef'){t.koLegsDef=+v;save();render();return}
  if(a==='klegs'){const n=+v;if(legsOf(t,b.dataset.k)===n)return;const er=setLegs(t,b.dataset.k,n);if(er)return toast(er);save();render();toast(n===2?'Se agregaron los partidos de vuelta y se reordenó el calendario.':'Ronda a 1 partido. Si alguna ida quedó empatada, edítala para cargar los penales.');return}
  if(a==='dshare'){syncDraw(true);const url=shareBase()+'#sorteo';
    modal(`<h3>Sorteo en vivo</h3><p class="hint">Participantes y espectadores verán el sorteo en solo lectura. Cada vez que sortees, borres o vuelvas a sortear, su pantalla cambia sola.</p>
<div class="link"><input id="slink" readonly value="${esc(url)}" aria-label="Enlace del sorteo"><button class="btn pri" data-act="copyLink">Copiar</button></div>
${sb?'':'<p class="err">Sin conexión con la base de datos: el sorteo no se verá en vivo.</p>'}
<ol class="steps"><li>Envía el enlace a quien quieras.</li><li>Cualquiera con el enlace lo ve, sin cuenta ni contraseña.</li></ol>
<div class="mrow"><a class="btn" href="#sorteo" style="display:inline-flex;align-items:center;text-decoration:none;color:inherit" data-act="close">Ver como espectador</a><button class="btn" data-act="close">Cerrar</button></div>`);return}
  if(a==='tconf'){const n=okIds(t).length,er=valid(t,n);if(er)return toast(er);t.final={ids:okIds(t),at:Date.now()};save();render();toast('Lista final confirmada. Ya puedes hacer el sorteo.');return}
  if(a==='tunconf'){if(t.seed)return ask('¿Editar la lista?','Se descarta el sorteo hecho. Podrás volver a confirmar la lista y sortear.','doTunconf','Editar lista');delete t.final;save();render();return}
  if(a==='doTunconf'){delete t.final;delete t.seed;save();close();render();return}
  if(a==='tdraw'){if(!finalOk(t))return;const k=seedKind(t),ids=okIds(t),er=valid(t,ids.length);if(!k||t.started)return;if(er)return toast(er);
    const levels=Object.fromEntries(t.parts.map(p=>[p.id,p.lvl||LVL_DEF]));
    const r=drawTournament(k,ids,{groups:t.groups,lvl:!!t.useLvl,levels});
    t.seed={...r,n:((t.seed&&t.seed.n)||0)+1,at:Date.now()};save();if(sb&&owner){queueSync(t);clearTimeout(st);flush()}
    render();toast('Sorteo hecho. Quien tenga el enlace lo ve en vivo.');return}
  if(a==='tshare'){if(sb&&owner){queueSync(t);clearTimeout(st);flush()}const url=shareBase()+'#sorteo-'+t.id;
    modal(`<h3>Sorteo de ${t.format==='groups'?'grupos':'llaves'} en vivo</h3><p class="hint">Ábrelo en otra pantalla (una TV, por ejemplo) antes de sortear: cuando toques «Sortear», ahí se revela uno por uno con animación.</p>
<div class="link"><input id="slink" readonly value="${esc(url)}" aria-label="Enlace del sorteo"><button class="btn pri" data-act="copyLink">Copiar</button></div>
${sb?'':'<p class="err">Sin conexión con la base de datos: el sorteo no se verá en vivo.</p>'}
<div class="mrow"><a class="btn lk" href="#sorteo-${esc(t.id)}" target="_blank" rel="noopener" data-act="close">Abrir en otra ventana ↗</a><button class="btn" data-act="close">Cerrar</button></div>`);return}
  if(a==='dclear'){D().res=null;saveLocal();syncDraw(true);render();toast('Sorteo borrado.');return}
  if(a==='dreset'){Object.assign(D(),{names:'',teams:'',res:null,src:''});saveLocal();syncDraw(true);render();return}
  if(a==='dsug'){const d=D(),have=new Set(lines(d.teams)),add=[...document.querySelectorAll('#teams option')].map(o=>o.value).filter(x=>!have.has(x));d.teams=[...lines(d.teams),...add].join('\n');saveLocal();syncDraw();render();return}
  if(a==='dcopy'){const r=D().res;if(!r)return;const txt=r.units.map((u,i)=>`${i+1}. ${u.p.join(' / ')}${u.team?' — '+u.team:''}`).join('\n')+(r.left?`\nSin pareja: ${r.left}`:'');
    (navigator.clipboard?navigator.clipboard.writeText(txt):Promise.reject()).then(()=>toast('Resultado copiado.'),()=>modal(`<h3>Copiar resultado</h3><textarea readonly>${esc(txt)}</textarea><div class="mrow"><button class="btn" data-act="close">Cerrar</button></div>`));return}
  if(a==='duse'){const t2=T();if(!t2||t2.started)return;
    if(t2.parts.some(p=>p.p1.trim()))return ask('¿Reemplazar participantes?',`«${esc(t2.name)}» ya tiene participantes. Se reemplazan por el resultado del sorteo.`,'doUse','Reemplazar');
    a2use();return}
  if(a==='doUse'){close();a2use();return}
  if(a==='copyLink'){const x=$('#slink');x.select();(navigator.clipboard?navigator.clipboard.writeText(x.value):Promise.reject()).then(()=>toast('Enlace copiado.'),()=>toast('Seleccionado: cópialo con Ctrl+C.'));return}
  if(a==='live'){const ids=liveL(t).map(m=>m.id);
    if(ids.includes(id))t.live=ids.filter(x=>x!==id);
    else{const m=byId(t,id);if(ids.length>=MAXLIVE)return toast('Máximo '+MAXLIVE+' partidos en juego a la vez.');if(clash(t,m,liveL(t)))return toast('Uno de estos jugadores ya está en otro partido en juego.');t.live=[...ids,id]}
    save();render();return}
  const set=(k,val)=>{t[k]=val;save();render()};
  if(a==='tab'){view=v;render();window.scrollTo(0,0)}
  else if(a==='new'){const n=blank('Torneo '+(db.list.length+1));db.list.push(n);db.cur=n.id;view='setup';save();render()}
  else if(a==='mode')set('mode',v);
  else if(a==='fmt')set('format',v);
  else if(a==='legs')set('legs',+v);
  else if(a==='addp'){t.parts.push(newPart());save();render();const ins=document.querySelectorAll('[data-pf="p1"]');ins[ins.length-1].focus()}
  else if(a==='rmp'){t.parts=t.parts.filter(p=>p.id!==id);save();render()}
  else if(a==='bulk'){
    const names=$('#bulk').value.split(/\n|,/).map(s=>s.trim()).filter(Boolean);if(!names.length)return toast('Escribe al menos un nombre.');
    t.parts=t.parts.filter(p=>p.p1.trim());
    if(t.mode==='pairs'){const s=shuffle(names);for(let i=0;i+1<s.length;i+=2)t.parts.push({...newPart(),p1:s[i],p2:s[i+1]});if(s.length%2)toast(`${s[s.length-1]} quedó sin pareja.`)}
    else names.forEach(x=>t.parts.push({...newPart(),p1:x}));
    save();render();
  }
  else if(a==='gen'){const er=generate(t);if(er)return toast(er);view='cal';save();render();toast('Calendario generado.')}
  else if(a==='reset')ask('¿Reiniciar el torneo?','Se borran el calendario y todos los resultados. Los participantes se mantienen.','doReset','Reiniciar');
  else if(a==='doReset'){Object.assign(t,{matches:[],started:false,groupsMap:null,proof:null});view='setup';save();close();render()}
  else if(a==='del')ask('¿Borrar este torneo?',`Se elimina «${esc(t.name)}» con todos sus datos.`,'doDel','Borrar');
  else if(a==='doDel'){if(sb&&owner)delRemote(t.id);db.list=db.list.filter(x=>x.id!==t.id);db.cur=null;save();close();render()}
  else if(a==='opt'){optimize(t);save();render();toast('Partidos pendientes reordenados.')}
  else if(a==='hide'){hidePlayed=!hidePlayed;render()}
  else if(a==='up'||a==='down'){
    const all=sorted(t),i=all.findIndex(m=>m.id===id),j=i+(a==='up'?-1:1),x=all[i],y=all[j];
    if(!y)return;if(played(y))return toast('Solo se mueve entre partidos pendientes.');
    [x.ord,y.ord]=[y.ord,x.ord];
    if(!t.matches.every(m=>deps(t,m).every(d=>byId(t,d).ord<m.ord))){[x.ord,y.ord]=[y.ord,x.ord];return toast('No se puede: ese partido depende de otro que debe jugarse antes.')}
    save();render();
  }
  else if(a==='swap'){const m=byId(t,id);[m.A,m.B]=[m.B,m.A];save();render()}
  else if(a==='res')openRes(id);
  else if(a==='close')close();
  else if(a==='saveRes'){
    const m=byId(t,cur),A=parseInt($('#ra').value),B=parseInt($('#rb').value),er=$('#merr');
    if(!(A>=0&&B>=0))return er.textContent='Escribe los goles de ambos lados.';
    let pa=null,pb=null;
    if(m.leg2of&&!played(byId(t,m.leg2of)))return er.textContent='Primero carga el resultado de la ida.';
    if(needPens(t,m,A,B)){pa=parseInt($('#pa').value);pb=parseInt($('#pb').value);if(!(pa>=0&&pb>=0)||pa===pb)return er.textContent='El empate en llaves se define en penales: escribe un marcador con ganador.'}
    er.textContent=setResult(t,m,{sa:A,sb:B,pa,pb});
  }
  else if(a==='clr'){$('#merr').textContent=setResult(t,byId(t,cur),{sa:null,sb:null,pa:null,pb:null})}
  else if(a==='backup'){
    modal(`<h3>Respaldo</h3><p class="hint">Los torneos se guardan en línea. Copia este texto si quieres un respaldo aparte.</p><textarea id="bk" readonly>${esc(JSON.stringify(t))}</textarea><div class="mrow"><button class="btn" data-act="copy">Copiar</button></div>
<label class="fld"><span>Importar un respaldo</span><textarea id="imp" placeholder="Pega aquí el texto de un respaldo"></textarea></label><p class="hint">Sirve un torneo suelto o el respaldo completo del prototipo; cada torneo entra como nuevo.</p><p class="err" id="merr"></p><div class="mrow"><button class="btn" data-act="close">Cerrar</button><button class="btn pri" data-act="imp">Importar como torneo nuevo</button></div>`);
  }
  else if(a==='impopen'){
    modal(`<h3>Importar respaldo</h3><label class="fld"><span>Texto del respaldo</span><textarea id="imp" placeholder="Pega aquí el texto de un respaldo"></textarea></label><p class="hint">Sirve un torneo suelto o el respaldo completo del prototipo; cada torneo entra como nuevo.</p><p class="err" id="merr"></p><div class="mrow"><button class="btn" data-act="close">Cancelar</button><button class="btn pri" data-act="imp">Importar</button></div>`);
  }
  else if(a==='copy'){const x=$('#bk');x.select();(navigator.clipboard?navigator.clipboard.writeText(x.value):Promise.reject()).then(()=>toast('Copiado.'),()=>toast('Seleccionado: cópialo con Ctrl+C.'))}
  else if(a==='imp'){
    try{const ts=importBackup($('#imp').value);ts.forEach(d=>db.list.push(d));db.cur=ts[ts.length-1].id;ts.forEach(queueSync);close();render();toast(ts.length>1?ts.length+' torneos importados.':'Torneo importado.')}
    catch(_){$('#merr').textContent='Ese texto no es un respaldo válido.'}
  }
});
document.addEventListener('input',e=>{
  const x=e.target,t=T();
  if(x.id==='ra'||x.id==='rb'){const m=byId(t,cur),A=parseInt($('#ra').value),B=parseInt($('#rb').value);$('#pens').hidden=!needPens(t,m,A,B);$('#glob').textContent=globTxt(t,m,A,B);return}
  if(x.dataset.d&&x.type!=='checkbox'){D()[x.dataset.d]=x.value;saveLocal();syncDraw();const d=D(),nm=lines(d.names).length;
    $('#cn').textContent=nm+' nombres'+(kindOf(d)!=='equipos'?` · ${Math.floor(nm/2)} parejas`:'');const ct=$('#ct');if(ct)ct.textContent=lines(d.teams).length+' equipos';return}
  if(x.dataset.pf){const p=part(t,x.dataset.id);if(p){p[x.dataset.pf]=x.value;save()}return}
  if(x.dataset.f==='name'){t.name=x.value;save();const o=$('#tsel').selectedOptions[0];if(o)o.textContent=x.value||'Sin nombre'}
});
document.addEventListener('change',e=>{
  const x=e.target,t=T();
  if(x.id==='tsel'){db.cur=x.value;view='cal';saveLocal();render();return}
  if(x.dataset.d==='rep'){D().rep=x.checked;saveLocal();return}
  if(x.dataset.lvl){const p=part(t,x.dataset.lvl);if(p){p.lvl=+x.value;save()}return}
  if(x.dataset.d==='src'){const st=db.list.find(y=>y.id===x.value);Object.assign(D(),{src:x.value,title:st?st.name||'':''});loadRegs(x.value);refreshSrc(true);syncDraw();render();return}
  if(x.dataset.d)return;
  if(x.dataset.pf){render();return}
  const f=x.dataset.f;if(!f||f==='name')return;
  t[f]=x.type==='checkbox'?x.checked:('num' in x.dataset?+x.value:x.value);save();render();
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#modal').hidden)close()});
$('#modal').addEventListener('click',e=>{if(e.target.id==='modal')close()});


window.addEventListener('hashchange',()=>{close();
  if(!isDrawHash())stage.stop();
  if(!tdId())tstage.stop();
  if(viewId()||koId()||tdId()||isDrawHash()||signupToken()){mode='view';startView()}
  else{if(unsub){try{unsub()}catch(e){}unsub=null}mode=owner?'own':'view';if(mode==='view')startView();else{if(view!=='draw')view='cal';if(ready)render();else{render();loadOwner()}}}
  orgEntry();
});

/* ---------- inicio ---------- */
if(!owner){ready=true;startView();orgEntry()}
else{
  if(mode==='view')startView();else{render();loadOwner()}
  orgEntry();
  /* el código guardado pudo ser revocado */
  verifyCode(code).then(r=>{if(r.ok)me=r.label;else if(r.error==='codigo_invalido')logout('Tu código ya no es válido. Pide uno nuevo al organizador.')},()=>{});
}
