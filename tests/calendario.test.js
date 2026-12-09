/* Pruebas de caracterización de la lógica del prototipo (web/js/logica.js).
   Fijan el comportamiento actual: si alguna falla tras un cambio, el cambio altera el calendario. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../web/js/logica.js';

/* Math.random determinista (mulberry32) para sorteos y uid */
function seed(s){Math.random=()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function torneo(format,n,o={}){
  const t=Object.assign(L.blank('Prueba'),{format},o);
  for(let i=0;i<n;i++)t.parts.push({...L.newPart(),p1:'J'+(i+1)});
  return t;
}
function generado(format,n,o={},s=42){seed(s);const t=torneo(format,n,o);assert.equal(L.generate(t),'');return t}
const seguidos=t=>{const a=L.sorted(t),K=a.map(m=>L.mKeys(t,m));let c=0;for(let i=1;i<a.length;i++)if(L.hits(K[i-1],K[i]))c++;return c};
const nombre=(t,m)=>`${L.nameOf(t,m.A)}-${L.nameOf(t,m.B)}`;
const id=(t,n)=>t.parts.find(p=>p.p1===n).id;
function jugar(t,m,sa,sb,pa=null,pb=null){Object.assign(m,{sa,sb,pa,pb})}

test('seedOrder cruza primero con último', ()=>{
  assert.deepEqual(L.seedOrder(4),[1,4,2,3]);
  assert.deepEqual(L.seedOrder(8),[1,8,4,5,2,7,3,6]);
});

test('rr: cada par juega una sola vez y nadie juega dos veces por fecha', ()=>{
  for(const n of [2,3,4,5,6,7,8]){
    const ids=[...Array(n)].map((_,i)=>'p'+i),out=L.rr(ids);
    assert.equal(out.length,n*(n-1)/2);
    const pares=new Set(out.map(p=>p.slice().sort().join()));
    assert.equal(pares.size,out.length);
  }
});

test('valid: mensajes de error del prototipo', ()=>{
  assert.equal(L.valid(torneo('league',0),1),'Necesitas al menos 2 participantes.');
  assert.equal(L.valid(torneo('leagueko',0,{koSize:4}),2),'Necesitas al menos 3 participantes.');
  assert.equal(L.valid(torneo('groups',0,{groups:2,adv:2}),3),'Con 2 grupos necesitas al menos 4 participantes.');
  assert.equal(L.valid(torneo('groups',0,{groups:2,adv:3}),5),'Con 5 participantes en 2 grupos no pueden clasificar 3 por grupo.');
  assert.equal(L.valid(torneo('league',0),2),'');
});

const CASOS=[
  /* formato, n, opciones, partidos, seguidos esperados */
  ['league',6,{},15,0],
  ['league',4,{},6,2],
  ['league',3,{},3,2],
  ['league',4,{legs:2},12,4],
  ['leagueko',6,{koSize:4},18,1],
  ['ko',8,{},7,1],
  ['ko',5,{third:true},5,2],
  ['groups',8,{groups:2,adv:2},15,1],
  ['groups',6,{groups:2,adv:2,koLegsDef:2},11,1],
];

for(const [f,n,o,total,seg] of CASOS){
  test(`generate ${f} n=${n} ${JSON.stringify(o)}`, ()=>{
    const t=generado(f,n,o);
    assert.equal(t.matches.length,total);
    assert.equal(L.estimate(t,n),total,'estimate coincide con lo generado');
    assert.equal(seguidos(t),seg,'partidos seguidos');
    assert.equal(t.proof.proven,true,'el mínimo está demostrado');
    assert.equal(t.proof.sig,L.sorted(t).map(m=>m.id).join());
    /* ord es una permutación 0..N-1 */
    assert.deepEqual(t.matches.map(m=>m.ord).sort((a,b)=>a-b),[...Array(total).keys()]);
    /* cada partido va después de aquello de lo que depende */
    for(const m of t.matches)for(const d of L.deps(t,m))assert.ok(L.byId(t,d).ord<m.ord);
    /* las fases nunca retroceden */
    const ph=L.sorted(t).map(m=>m.ph);
    for(let i=1;i<ph.length;i++)assert.ok(ph[i]>=ph[i-1]);
  });
}

test('orden exacto de la liga de 6 (referencia del prototipo)', ()=>{
  const t=generado('league',6);
  assert.deepEqual(L.sorted(t).map(m=>nombre(t,m)),
    ["J1-J6","J2-J5","J3-J4","J5-J1","J6-J2","J1-J4","J5-J3","J4-J6","J1-J2","J6-J5","J3-J2","J4-J5","J3-J1","J2-J4","J3-J6"]);
});

test('reparto en grupos en serpiente con sorteo sembrado', ()=>{
  const t=generado('groups',8,{groups:2,adv:2});
  const g=Object.fromEntries(Object.entries(t.groupsMap).map(([k,v])=>[k,v.map(x=>L.part(t,x).p1)]));
  assert.deepEqual(g,{A:['J3','J7','J8','J4'],B:['J5','J1','J6','J2']});
});

test('liga ida y vuelta: la vuelta invierte local y visita', ()=>{
  const t=generado('league',4,{legs:2});
  const ida=t.matches.filter(m=>m.leg===1),vuelta=t.matches.filter(m=>m.leg===2);
  assert.equal(ida.length,6);assert.equal(vuelta.length,6);
  for(const m of ida)assert.ok(vuelta.some(v=>v.A.p===m.B.p&&v.B.p===m.A.p));
  assert.ok(Math.max(...ida.map(m=>m.ord))<Math.min(...vuelta.map(m=>m.ord)));
});

test('table: puntos, diferencia de gol y goles a favor', ()=>{
  const t=generado('league',3);
  const m=(a,b)=>t.matches.find(x=>(x.A.p===id(t,a)&&x.B.p===id(t,b))||(x.A.p===id(t,b)&&x.B.p===id(t,a)));
  const set=(a,b,ga,gb)=>{const x=m(a,b);x.A.p===id(t,a)?jugar(t,x,ga,gb):jugar(t,x,gb,ga)};
  set('J1','J2',1,0);set('J2','J3',3,0);set('J3','J1',1,0);
  const r=L.table(t,'L');
  /* los tres con 3 pts; J2 DG +2, J1 DG 0 (GF 1), J3 DG -2 */
  assert.deepEqual(r.map(x=>L.part(t,x.id).p1),['J2','J1','J3']);
  assert.deepEqual(r.map(x=>x.pts),[3,3,3]);
  assert.equal(L.champion(t).p1,'J2');
});

test('winner: partido único, penales y llave a ida y vuelta', ()=>{
  const t=generado('ko',2);
  const f=t.matches[0],a=L.res(t,f.A),b=L.res(t,f.B);
  jugar(t,f,2,1);assert.equal(L.winner(t,f),a);
  jugar(t,f,1,1);assert.equal(L.winner(t,f),null);
  assert.equal(L.needPens(t,f,1,1),true);
  jugar(t,f,1,1,3,4);assert.equal(L.winner(t,f),b);
  assert.equal(L.champion(t).id,b);

  jugar(t,f,null,null);
  assert.equal(L.setLegs(t,'0',2),'');
  const v=L.leg2(t,f);
  assert.ok(v);assert.deepEqual(v.A,f.B);assert.deepEqual(v.B,f.A);
  jugar(t,f,2,0);                         /* ida: A 2-0 B */
  assert.equal(L.needPens(t,v,2,0),true); /* vuelta: B 2-0 A → global 2-2 */
  assert.equal(L.needPens(t,v,0,2),false);
  jugar(t,v,2,0);assert.equal(L.winner(t,f),null);
  jugar(t,v,2,0,5,4);assert.equal(L.winner(t,f),b,'penales de la vuelta: gana el local de la vuelta');
  jugar(t,v,3,0);assert.equal(L.winner(t,f),b,'global 2-3');
  assert.deepEqual(L.agg(t,f),{a:2,b:3,two:true,legs:true,pa:null,pb:null});
  assert.equal(L.setLegs(t,'0',1),'Ya se jugó algún partido de vuelta en esta ronda; borra ese resultado primero.');
});

test('setLegs: no agrega vuelta si la ronda siguiente tiene resultados', ()=>{
  const t=generado('ko',4);
  const semis=t.matches.filter(m=>m.rd===0),fin=t.matches.find(m=>m.lbl==='Final');
  semis.forEach(m=>jugar(t,m,1,0));jugar(t,fin,2,2,4,3);
  assert.equal(L.setLegs(t,'0',2),'La ronda siguiente ya tiene resultados; no se puede agregar la vuelta.');
  assert.equal(L.blocked(t,semis[0]),true,'la final depende de la semi');
  assert.equal(L.blocked(t,fin),false);
});

test('liga + eliminatoria: las llaves se resuelven al terminar la liga', ()=>{
  const t=generado('leagueko',4,{koSize:2});
  const fin=t.matches.find(m=>m.lbl==='Final');
  assert.equal(L.nameOf(t,fin.A),'1° de la liga');
  assert.equal(L.res(t,fin.A),null);
  const liga=t.matches.filter(m=>m.g==='L');
  const before=L.resolvedCount(t);
  liga.forEach(m=>jugar(t,m,m.A.p===id(t,'J1')?3:m.B.p===id(t,'J1')?0:1,m.B.p===id(t,'J1')?3:m.A.p===id(t,'J1')?0:1));
  assert.ok(L.stageDone(t,'L'));
  assert.equal(L.res(t,fin.A),id(t,'J1'));
  assert.equal(L.resolvedCount(t),before+2);
});

test('optimize respeta los partidos ya jugados', ()=>{
  const t=generado('league',6);
  const s=L.sorted(t);jugar(t,s[0],1,0);jugar(t,s[1],0,0);
  const fijos=[s[0].id,s[1].id];
  /* desordenar los pendientes y volver a optimizar */
  s.slice(2).reverse().forEach((m,i)=>m.ord=2+i);
  L.optimize(t);
  assert.deepEqual(L.sorted(t).slice(0,2).map(m=>m.id),fijos);
  assert.equal(seguidos(t),0);
});

test('en juego: nadie en dos partidos a la vez', ()=>{
  const t=generado('league',4);
  const s=L.sorted(t),a=s[0];
  t.live=[a.id];
  const choque=t.matches.find(m=>m!==a&&L.hits(L.mKeys(t,m),L.mKeys(t,a)));
  const libre=t.matches.find(m=>m!==a&&!L.hits(L.mKeys(t,m),L.mKeys(t,a)));
  assert.equal(L.clash(t,choque,L.liveL(t)),true);
  assert.equal(L.clash(t,libre,L.liveL(t)),false);
  assert.deepEqual(L.liveIds({live:'x'}),['x']);
});

test('clean normaliza números de un respaldo', ()=>{
  const t=L.clean({parts:[],matches:[{sa:'2',sb:'',pa:null,ord:'3'}],legs:'2',groups:null});
  assert.deepEqual([t.matches[0].sa,t.matches[0].sb,t.matches[0].ord,t.legs,t.groups],[2,null,3,2,0]);
  assert.equal(L.clean({parts:[]}),null);
});
