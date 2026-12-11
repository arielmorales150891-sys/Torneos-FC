/* Lógica de torneos copiada sin cambios de prototipo/index.html.
   No editar sin antes ampliar tests/calendario.test.js. */
const LET='ABCDEFGH';
const uid=()=>Math.random().toString(36).slice(2,10);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const lines=x=>String(x||'').split(/\n|,/).map(v=>v.trim()).filter(Boolean);
function clean(t){
  if(!t||!Array.isArray(t.parts)||!Array.isArray(t.matches))return null;
  const N=v=>v==null||v===''||isNaN(+v)?null:+v;
  t.matches.forEach(m=>['sa','sb','pa','pb','ord','ph','rd'].forEach(k=>m[k]=N(m[k])));
  ['legs','groups','adv','koSize','koLegsDef'].forEach(k=>t[k]=N(t[k])||0);
  return t;
}
const blank=n=>({id:uid(),name:n,mode:'ind',format:'league',legs:1,groups:2,adv:2,koSize:4,koLegsDef:1,finalOne:true,draw:true,third:false,parts:[],matches:[],groupsMap:null,started:false,proof:null});
const newPart=()=>({id:uid(),p1:'',p2:'',team:''});
const FMT={league:['Liga','Todos contra todos. Gana quien sume más puntos.'],ko:['Eliminación directa','Llaves: quien pierde queda fuera.'],groups:['Grupos + eliminatoria','Fase de grupos y luego llaves, estilo Mundial.'],leagueko:['Liga + eliminatoria','Todos contra todos; los mejores pasan a llaves.']};
/* ---------- modelo ---------- */
const part=(t,id)=>t.parts.find(p=>p.id===id);
const label=(t,p)=>p?(t.mode==='pairs'?`${p.p1} / ${p.p2}`:p.p1):'?';
const byId=(t,id)=>t.matches.find(m=>m.id===id);
const played=m=>m.sa!=null&&m.sb!=null;
const sorted=t=>t.matches.slice().sort((a,b)=>a.ord-b.ord);
function res(t,s){
  if(!s)return null;
  if(s.p)return s.p;
  if(s.w||s.l){const m=byId(t,s.w||s.l),w=winner(t,m);if(!w)return null;if(s.w)return w;const a=res(t,m.A);return w===a?res(t,m.B):a}
  if(s.q){if(!stageDone(t,s.q))return null;const r=table(t,s.q)[s.pos-1];return r?r.id:null}
  return null;
}
const leg2=(t,m)=>t.matches.find(x=>x.leg2of===m.id);
function winner(t,m){
  if(m.leg2of)m=byId(t,m.leg2of);
  const a=res(t,m.A),b=res(t,m.B),l2=leg2(t,m);
  if(!l2){
    if(!played(m)||!a||!b)return null;
    if(m.sa!==m.sb)return m.sa>m.sb?a:b;
    if(m.pa!=null&&m.pb!=null&&m.pa!==m.pb)return m.pa>m.pb?a:b;
    return null;
  }
  if(!played(m)||!played(l2)||!a||!b)return null;
  const ga=m.sa+l2.sb,gb=m.sb+l2.sa;
  if(ga!==gb)return ga>gb?a:b;
  if(l2.pa!=null&&l2.pb!=null&&l2.pa!==l2.pb)return l2.pa>l2.pb?b:a; /* en la vuelta, A es el equipo B de la ida */
  return null;
}
/* goles globales de una llave para un lado (A o B de la ida) */
function agg(t,m){const l2=leg2(t,m);if(!played(m))return null;const two=l2&&played(l2);return {a:m.sa+(two?l2.sb:0),b:m.sb+(two?l2.sa:0),two,legs:!!l2,pa:two?l2.pb:m.pa,pb:two?l2.pa:m.pb}}
function srcLabel(t,s){
  if(s.w)return 'Ganador '+byId(t,s.w).lbl;
  if(s.l)return 'Perdedor '+byId(t,s.l).lbl;
  if(s.q)return s.q==='L'?`${s.pos}° de la liga`:`${s.pos}° del Grupo ${s.q}`;
  return '?';
}
const nameOf=(t,s)=>{const id=res(t,s);return id?label(t,part(t,id)):srcLabel(t,s)};
function keysOf(t,s){
  const r=res(t,s);if(r)return [r];
  if(s.w||s.l){const m=byId(t,s.w||s.l);return [...keysOf(t,m.A),...keysOf(t,m.B)]}
  if(s.q)return ['q'+s.q+s.pos];
  return [];
}
const mKeys=(t,m)=>new Set([...keysOf(t,m.A),...keysOf(t,m.B)]);
const hits=(a,b)=>{for(const x of a)if(b.has(x))return true;return false};
function deps(t,m){
  const o=m.leg2of?[m.leg2of]:[];for(const s of [m.A,m.B]){if(s.w||s.l)o.push(s.w||s.l);if(s.q)t.matches.forEach(x=>{if(x.g===s.q)o.push(x.id)})}
  return o;
}
const stageDone=(t,g)=>{const ms=t.matches.filter(m=>m.g===g);return ms.length>0&&ms.every(played)};
function table(t,g){
  const ids=g==='L'?t.parts.map(p=>p.id):(t.groupsMap&&t.groupsMap[g])||[];
  const s={};ids.forEach(id=>s[id]={id,pj:0,g:0,e:0,p:0,gf:0,gc:0,pts:0});
  t.matches.forEach(m=>{
    if(m.g!==g||!played(m))return;const a=s[m.A.p],b=s[m.B.p];if(!a||!b)return;
    a.pj++;b.pj++;a.gf+=m.sa;a.gc+=m.sb;b.gf+=m.sb;b.gc+=m.sa;
    if(m.sa>m.sb){a.g++;b.p++;a.pts+=3}else if(m.sb>m.sa){b.g++;a.p++;b.pts+=3}else{a.e++;b.e++;a.pts++;b.pts++}
  });
  return Object.values(s).sort((x,y)=>y.pts-x.pts||(y.gf-y.gc)-(x.gf-x.gc)||y.gf-x.gf||y.g-x.g||label(t,part(t,x.id)).localeCompare(label(t,part(t,y.id))));
}

/* ---------- generación ---------- */
function rr(ids){
  const a=ids.slice();if(a.length%2)a.push(null);const n=a.length,out=[];
  for(let r=0;r<n-1;r++){
    for(let i=0;i<n/2;i++){const x=a[i],y=a[n-1-i];if(x&&y)out.push(r%2?[y,x]:[x,y])}
    a.splice(1,0,a.pop());
  }
  return out;
}
function seedOrder(P){let o=[1];while(o.length<P){const n=o.length*2;o=o.flatMap(x=>[x,n+1-x])}return o}
const roundName=n=>({2:'Final',4:'Semifinal',8:'Cuartos',16:'Octavos',32:'Dieciseisavos'})[n]||'Ronda de '+n;
const mk=o=>Object.assign({id:uid(),sa:null,sb:null,pa:null,pb:null,ord:0,g:null},o);
function buildKO(t,sources){
  const n=sources.length;let P=1;while(P<n)P*=2;
  let cur=seedOrder(P).map(s=>s<=n?sources[s-1]:null),r=0,semis=null,fin=null;
  while(cur.length>1){
    const next=[],rm=[],rn=roundName(cur.length);
    for(let i=0;i<cur.length;i+=2){
      const a=cur[i],b=cur[i+1];
      if(a&&b){const m=mk({st:'elim',rd:r,ph:10+r,A:a,B:b});rm.push(m);next.push({w:m.id})}else next.push(a||b);
    }
    rm.forEach((m,i)=>m.lbl=rm.length>1?`${rn} ${i+1}`:rn);
    if(cur.length===4)semis=rm;
    if(cur.length===2)fin=rm[0];
    t.matches.push(...rm);cur=next;r++;
  }
  if(t.third&&semis&&semis.length===2&&fin){
    t.matches.push(mk({st:'elim',rd:fin.rd,ph:fin.ph,third:true,lbl:'3er lugar',A:{l:semis[0].id},B:{l:semis[1].id}}));
    fin.ph++;
  }
}
function rephase(t){
  const ko=t.matches.filter(m=>m.st==='elim');if(!ko.length)return;
  const R=Math.max(...ko.map(m=>m.rd));let P=10;
  const put=ties=>{if(!ties.length)return;ties.forEach(m=>m.ph=P);const l2=ko.filter(x=>x.leg2of&&ties.some(m=>m.id===x.leg2of));if(l2.length){l2.forEach(x=>x.ph=P+1);P+=2}else P++};
  for(let r=0;r<=R;r++){put(ko.filter(m=>m.rd===r&&!m.leg2of&&m.third));put(ko.filter(m=>m.rd===r&&!m.leg2of&&!m.third))}
}
const koKey=m=>m.third?'third':String(m.rd);
const tiesOf=(t,k)=>t.matches.filter(m=>m.st==='elim'&&!m.leg2of&&koKey(m)===k);
const legsOf=(t,k)=>tiesOf(t,k).some(m=>leg2(t,m))?2:1;
function setLegs(t,k,n){
  const ties=tiesOf(t,k),ids=new Set(ties.map(m=>m.id));
  if(n===2){
    if(t.matches.some(x=>played(x)&&!x.leg2of&&deps(t,x).some(d=>ids.has(d))&&!ids.has(x.id)))return 'La ronda siguiente ya tiene resultados; no se puede agregar la vuelta.';
    ties.forEach(m=>{if(leg2(t,m))return;m.pa=null;m.pb=null;t.matches.push(mk({st:'elim',rd:m.rd,third:!!m.third,lbl:m.lbl,leg2of:m.id,A:{...m.B},B:{...m.A},ord:1e6}))});
  }else{
    const l2s=t.matches.filter(x=>x.leg2of&&ids.has(x.leg2of));
    if(l2s.some(played))return 'Ya se jugó algún partido de vuelta en esta ronda; borra ese resultado primero.';
    const rm=new Set(l2s.map(x=>x.id));t.matches=t.matches.filter(x=>!rm.has(x.id));t.live=liveIds(t).filter(x=>!rm.has(x));
  }
  rephase(t);optimize(t);return '';
}
function valid(t,n){
  if(t.format==='league'&&n<2)return 'Necesitas al menos 2 participantes.';
  if(t.format==='ko'&&n<2)return 'Necesitas al menos 2 participantes.';
  if(t.format==='leagueko'){if(n<3)return 'Necesitas al menos 3 participantes.';if(t.koSize<2||t.koSize>n)return `Clasifican entre 2 y ${n}.`}
  if(t.format==='groups'){
    if(n<2*t.groups)return `Con ${t.groups} grupos necesitas al menos ${2*t.groups} participantes.`;
    if(t.adv>Math.floor(n/t.groups))return `Con ${n} participantes en ${t.groups} grupos no pueden clasificar ${t.adv} por grupo.`;
    if(t.groups*t.adv<2)return 'Deben clasificar al menos 2 en total.';
  }
  return '';
}
function estimate(t,n){
  const c=k=>k*(k-1)/2,th=t.third?1:0,L=t.legs||1;
  const ko=q=>{if(q<2)return 0;const ties=q-1+(q>=4?th:0);return t.koLegsDef===2?ties*2-(t.finalOne?1+(q>=4?th:0):0):ties};
  if(t.format==='league')return c(n)*L;
  if(t.format==='ko')return ko(n);
  if(t.format==='leagueko')return c(n)*L+ko(t.koSize);
  let s=0;for(let i=0;i<t.groups;i++)s+=c(Math.floor(n/t.groups)+(i<n%t.groups?1:0));
  return s*L+ko(t.groups*t.adv);
}
/* El sorteo del torneo (t.seed, ver sorteo-torneo.js) sirve si es del mismo formato, la misma lista
   de participantes y, en grupos, la misma cantidad de grupos. */
function seedFits(t,ids){
  const s=t.seed;if(!s||!Array.isArray(s.ids)||s.ids.length!==ids.length)return false;
  const set=new Set(ids);if(!s.ids.every(id=>set.has(id)))return false;
  if(t.format==='ko')return s.kind==='ko'&&Array.isArray(s.order)&&s.order.length===ids.length&&s.order.every(id=>set.has(id));
  if(t.format==='groups')return s.kind==='groups'&&!!s.groups&&Object.keys(s.groups).length===t.groups&&Object.values(s.groups).flat().length===ids.length;
  return false;
}
function generate(t){
  const ps=t.parts.filter(p=>p.p1.trim()&&(t.mode==='ind'||p.p2.trim()));
  const e=valid(t,ps.length);if(e)return e;
  t.parts=ps;t.matches=[];t.groupsMap=null;
  const ids=ps.map(p=>p.id);
  if(t.format==='league'||t.format==='leagueko'){
    const legs=t.legs;
    rr(ids).forEach(([a,b])=>t.matches.push(mk({st:'liga',g:'L',ph:0,leg:1,A:{p:a},B:{p:b}})));
    if(legs===2)rr(ids).forEach(([a,b])=>t.matches.push(mk({st:'liga',g:'L',ph:1,leg:2,A:{p:b},B:{p:a}})));
    if(t.format==='leagueko')buildKO(t,[...Array(t.koSize)].map((_,i)=>({q:'L',pos:i+1})));
  }else if(t.format==='ko'){
    const seeded=seedFits(t,ids)?t.seed.order:(t.draw?shuffle(ids):ids);
    buildKO(t,seeded.map(id=>({p:id})));
  }else{
    const G=t.groups,map={};for(let i=0;i<G;i++)map[LET[i]]=[];
    if(seedFits(t,ids))for(let i=0;i<G;i++)map[LET[i]]=(t.seed.groups[LET[i]]||[]).slice();
    else (t.draw?shuffle(ids):ids).forEach((id,i)=>{const r=Math.floor(i/G),c=i%G;map[LET[r%2?G-1-c:c]].push(id)});
    Object.entries(map).forEach(([g,gi])=>{const pr=rr(gi);pr.forEach(([a,b])=>t.matches.push(mk({st:'grupo',g,ph:0,leg:1,A:{p:a},B:{p:b}})));if(t.legs===2)pr.forEach(([a,b])=>t.matches.push(mk({st:'grupo',g,ph:1,leg:2,A:{p:b},B:{p:a}})))});
    t.groupsMap=map;const src=[];
    for(let p=1;p<=t.adv;p++)for(let i=0;i<G;i++)src.push({q:LET[i],pos:p});
    buildKO(t,src);
  }
  const ko=t.matches.filter(m=>m.st==='elim');
  if(ko.length&&t.koLegsDef===2){const R=Math.max(...ko.map(m=>m.rd));
    ko.forEach(m=>{if(m.rd===R&&t.finalOne)return;t.matches.push(mk({st:'elim',rd:m.rd,third:!!m.third,lbl:m.lbl,leg2of:m.id,A:{...m.B},B:{...m.A}}))})}
  rephase(t);
  t.matches.forEach((m,i)=>m.ord=i);
  t.started=true;optimize(t);return '';
}
/* ---------- orden del calendario ----------
   Busca el orden con menos "partidos seguidos" (alguien que juega dos veces sin descanso).
   Respeta las fases (ida antes que vuelta, grupos antes que llaves, cada ronda antes que la siguiente).
   Prueba 0 seguidos, luego 1, etc. Si una búsqueda se agota completa, ese número es imposible. */
function optimize(t){
  const all=sorted(t),fixed=all.filter(played),pend=all.filter(m=>!played(m));
  const F=fixed.length,N=pend.length,K=pend.map(m=>mKeys(t,m)),PH=pend.map(m=>m.ph);
  const last0=new Map();fixed.forEach((m,i)=>mKeys(t,m).forEach(k=>last0.set(k,i)));
  const prev0=F?mKeys(t,fixed[F-1]):new Set();
  /* cota inferior: choques que ningún orden puede evitar entre fases y dentro de fases */
  const phs=[...new Set(PH)].sort((a,b)=>a-b),pix=new Map(phs.map((p,i)=>[p,i]));
  const grp=phs.map(p=>PH.map((x,i)=>x===p?i:-1).filter(i=>i>=0));
  const allHit=(A,B)=>A.every(i=>B.every(j=>i===j||hits(K[i],K[j])));
  const within=grp.map(g=>g.length>1&&allHit(g,g)?g.length-1:0);
  const trans=grp.map((g,k)=>k+1<grp.length&&allHit(g,grp[k+1])?1:0);
  const from=[];for(let k=grp.length-1;k>=0;k--)from[k]=within[k]+(k+1<grp.length?trans[k]+from[k+1]:0);
  let ops=0;
  function run(limit,budget){
    const used=new Uint8Array(N),seq=[],last=new Map(last0);let nodes=0,hit=false;
    function rec(prev,conf,pos){
      if(pos===N)return true;
      if(++nodes>budget){hit=true;return false}
      let ph=Infinity;for(let i=0;i<N;i++)if(!used[i]&&PH[i]<ph)ph=PH[i];
      const k=pix.get(ph);if(k+1<grp.length&&conf+trans[k]+from[k+1]>limit)return false;
      const c=[];
      for(let i=0;i<N;i++){
        if(used[i]||PH[i]!==ph)continue;ops++;
        const x=hits(prev,K[i])?1:0;if(conf+x>limit)continue;
        let rc=-1e9,sum=0;for(const k of K[i]){const v=last.has(k)?last.get(k):-1e3;if(v>rc)rc=v;sum+=v}
        c.push([x,rc,sum,i]);
      }
      c.sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]||a[3]-b[3]);
      for(const [x,,,i] of c){
        used[i]=1;seq.push(i);const sv=[];for(const k of K[i]){sv.push([k,last.get(k)]);last.set(k,F+pos)}
        if(rec(K[i],conf+x,pos+1))return true;
        if(hit)return false;
        for(const [k,v] of sv)v===undefined?last.delete(k):last.set(k,v);
        seq.pop();used[i]=0;
      }
      return false;
    }
    const ok=rec(prev0,0,0);return {ok,seq,hit};
  }
  const count=seq=>{let c=0,p=prev0;seq.forEach(i=>{if(hits(p,K[i]))c++;p=K[i]});return c};
  const g=run(Infinity,Infinity);let best=g.seq,bc=count(g.seq),proven=true;
  const budget=Math.max(4000,Math.floor(2e7/(N*N+1)));
  for(let L=0;L<bc;L++){
    if(ops>1.2e8){proven=false;break}
    const r=run(L,budget);
    if(r.ok){best=r.seq;bc=count(r.seq);break}
    if(r.hit)proven=false;
  }
  fixed.forEach((m,i)=>m.ord=i);best.forEach((pi,j)=>pend[pi].ord=F+j);
  t.proof={proven,sig:sorted(t).map(m=>m.id).join()};
}
function champion(t){
  const f=t.matches.find(m=>m.st==='elim'&&m.lbl==='Final'&&!m.leg2of);
  if(f){const w=winner(t,f);return w?part(t,w):null}
  if(t.format==='league'&&t.matches.length&&t.matches.every(played))return part(t,table(t,'L')[0].id);
  return null;
}
const MAXLIVE=4;
const liveIds=t=>Array.isArray(t.live)?t.live:(t.live?[t.live]:[]);
const liveL=t=>liveIds(t).map(id=>byId(t,id)).filter(m=>m&&!played(m));
/* un participante no puede estar en dos partidos en juego a la vez */
const clash=(t,m,lvs)=>{const k=mKeys(t,m);return lvs.some(x=>x!==m&&hits(k,mKeys(t,x)))};
function needPens(t,m,A,B){
  if(m.st!=='elim'||isNaN(A)||isNaN(B))return false;
  if(!m.leg2of)return !leg2(t,m)&&A===B;
  const f=byId(t,m.leg2of);return played(f)&&A+f.sb===B+f.sa;
}
const blocked=(t,m)=>{const id=m.leg2of||m.id;return t.matches.some(x=>played(x)&&x.leg2of!==id&&x.id!==m.id&&deps(t,x).includes(id))};
const resolvedCount=t=>t.matches.reduce((n,m)=>n+[m.A,m.B].filter(s=>!s.p&&res(t,s)).length,0);

export {seedFits,LET,uid,esc,shuffle,lines,clean,blank,newPart,FMT,part,label,byId,played,sorted,res,leg2,winner,agg,srcLabel,nameOf,keysOf,mKeys,hits,deps,stageDone,table,rr,seedOrder,roundName,mk,buildKO,rephase,koKey,tiesOf,legsOf,setLegs,valid,estimate,generate,optimize,champion,MAXLIVE,liveIds,liveL,clash,needPens,blocked,resolvedCount};
