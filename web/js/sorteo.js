/* Lógica del sorteo (sin interfaz). Las preferencias de equipo de los inscritos nunca entran aquí:
   el reparto es siempre al azar. */
import {shuffle,lines} from './logica.js';

export const KINDS={todo:'Parejas y equipos',parejas:'Solo parejas',equipos:'Solo equipos'};

/* sorteos guardados antes de existir «kind» solo tenían modalidad individual o parejas */
export function kindOf(d){
  if(d&&KINDS[d.kind])return d.kind;
  if(d&&d.mode==='pairs')return lines(d.teams).length?'todo':'parejas';
  return 'equipos';
}

/* Devuelve {res} o {error}. res: {kind, pairs, units:[{p:[nombres], team}], left} */
export function sortear(names,teams,kind,rep){
  const pairs=kind!=='equipos',useT=kind!=='parejas';
  if(names.length<(pairs?2:1))return {error:pairs?'Escribe al menos 2 nombres para formar una pareja.':'Escribe al menos un nombre.'};
  if(useT&&!teams.length)return {error:kind==='todo'?'Escribe al menos un equipo, o elige «Solo parejas».':'Escribe al menos un equipo para sortear.'};
  const sh=shuffle(names),units=[];let left=null;
  if(pairs){for(let i=0;i+1<sh.length;i+=2)units.push([sh[i],sh[i+1]]);if(sh.length%2)left=sh[sh.length-1]}
  else sh.forEach(x=>units.push([x]));
  let tm=[];
  if(useT){
    if(teams.length>=units.length)tm=shuffle(teams).slice(0,units.length);
    else if(rep){while(tm.length<units.length)tm.push(...shuffle(teams));tm=shuffle(tm.slice(0,units.length))}
    else return {error:`Faltan equipos: hay ${teams.length} para ${units.length} ${pairs?'parejas':'participantes'}. Agrega más o permite repetidos.`};
  }
  return {res:{kind,pairs,units:units.map((p,i)=>({p,team:tm[i]||''})),left}};
}

/* Equipos preferidos por los inscritos, sin repetir, del más pedido al menos pedido.
   Sirve para armar el bombo de equipos; el reparto sigue siendo al azar. */
export function prefTeams(regs){
  const n=new Map();
  for(const r of regs||[])for(const t of r.teams||[]){const k=String(t).trim();if(k)n.set(k,(n.get(k)||0)+1)}
  return [...n.entries()].sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
}
