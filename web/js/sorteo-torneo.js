/* Sorteo de grupos o de llaves de un torneo, a partir de la lista final de participantes.
   Con ranking de nivel (1 a 10, opcional):
   - Grupos: bombos por nivel; cada bombo reparte un participante por grupo, así los mejores quedan en grupos distintos.
   - Llaves: los mejores son cabezas de serie y se ubican para cruzarse lo más tarde posible; el resto se sortea.
   Sin ranking todo es al azar. El resultado se guarda en t.seed y generate() lo usa al armar el calendario. */
import {LET,shuffle,seedOrder,seedFits} from './logica.js';
export {seedFits};

export const LVL_DEF=5;
const lvlOf=(levels,id)=>{const v=+(levels&&levels[id]);return v>=1&&v<=10?v:LVL_DEF};
/* de mayor a menor nivel; los empates quedan en orden aleatorio */
const byLevel=(ids,levels)=>shuffle(ids).sort((a,b)=>lvlOf(levels,b)-lvlOf(levels,a));
const chunks=(a,k)=>{const o=[];for(let i=0;i<a.length;i+=k)o.push(a.slice(i,i+k));return o};

/* kind: 'groups' | 'ko'. Devuelve {kind, ids, lvl, ...} sin contador ni fecha. */
export function drawTournament(kind,ids,{groups=2,lvl=false,levels=null}={}){
  if(kind==='groups'){
    const G=groups,map={};for(let i=0;i<G;i++)map[LET[i]]=[];
    const pots=chunks(lvl?byLevel(ids,levels):shuffle(ids),G),steps=[];
    pots.forEach((pot,k)=>{
      /* cada integrante del bombo va a un grupo distinto; si el bombo es incompleto, a grupos al azar */
      const gs=shuffle(Object.keys(map)).slice(0,pot.length);
      shuffle(pot).forEach((id,i)=>{map[gs[i]].push(id);steps.push({id,g:gs[i],pot:k+1})});
    });
    return {kind,ids:ids.slice(),lvl:!!lvl,groups:map,pots:pots.map(p=>p.slice()),steps};
  }
  const n=ids.length;let P=1;while(P<n)P*=2;
  let order;
  if(lvl){const s=byLevel(ids,levels),h=Math.min(n,P/2);order=[...s.slice(0,h),...shuffle(s.slice(h))]}
  else order=shuffle(ids);
  return {kind:'ko',ids:ids.slice(),lvl:!!lvl,order,seeds:lvl?Math.min(n,P/2):0,pairs:firstRound(order)};
}

/* cruces de la primera ronda tal como los arma buildKO: [a, b] con b = null si a pasa directo */
export function firstRound(order){
  const n=order.length;let P=1;while(P<n)P*=2;
  const cur=seedOrder(P).map(s=>s<=n?order[s-1]:null),o=[];
  for(let i=0;i<cur.length;i+=2){const a=cur[i],b=cur[i+1];if(a||b)o.push(a&&b?[a,b]:[a||b,null])}
  return o;
}
