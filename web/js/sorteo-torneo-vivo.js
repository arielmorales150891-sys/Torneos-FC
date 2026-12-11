/* Pantalla del sorteo de grupos o llaves de un torneo (#sorteo-<id>), para compartir y proyectar.
   Cuando llega un sorteo nuevo: cuenta regresiva y, uno por uno, un rodillo frena sobre el participante y
   (en grupos) otro sobre su grupo; el nombre entra en su lugar. Maneja su propio DOM para que render() no lo corte. */
import {esc,part,label} from './logica.js';

const FRESH_MS=3*60*1000;
const reduced=()=>window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
const pick=(a,not)=>{if(!a.length)return not||'';if(a.length===1)return a[0];let x;do x=a[Math.floor(Math.random()*a.length)];while(x===not);return x};

export function createTournamentStage(){
  let root=null,lastN=null,run=0,playing=false,curKey='';

  const nm=(t,id)=>{const p=part(t,id);return p?label(t,p):'?'};
  const tm=(t,id)=>{const p=part(t,id);return p&&p.team?p.team:''};
  const who=(t,id)=>`<b>${esc(nm(t,id))}</b>${tm(t,id)?`<small>${esc(tm(t,id))}</small>`:''}`;
  const kindOf=t=>t.format==='groups'?'groups':'ko';
  const title=t=>kindOf(t)==='groups'?'Sorteo de grupos':'Sorteo de llaves';
  const head=t=>`<header class="sh"><span class="live"><i></i>${title(t)}</span><span>${t.seed&&t.seed.n?'Sorteo #'+esc(t.seed.n):''}${t.seed&&t.seed.lvl?' · con ranking':''}</span></header>
<h2>${esc(t.name||'Torneo')}</h2>`;

  /* tablero: grupos con sus lugares, o cruces de la primera ronda */
  function board(t,filled){
    const s=t.seed;
    if(s.kind==='groups')return `<div class="tgroups">${Object.entries(s.groups).map(([g,list])=>`<div class="tgc" data-g="${esc(g)}"><h3>Grupo ${esc(g)}</h3><ol>${list.map(id=>filled.has(id)?`<li class="tsl on" data-id="${esc(id)}">${who(t,id)}</li>`:`<li class="tsl" data-id="${esc(id)}"></li>`).join('')}</ol></div>`).join('')}</div>`;
    return `<div class="tko">${s.pairs.map(([a,b],i)=>`<div class="tkc" data-i="${i}"><small>Llave ${i+1}</small>${[a,b].map((id,j)=>id?(filled.has(id)?`<div class="tsl on" data-id="${esc(id)}">${who(t,id)}</div>`:`<div class="tsl" data-id="${esc(id)}"></div>`):`<div class="tsl bye on">Pasa directo</div>`).join('')}</div>`).join('')}</div>`;
  }
  const total=s=>s.kind==='groups'?s.steps.length:s.pairs.reduce((k,[,b])=>k+(b?2:1),0);

  function msg(m){root.innerHTML=`<section class="card"><p class="hint">${esc(m)}</p></section>`}
  function waiting(t){
    const n=t.parts.filter(p=>p.p1.trim()).length;
    root.innerHTML=`<section class="stage">${head(t)}<div class="spot"><div class="orb" aria-hidden="true"></div>
<p class="wt">Esperando el sorteo…</p><p class="ws">${n} ${t.mode==='pairs'?'parejas':'participantes'} en el bombo · esta pantalla se actualiza sola</p></div></section>`;
  }
  function still(t){
    const s=t.seed;
    root.innerHTML=`<section class="stage">${head(t)}${board(t,new Set(s.ids))}</section>`;
  }

  const wait=(ms,id)=>new Promise((ok,no)=>setTimeout(()=>id===run?ok():no('cancel'),ms));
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

  async function play(t){
    const id=++run,s=t.seed,rm=reduced(),N=total(s);playing=true;
    const sp=rm?0:N<=8?1:N<=16?.72:.5;
    root.innerHTML=`<section class="stage">${head(t)}<div class="spot" id="spot"></div>
<div class="sprog" aria-hidden="true"><i style="width:0"></i></div><p class="sp" aria-live="polite">0 de ${N}</p>
<div id="tboard">${board(t,new Set())}</div><button class="btn skip" type="button">Saltar animación</button></section>`;
    const spot=root.querySelector('#spot'),bar=root.querySelector('.sprog i'),pr=root.querySelector('.sp');
    root.querySelector('.skip').onclick=()=>{run++;playing=false;still(t)};
    if(spot.getBoundingClientRect().bottom>innerHeight)spot.scrollIntoView({block:'center',behavior:rm?'auto':'smooth'});
    let done=0;
    const place=pid=>{
      root.querySelectorAll('.tsl.new').forEach(x=>x.classList.remove('new'));
      const sl=root.querySelector(`.tsl[data-id="${CSS.escape(pid)}"]`);
      if(sl){sl.innerHTML=who(t,pid);sl.classList.add('on','new');if(!rm&&sl.getBoundingClientRect().top>innerHeight)sl.scrollIntoView({block:'nearest'})}
      done++;bar.style.width=(done/N*100)+'%';pr.textContent=`${done} de ${N}`;
    };
    try{
      if(!rm)for(const k of [3,2,1]){spot.innerHTML=`<div class="cd-n">${k}</div>`;await wait(900,id)}
      if(s.kind==='groups'){
        const letters=Object.keys(s.groups).map(g=>'Grupo '+g);
        for(let i=0;i<s.steps.length;i++){
          const st=s.steps[i],pot=s.pots[st.pot-1]||[],left=pot.filter(x=>!s.steps.slice(0,i).some(y=>y.id===x));
          spot.innerHTML=`<small class="slbl">Bombo ${st.pot}${s.pots.length>1?' de '+s.pots.length:''}</small><div class="reels"><div class="reel"></div></div><div class="treel"></div>`;
          await spin(spot.querySelector('.reel'),left.map(x=>nm(t,x)),nm(t,st.id),1400*sp,id);
          await wait(250*sp,id);
          await spin(spot.querySelector('.treel'),letters,'Grupo '+st.g,1100*sp,id);
          await wait(rm?400:700*sp,id);place(st.id);await wait(250*sp,id);
        }
      }else{
        const pool=s.ids.map(x=>nm(t,x)),used=new Set();
        for(let i=0;i<s.pairs.length;i++){
          const [a,b]=s.pairs[i];
          spot.innerHTML=`<small class="slbl">Llave ${i+1} de ${s.pairs.length}</small><div class="reels"><div class="reel"></div>${b?'<span class="amp">vs</span><div class="reel"></div>':''}</div>${b?'':'<div class="treel"></div>'}`;
          const rl=spot.querySelectorAll('.reel'),free=()=>pool.filter(x=>!used.has(x));
          await spin(rl[0],free(),nm(t,a),1300*sp,id);used.add(nm(t,a));place(a);
          if(b){await wait(300*sp,id);await spin(rl[1],free(),nm(t,b),1300*sp,id);used.add(nm(t,b));place(b)}
          else{await wait(200*sp,id);await spin(spot.querySelector('.treel'),['Pasa directo'],'Pasa directo',300*sp,id)}
          await wait(rm?400:900*sp,id);
        }
      }
      spot.classList.add('fin');spot.innerHTML=`<div class="fin-t">${s.kind==='groups'?'¡Grupos definidos!':'¡Cruces definidos!'}</div>`;
      root.querySelector('.skip').remove();
      await wait(2500,id);root.querySelectorAll('.tsl.new').forEach(x=>x.classList.remove('new'));
    }catch(e){if(e!=='cancel')throw e}
    if(id===run)playing=false;
  }

  return {
    show(el,{t,msg:m}){
      if(root!==el){root=el;run++;playing=false;lastN=null}
      if(!t){run++;playing=false;return msg(m)}
      const s=t.seed,ok=s&&(s.kind==='groups'?s.groups&&Array.isArray(s.steps):Array.isArray(s.pairs));
      if(!ok){run++;playing=false;lastN=s?s.n||0:0;curKey='';return waiting(t)}
      const key=s.n+'|'+s.at;
      if(playing&&key===curKey)return;
      const fresh=key!==curKey&&(lastN!==null||(s.at&&Date.now()-s.at<FRESH_MS));
      lastN=s.n;curKey=key;
      if(fresh)play(t);else{run++;playing=false;still(t)}
    },
    stop(){run++;playing=false;root=null;lastN=null;curKey=''},
  };
}
