/* Escenario del sorteo en vivo para espectadores (#sorteo).
   Cuando llega un sorteo nuevo: cuenta regresiva, rodillos que giran y frenan sobre cada nombre
   y cada equipo, y la tarjeta pasa a la grilla. Maneja su propio DOM para que render() no lo corte. */
import {esc,lines} from './logica.js';
import {KINDS,kindOf} from './sorteo.js';

const FRESH_MS=3*60*1000; /* al abrir la página, se anima un sorteo hecho hace menos de 3 minutos */
const reduced=()=>window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
const pick=(a,not)=>{if(!a.length)return not||'';if(a.length===1)return a[0];let x;do x=a[Math.floor(Math.random()*a.length)];while(x===not);return x};

export function createStage(){
  let root=null,lastN=null,run=0,playing=false,curD=null;

  const head=d=>`<header class="sh"><span class="live"><i></i>Sorteo en vivo</span><span>${d&&d.n?'#'+esc(d.n)+' · ':''}${esc(KINDS[kindOf(d)])}</span></header>
<h2>${esc(d&&d.title?d.title:'Sorteo')}</h2>`;
  const unitLbl=(r,i)=>(r.pairs?'Pareja ':'Participante ')+(i+1);
  const card=(r,u,i,cls)=>`<div class="scard${cls||''}"><small>${unitLbl(r,i)}</small><b>${esc(u.p.join(' / '))}</b>${u.team?`<span class="chip">${esc(u.team)}</span>`:''}</div>`;
  const leftH=r=>r.left?`<p class="sleft">${esc(r.left)} quedó sin pareja (número impar de nombres).</p>`:'';

  function msg(t){root.innerHTML=`<section class="card"><p class="hint">${esc(t)}</p></section>`}
  function waiting(d){
    const nm=lines(d&&d.names).length,tm=lines(d&&d.teams).length;
    root.innerHTML=`<section class="stage">${head(d)}<div class="spot"><div class="orb" aria-hidden="true"></div>
<p class="wt">Esperando el sorteo…</p><p class="ws">${nm?`${nm} nombres${tm&&kindOf(d)!=='parejas'?` · ${tm} equipos`:''} en el bombo · `:''}esta pantalla se actualiza sola</p></div></section>`;
  }
  function still(d){
    const r=d.res;
    root.innerHTML=`<section class="stage">${head(d)}<div class="sgrid">${r.units.map((u,i)=>card(r,u,i)).join('')}</div>${leftH(r)}</section>`;
  }

  const wait=(ms,id)=>new Promise((ok,no)=>setTimeout(()=>id===run?ok():no('cancel'),ms));
  /* gira un rodillo y frena sobre el valor final */
  function spin(el,pool,fin,dur,id){
    return new Promise((ok,no)=>{
      if(dur<=0){el.innerHTML=`<span>${esc(fin)}</span>`;el.classList.add('land');return ok()}
      const t0=performance.now();let cur='';
      (function tick(){
        if(id!==run)return no('cancel');
        const p=Math.min(1,(performance.now()-t0)/dur);
        if(p>=1){el.innerHTML=`<span>${esc(fin)}</span>`;el.classList.add('land');return ok()}
        cur=pick(pool,cur);el.innerHTML=`<span>${esc(cur)}</span>`;
        setTimeout(tick,45+300*p*p);
      })();
    });
  }

  async function play(d){
    const id=++run,r=d.res,rm=reduced();playing=true;curD=d;
    const s=rm?0:r.units.length<=6?1:r.units.length<=12?.75:.55;
    const names=[...new Set([...r.units.flatMap(u=>u.p),...lines(d.names)])];
    const teams=[...new Set([...r.units.map(u=>u.team).filter(Boolean),...lines(d.teams)])];
    root.innerHTML=`<section class="stage">${head(d)}<div class="spot" id="spot"></div>
<div class="sprog" aria-hidden="true"><i style="width:0"></i></div><p class="sp" aria-live="polite">0 de ${r.units.length}</p>
<div class="sgrid" id="sgrid"></div><div id="sleft"></div><button class="btn skip" type="button">Saltar animación</button></section>`;
    const spot=root.querySelector('#spot'),grid=root.querySelector('#sgrid'),bar=root.querySelector('.sprog i'),sp=root.querySelector('.sp');
    root.querySelector('.skip').onclick=()=>{run++;playing=false;still(d)};
    if(spot.getBoundingClientRect().bottom>innerHeight)spot.scrollIntoView({block:'center',behavior:rm?'auto':'smooth'});
    try{
      if(!rm)for(const k of [3,2,1]){spot.innerHTML=`<div class="cd-n">${k}</div>`;await wait(900,id)}
      for(let i=0;i<r.units.length;i++){
        const u=r.units[i],two=u.p.length>1;
        spot.innerHTML=`<small class="slbl">${unitLbl(r,i)}</small><div class="reels"><div class="reel"></div>${two?'<span class="amp">&amp;</span><div class="reel"></div>':''}</div>${u.team?'<div class="treel"></div>':''}`;
        const rl=spot.querySelectorAll('.reel');
        await spin(rl[0],names,u.p[0],1500*s,id);
        if(two){await wait(220*s,id);await spin(rl[1],names.filter(x=>x!==u.p[0]),u.p[1],1200*s,id)}
        if(u.team){await wait(260*s,id);await spin(spot.querySelector('.treel'),teams,u.team,1300*s,id)}
        await wait(rm?500:950*s,id);
        grid.querySelectorAll('.scard.new').forEach(x=>x.classList.remove('new'));
        grid.insertAdjacentHTML('beforeend',card(r,u,i,' new'));
        bar.style.width=((i+1)/r.units.length*100)+'%';sp.textContent=`${i+1} de ${r.units.length}`;
      }
      spot.classList.add('fin');spot.innerHTML='<div class="fin-t">¡Sorteo completo!</div>';
      root.querySelector('#sleft').innerHTML=leftH(r);
      root.querySelector('.skip').remove();
      await wait(2500,id);
      grid.querySelectorAll('.scard.new').forEach(x=>x.classList.remove('new'));
    }catch(e){if(e!=='cancel')throw e}
    if(id===run)playing=false;
  }

  return {
    /* state: {ok, msg, d} */
    show(el,{ok,msg:m,d}){
      if(root!==el){root=el;run++;playing=false}
      if(!ok){run++;playing=false;return msg(m)}
      if(!d||!d.res||!Array.isArray(d.res.units)){run++;playing=false;lastN=d?d.n||0:0;return waiting(d)}
      if(playing&&curD&&d.n===curD.n)return;
      const fresh=d.n!==lastN&&(lastN!==null||(d.at&&Date.now()-d.at<FRESH_MS));
      lastN=d.n;
      if(fresh)play(d);else{run++;playing=false;still(d)}
    },
    stop(){run++;playing=false;root=null;lastN=null},
  };
}
