/* Formulario público de inscripción (#inscripcion-<token>), pensado para el celular.
   Pide el nombre y hasta 3 equipos de preferencia. La preferencia es informativa: el sorteo no la usa. */
import {esc} from './logica.js';
import {signupInfo,register} from './datos.js';

const MAX=3;
const ERRS={
  no_existe:'Este enlace de inscripción no es válido o el torneo fue borrado.',
  cerrado:'Las inscripciones de este torneo están cerradas.',
  nombre_invalido:'Escribe tu nombre (máximo 40 caracteres).',
  nombre_repetido:'Ya hay alguien inscrito con ese nombre. Agrega tu apellido o un apodo.',
  lleno:'Este torneo llegó al máximo de inscritos.',
  demasiados_intentos:'Demasiados intentos desde esta red. Espera un rato y vuelve a probar.',
};
const CHECK='<svg class="check" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg>';

export function createSignup(){
  let root=null,tok='',info=null,err='',loading=true,picks=[],done=null,sending=false;
  const memKey=()=>'fc-insc-'+tok;
  // Inscripción hecha desde este dispositivo: al volver se muestra la confirmación, no el formulario.
  const mine=()=>{try{const v=JSON.parse(localStorage.getItem(memKey())||'null');
    if(Array.isArray(v))return v.length?{name:v[v.length-1],teams:[]}:null;
    return v&&v.name?{name:v.name,teams:Array.isArray(v.teams)?v.teams:[]}:null}catch(e){return null}};
  const remember=d=>{try{localStorage.setItem(memKey(),JSON.stringify(d))}catch(e){}};
  const catalog=()=>[...document.querySelectorAll('#teams option')].map(o=>o.value);
  const fold=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const clean=t=>t.replace(/\s+/g,' ').trim();

  async function load(){
    loading=true;draw();
    try{const r=await signupInfo(tok);if(r.ok){info=r;err=''}else{info=null;err=ERRS[r.error]||ERRS.no_existe}}
    catch(e){info=null;err='No se pudo cargar el formulario. Revisa tu conexión y recarga la página.'}
    loading=false;draw();
  }

  // Equipos elegidos, numerados por orden de preferencia; se quitan con la ×.
  const chips=()=>picks.map((t,i)=>`<span class="fchip on"><i>${i+1}</i>${esc(t)}<button type="button" class="fx" data-rm="${i}" aria-label="Quitar ${esc(t)}">×</button></span>`).join('');
  // Sugerencias solo mientras se escribe: coincidencias del catálogo (sin importar tildes) y, si no hay una exacta, lo escrito tal cual.
  function suggest(q){
    const v=clean(q),f=fold(v);if(!f)return [];
    const free=catalog().filter(t=>!picks.includes(t));
    const word=t=>fold(t).split(/[\s-]+/).some(w=>w.startsWith(f));
    const hits=[...free.filter(t=>fold(t).startsWith(f)),...free.filter(t=>!fold(t).startsWith(f)&&word(t))].slice(0,5);
    const exact=hits.some(t=>fold(t)===f)||picks.some(t=>fold(t)===f);
    return exact?hits:[...hits,{custom:v}];
  }

  function draw(){
    if(!root)return;
    const head=`<header class="fhead"><img src="assets/logo.webp" alt="Logo de Torneos" width="242" height="260">
<p class="fkick">Inscripción</p><h1>${esc(info?info.name||'Torneo':'Torneos')}</h1>
${info?`<p class="fmeta"><span class="fdot${info.open?'':' off'}"></span>${info.open?'Inscripciones abiertas':'Inscripciones cerradas'} · ${info.count} ${info.count===1?'inscrito':'inscritos'}</p>`:''}</header>`;
    let body;
    if(loading)body='<div class="gcard"><p class="hint">Cargando…</p></div>';
    else if(!info)body=`<div class="gcard"><p class="err">${esc(err)}</p></div>`;
    else if(done)body=`<div class="gcard fok">${CHECK}<h2>¡Listo, ${esc(done.name)}!</h2>
<p>Quedaste inscrito en «${esc(info.name||'el torneo')}».${done.teams.length?` Tus equipos favoritos: ${esc(done.teams.join(', '))}.`:''}</p>
<p class="hint">El organizador hará el sorteo y armará el calendario.</p></div>`;
    else if(!info.open)body=`<div class="gcard"><h2>Inscripciones cerradas</h2><p class="hint">Si todavía quieres participar, escríbele al organizador.</p></div>`;
    else body=`<form class="gcard" novalidate>
<label class="fld"><span>Tu nombre</span><input id="fname" name="name" autocomplete="name" autocapitalize="words" maxlength="40" placeholder="Como te conocen en el torneo" required></label>
<div class="fld"><span>Equipos de preferencia <small class="cnt" id="fcnt">${picks.length} de ${MAX} · opcional</small></span>
<div class="fchips" id="fchips">${chips()}</div>
<div class="fteam"${picks.length>=MAX?' hidden':''}><input id="fteam" maxlength="40" placeholder="Escribe un equipo" aria-label="Escribe un equipo" autocomplete="off" autocapitalize="words" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="fsug">
<ul class="fsug" id="fsug" role="listbox" hidden></ul></div>
<p class="hint">Es solo una preferencia: el sorteo reparte los equipos al azar.</p></div>
<p class="err" id="ferr" role="alert"></p>
<button class="btn pri fsend" type="submit">Inscribirme</button></form>`;
    root.innerHTML=`<div class="fwrap">${head}${body}</div>`;
  }

  let sugs=[],act=0;
  function showSugs(){
    const ul=root.querySelector('#fsug'),inp=root.querySelector('#fteam');if(!ul||!inp)return;
    sugs=suggest(inp.value);act=Math.min(act,Math.max(sugs.length-1,0));
    ul.hidden=!sugs.length;inp.setAttribute('aria-expanded',sugs.length?'true':'false');
    ul.innerHTML=sugs.map((s,i)=>`<li role="option" id="fs${i}" data-s="${i}" aria-selected="${i===act}"${i===act?' class="on"':''}>${s.custom?`Agregar «${esc(s.custom)}»`:esc(s)}</li>`).join('');
    if(sugs.length)inp.setAttribute('aria-activedescendant','fs'+act);else inp.removeAttribute('aria-activedescendant');
  }
  function refreshChips(){
    const c=root.querySelector('#fchips');if(c)c.innerHTML=chips();
    const n=root.querySelector('#fcnt');if(n)n.textContent=`${picks.length} de ${MAX} · opcional`;
    const w=root.querySelector('.fteam');if(w)w.hidden=picks.length>=MAX;
  }
  function pick(s){
    const inp=root.querySelector('#fteam'),e=root.querySelector('#ferr');if(e)e.textContent='';
    const t=typeof s==='string'?s:s.custom;
    if(t&&picks.length<MAX&&!picks.some(x=>fold(x)===fold(t)))picks.push(t);
    if(inp)inp.value='';act=0;refreshChips();showSugs();
    if(inp&&picks.length<MAX)inp.focus();
  }
  async function send(){
    if(sending)return;
    const nameEl=root.querySelector('#fname'),e=root.querySelector('#ferr'),btn=root.querySelector('.fsend');
    const name=nameEl.value.replace(/\s+/g,' ').trim();
    if(!name){e.textContent='Escribe tu nombre.';nameEl.focus();return}
    sending=true;btn.disabled=true;btn.textContent='Enviando…';e.textContent='';
    let r;try{r=await register(tok,name,picks)}catch(x){r={ok:false,error:'red'}}
    sending=false;
    if(r.ok){done={name,teams:picks.slice()};remember(done);info.count++;picks=[];draw();window.scrollTo(0,0);return}
    if(r.error==='cerrado'){info.open=false;draw();return}
    btn.disabled=false;btn.textContent='Inscribirme';
    e.textContent=ERRS[r.error]||'No se pudo enviar. Revisa tu conexión y vuelve a intentar.';
  }

  function bind(){
    // pointerdown evita que el campo pierda el foco (y se cierren las sugerencias) antes de elegir.
    root.addEventListener('pointerdown',ev=>{if(ev.target.closest('#fsug li'))ev.preventDefault()});
    root.addEventListener('click',ev=>{
      const li=ev.target.closest('#fsug li');if(li){pick(sugs[+li.dataset.s]);return}
      const rm=ev.target.closest('[data-rm]');if(rm){picks.splice(+rm.dataset.rm,1);refreshChips();return}
    });
    root.addEventListener('input',ev=>{if(ev.target.id==='fteam'){act=0;showSugs()}});
    root.addEventListener('focusout',ev=>{if(ev.target.id==='fteam'){const ul=root.querySelector('#fsug');if(ul)ul.hidden=true;ev.target.setAttribute('aria-expanded','false')}});
    root.addEventListener('focusin',ev=>{if(ev.target.id==='fteam')showSugs()});
    root.addEventListener('keydown',ev=>{
      if(ev.target.id!=='fteam')return;
      if(ev.key==='ArrowDown'||ev.key==='ArrowUp'){if(!sugs.length)return;ev.preventDefault();act=(act+(ev.key==='ArrowDown'?1:sugs.length-1))%sugs.length;showSugs()}
      else if(ev.key==='Enter'){ev.preventDefault();if(sugs.length)pick(sugs[act])}
      else if(ev.key==='Escape'){ev.target.value='';showSugs()}
    });
    root.addEventListener('submit',ev=>{ev.preventDefault();send()});
  }

  return {
    show(el,token){
      if(root===el&&tok===token)return;
      root=el;tok=token;info=null;picks=[];done=mine();bind();load();
    },
  };
}
