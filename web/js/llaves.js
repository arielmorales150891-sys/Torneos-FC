/* Llaves en vivo a pantalla completa (#llaves-<id>): solo el cuadro de eliminatoria, pensado para
   proyectarse en una TV o dejarse abierto en el celular. Se actualiza con Realtime como la vista de participantes. */
import {esc,part,label,byId,played,res,leg2,winner,agg,srcLabel,roundName,champion,liveIds} from './logica.js';

const LOGO='<img src="assets/logo.webp" alt="Logo de Torneos" width="242" height="260">';

export function createBracket(){
  let prev=new Map(); /* línea → marcador mostrado, para destacar lo que acaba de cambiar */
  let seen=false;

  function line(t,m,s,id,goals,pen,w,key){
    const p=id?part(t,id):null,shown=goals==null?'':String(goals)+(pen!=null?`·${pen}`:'');
    const chg=seen&&prev.has(key)&&prev.get(key)!==shown&&shown!=='';prev.set(key,shown);
    const cls=w?(w===id?' win':' lose'):'';
    const who=p?`<span class="kn">${esc(label(t,p))}${p.team?`<small>${esc(p.team)}</small>`:''}</span>`:`<span class="kn tbd">${esc(srcLabel(t,s))}</span>`;
    return `<div class="kr${cls}${chg?' chg':''}">${who}<b class="ks">${esc(goals??'')}${pen!=null?`<sup>(${esc(pen)})</sup>`:''}</b></div>`;
  }

  function card(t,m){
    const w=winner(t,m),a=res(t,m.A),b=res(t,m.B),g=agg(t,m),l2=leg2(t,m),live=liveIds(t);
    const onAir=(live.includes(m.id)&&!played(m))||(l2&&live.includes(l2.id)&&!played(l2));
    let foot='';
    if(l2&&!played(m))foot='<div class="kx">Ida y vuelta</div>';
    else if(l2){const ida=played(m)?`${m.sa}–${m.sb}`:'–',vta=played(l2)?`${l2.sb}–${l2.sa}`:'–';
      foot=`<div class="kx">Ida ${esc(ida)} · Vuelta ${esc(vta)}${g&&g.two?' · <b>Global</b>':''}</div>`}
    return `<div class="km${onAir?' air':''}${w?' done':''}"><div class="kt"><span>${esc(m.lbl)}</span>${onAir?'<b class="kon"><i></i>En juego</b>':''}</div>
${line(t,m,m.A,a,g&&g.a,g&&g.pa,w,m.id+'a')}${line(t,m,m.B,b,g&&g.b,g&&g.pb,w,m.id+'b')}${foot}</div>`;
  }

  /* Posición de cada partido en el árbol: la final ocupa todas las filas y cada partido reparte las suyas entre sus dos
     partidos de origen. Si un lado entra directo (pase libre, o viene de la liga o los grupos) el otro origen se queda
     con todo el espacio y queda alineado con su siguiente partido. */
  function layout(t,ko,R){
    const fin=ko.find(m=>m.rd===R&&!m.third);const pos=[];
    const walk=(m,r,start,span)=>{if(!m)return;const ca=m.A&&m.A.w?byId(t,m.A.w):null,cb=m.B&&m.B.w?byId(t,m.B.w):null;
      pos.push({m,r,start,span,ca,cb});
      if(ca&&cb){walk(ca,r-1,start,span/2);walk(cb,r-1,start+span/2,span/2)}else walk(ca||cb,r-1,start,span)};
    walk(fin,R,0,Math.pow(2,R));return {fin,pos};
  }

  function body(t,vw,vh){
    const ko=t.matches.filter(m=>m.st==='elim'&&!m.leg2of);
    if(!ko.length)return `<div class="kmsg"><p>${t.format==='league'?'Este torneo es solo de liga: no tiene llaves.':'Las llaves todavía no están armadas.'}</p></div>`;
    const R=Math.max(...ko.map(m=>m.rd)),cols=R+1,rows=Math.pow(2,R);
    const {fin,pos}=layout(t,ko,R),third=ko.find(m=>m.third),ch=champion(t);
    const crown=ch?`<div class="kch"><span>Campeón</span><b>${esc(label(t,ch))}</b>${ch.team?`<small>${esc(ch.team)}</small>`:''}</div>`:'';
    const thirdH=third?`<div class="k3"><div class="kh">3er lugar</div>${card(t,third)}</div>`:'';
    const names=[];for(let r=0;r<cols;r++)names.push(roundName(Math.pow(2,R-r+1)));
    /* Cuadro en árbol si cada ronda cabe con un ancho legible; si no (celular vertical con muchas rondas), lista por ronda. */
    const gap=Math.max(18,Math.min(56,vw*.03)),colW=(vw-32-gap*(cols-1))/cols;
    if(colW<150){
      const secs=[];
      for(let r=R;r>=0;r--){const ms=ko.filter(m=>m.rd===r&&!m.third).sort((x,y)=>x.lbl.localeCompare(y.lbl,'es',{numeric:true}));
        secs.push(`<section class="ksec"><div class="kh">${esc(names[r])}</div>${r===R?crown:''}<div class="kgrid">${ms.map(m=>card(t,m)).join('')}</div>${r===R?thirdH:''}</section>`)}
      return `<div class="klist">${secs.join('')}</div>`;
    }
    /* Tamaño de letra: que el partido con menos espacio vertical quepa (alto aproximado de una tarjeta, en em). */
    const legs=ko.some(m=>leg2(t,m)),cardEm=legs?7.9:6.9,minSpan=Math.min(...pos.map(p=>p.span));
    const H=Math.max(vh-(vh<500?122:150),160),fs=Math.max(9,Math.min(22,H*minSpan/rows/cardEm,colW/13.5));
    const cells=pos.map(({m,r,start:st,span,ca,cb})=>{
      const start=st+1,hot=c=>c&&winner(t,c)?' hot':'',two=ca&&cb;
      const cn=r>0&&(ca||cb)?`<i class="cv${hot(ca)}" style="top:${two?25:50}%;bottom:50%"></i><i class="cv${hot(cb)}" style="top:50%;bottom:${two?25:50}%"></i><i class="ci${res(t,m.A)&&res(t,m.B)?' hot':''}"></i>`:'';
      const out=m!==fin?`<i class="co${winner(t,m)?' hot':''}"></i>`:'';
      const inner=m===fin?`<div class="kfin">${crown}${card(t,m)}${thirdH}</div>`:card(t,m);
      return `<div class="kc" style="grid-column:${r+1};grid-row:${start}/span ${span}">${cn}${out}${inner}</div>`}).join('');
    return `<div class="ktree" style="--cols:${cols};--rows:${rows};--gap:${gap}px;--fs:${fs.toFixed(1)}px;--minh:${Math.ceil(rows/minSpan*fs*cardEm)}px">
<div class="kheads">${names.map(n=>`<div class="kh">${esc(n)}</div>`).join('')}</div>
<div class="kgridt">${cells}</div></div>`;
  }

  return {
    html({t,msg,at}){
      const vw=window.innerWidth,vh=window.innerHeight;
      const fsBtn=document.fullscreenEnabled?`<button class="kbtn" data-act="kfull" aria-label="Pantalla completa" title="Pantalla completa">${document.fullscreenElement?'⤡':'⤢'}</button>`:'';
      const head=`<header class="khead"><div class="kbrand">${LOGO}<div><p class="kkick"><i></i>Llaves · en vivo</p><h1>${esc(t?t.name||'Torneo':'Torneos')}</h1></div></div>
<div class="kside">${at?`<span class="kat">Actualizado ${esc(at.toLocaleTimeString('es',{hour:'2-digit',minute:'2-digit'}))}</span>`:''}${fsBtn}</div></header>`;
      let main;
      if(!t)main=`<div class="kmsg"><p>${esc(msg)}</p></div>`;
      else if(!t.started)main='<div class="kmsg"><p>El organizador todavía no genera el calendario.</p></div>';
      else main=body(t,vw,vh);
      const out=`<div class="kwrap">${head}<div class="kbody">${main}</div></div>`;
      if(t)seen=true;
      return out;
    },
    reset(){prev=new Map();seen=false},
  };
}
