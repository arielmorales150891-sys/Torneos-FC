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
  const mine=()=>{try{return JSON.parse(localStorage.getItem(memKey())||'[]')}catch(e){return []}};
  const remember=n=>{try{localStorage.setItem(memKey(),JSON.stringify([...mine(),n].slice(-10)))}catch(e){}};
  const catalog=()=>[...document.querySelectorAll('#teams option')].map(o=>o.value);

  async function load(){
    loading=true;draw();
    try{const r=await signupInfo(tok);if(r.ok){info=r;err=''}else{info=null;err=ERRS[r.error]||ERRS.no_existe}}
    catch(e){info=null;err='No se pudo cargar el formulario. Revisa tu conexión y recarga la página.'}
    loading=false;draw();
  }

  const chips=()=>{
    const all=[...catalog(),...picks.filter(p=>!catalog().includes(p))];
    return all.map(t=>{const n=picks.indexOf(t)+1;
      return `<button type="button" class="fchip${n?' on':''}" data-team="${esc(t)}" aria-pressed="${n?'true':'false'}">${n?`<i>${n}</i>`:''}${esc(t)}</button>`}).join('');
  };

  function draw(){
    if(!root)return;
    const prev=mine();
    const head=`<header class="fhead"><img src="assets/logo.webp" alt="Torneos FC" width="242" height="260">
<p class="fkick">Inscripción</p><h1>${esc(info?info.name||'Torneo':'Torneos FC')}</h1>
${info?`<p class="fmeta"><span class="fdot${info.open?'':' off'}"></span>${info.open?'Inscripciones abiertas':'Inscripciones cerradas'} · ${info.count} ${info.count===1?'inscrito':'inscritos'}</p>`:''}</header>`;
    let body;
    if(loading)body='<div class="gcard"><p class="hint">Cargando…</p></div>';
    else if(!info)body=`<div class="gcard"><p class="err">${esc(err)}</p></div>`;
    else if(done)body=`<div class="gcard fok">${CHECK}<h2>¡Listo, ${esc(done.name)}!</h2>
<p>Quedaste inscrito en «${esc(info.name||'el torneo')}».${done.teams.length?` Tus equipos favoritos: ${esc(done.teams.join(', '))}.`:''}</p>
<p class="hint">El organizador hará el sorteo y armará el calendario.</p>
<button class="btn" type="button" data-f="again">Inscribir a otra persona</button></div>`;
    else if(!info.open)body=`<div class="gcard"><h2>Inscripciones cerradas</h2><p class="hint">Si todavía quieres participar, escríbele al organizador.</p></div>`;
    else body=`<form class="gcard" novalidate>
<label class="fld"><span>Tu nombre</span><input id="fname" name="name" autocomplete="name" autocapitalize="words" maxlength="40" placeholder="Como te conocen en el torneo" required></label>
<div class="fld"><span>Equipos de preferencia <small class="cnt" id="fcnt">${picks.length} de ${MAX} · opcional</small></span>
<div class="fchips" id="fchips">${chips()}</div>
<div class="fother"><input id="fother" maxlength="40" placeholder="Otro equipo" aria-label="Otro equipo"><button class="btn" type="button" data-f="add">Agregar</button></div>
<p class="hint">Es solo una preferencia: el sorteo reparte los equipos al azar.</p></div>
<p class="err" id="ferr" role="alert"></p>
<button class="btn pri fsend" type="submit">Inscribirme</button></form>`;
    root.innerHTML=`<div class="fwrap">${head}${prev.length&&!done?`<p class="fprev">Desde este dispositivo ya inscribiste a: ${esc(prev.join(', '))}.</p>`:''}${body}</div>`;
  }

  function refreshChips(){const c=root.querySelector('#fchips');if(c)c.innerHTML=chips();const n=root.querySelector('#fcnt');if(n)n.textContent=`${picks.length} de ${MAX} · opcional`}
  function toggle(t){
    const i=picks.indexOf(t),e=root.querySelector('#ferr');if(e)e.textContent='';
    if(i>=0)picks.splice(i,1);
    else if(picks.length>=MAX){if(e)e.textContent=`Elige hasta ${MAX} equipos. Toca uno marcado para quitarlo.`;return}
    else picks.push(t);
    refreshChips();
  }
  async function send(){
    if(sending)return;
    const nameEl=root.querySelector('#fname'),e=root.querySelector('#ferr'),btn=root.querySelector('.fsend');
    const name=nameEl.value.replace(/\s+/g,' ').trim();
    if(!name){e.textContent='Escribe tu nombre.';nameEl.focus();return}
    sending=true;btn.disabled=true;btn.textContent='Enviando…';e.textContent='';
    let r;try{r=await register(tok,name,picks)}catch(x){r={ok:false,error:'red'}}
    sending=false;
    if(r.ok){remember(name);done={name,teams:picks.slice()};info.count++;picks=[];draw();window.scrollTo(0,0);return}
    if(r.error==='cerrado'){info.open=false;draw();return}
    btn.disabled=false;btn.textContent='Inscribirme';
    e.textContent=ERRS[r.error]||'No se pudo enviar. Revisa tu conexión y vuelve a intentar.';
  }

  function bind(){
    root.addEventListener('click',ev=>{
      const c=ev.target.closest('.fchip');if(c){toggle(c.dataset.team);return}
      const f=ev.target.closest('[data-f]');if(!f)return;
      if(f.dataset.f==='again'){done=null;draw();const n=root.querySelector('#fname');if(n)n.focus()}
      if(f.dataset.f==='add'){const o=root.querySelector('#fother'),v=o.value.replace(/\s+/g,' ').trim();if(!v)return;
        const have=[...catalog(),...picks].find(x=>x.toLowerCase()===v.toLowerCase())||v;o.value='';if(!picks.includes(have))toggle(have)}
    });
    root.addEventListener('keydown',ev=>{if(ev.target.id==='fother'&&ev.key==='Enter'){ev.preventDefault();root.querySelector('[data-f="add"]').click()}});
    root.addEventListener('submit',ev=>{ev.preventDefault();send()});
  }

  return {
    show(el,token){
      if(root===el&&tok===token)return;
      root=el;tok=token;info=null;picks=[];done=null;bind();load();
    },
  };
}
