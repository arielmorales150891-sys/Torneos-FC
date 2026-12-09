/* Pruebas de la lógica del sorteo (web/js/sorteo.js). */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sortear,kindOf,prefTeams} from '../web/js/sorteo.js';

function seed(s){Math.random=()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const N=n=>[...Array(n)].map((_,i)=>'N'+(i+1));
const T=n=>[...Array(n)].map((_,i)=>'E'+(i+1));
const todos=r=>r.units.flatMap(u=>u.p);

test('solo parejas: todos aparecen una vez y sobra uno si es impar', ()=>{
  seed(1);
  const {res}=sortear(N(7),T(3),'parejas',false);
  assert.equal(res.units.length,3);
  assert.ok(res.units.every(u=>u.p.length===2&&u.team===''));
  assert.deepEqual([...todos(res),res.left].sort(),N(7).sort());
  assert.equal(res.pairs,true);
});

test('solo equipos: individual, un equipo distinto por persona', ()=>{
  seed(2);
  const {res}=sortear(N(5),T(8),'equipos',false);
  assert.equal(res.pairs,false);
  assert.deepEqual(todos(res).sort(),N(5).sort());
  const eq=res.units.map(u=>u.team);
  assert.equal(new Set(eq).size,5);
  assert.ok(eq.every(e=>T(8).includes(e)));
  assert.equal(res.left,null);
});

test('parejas y equipos', ()=>{
  seed(3);
  const {res}=sortear(N(8),T(4),'todo',false);
  assert.equal(res.units.length,4);
  assert.deepEqual(res.units.map(u=>u.team).sort(),T(4).sort());
  assert.deepEqual(todos(res).sort(),N(8).sort());
});

test('faltan equipos: error o repetidos permitidos', ()=>{
  seed(4);
  assert.equal(sortear(N(5),T(3),'equipos',false).error,'Faltan equipos: hay 3 para 5 participantes. Agrega más o permite repetidos.');
  const {res}=sortear(N(5),T(3),'equipos',true);
  assert.equal(res.units.length,5);
  assert.ok(res.units.every(u=>T(3).includes(u.team)));
});

test('errores de entrada', ()=>{
  assert.equal(sortear(['A'],T(2),'parejas',false).error,'Escribe al menos 2 nombres para formar una pareja.');
  assert.equal(sortear([],T(2),'equipos',false).error,'Escribe al menos un nombre.');
  assert.equal(sortear(N(4),[],'todo',false).error,'Escribe al menos un equipo, o elige «Solo parejas».');
  assert.equal(sortear(N(4),[],'equipos',false).error,'Escribe al menos un equipo para sortear.');
  assert.ok(sortear(N(4),[],'parejas',false).res);
});

test('el reparto no depende del orden de las preferencias: es uniforme', ()=>{
  /* 3000 sorteos de 3 personas y 3 equipos: cada persona recibe cada equipo ~1/3 de las veces */
  seed(5);
  const c={};
  for(let i=0;i<3000;i++){const {res}=sortear(['A','B','C'],['X','Y','Z'],'equipos',false);res.units.forEach(u=>{const k=u.p[0]+u.team;c[k]=(c[k]||0)+1})}
  for(const p of 'ABC')for(const e of 'XYZ')assert.ok(Math.abs(c[p+e]-1000)<120,`${p}-${e}: ${c[p+e]}`);
});

test('kindOf: compatibilidad con sorteos anteriores', ()=>{
  assert.equal(kindOf({kind:'parejas'}),'parejas');
  assert.equal(kindOf({mode:'pairs',teams:'A\nB'}),'todo');
  assert.equal(kindOf({mode:'pairs',teams:''}),'parejas');
  assert.equal(kindOf({mode:'ind'}),'equipos');
  assert.equal(kindOf(null),'equipos');
});

test('prefTeams: sin repetir, del más pedido al menos pedido', ()=>{
  assert.deepEqual(prefTeams([{teams:['Inter','PSG']},{teams:['PSG',' ']},{teams:[]},{teams:['PSG','Inter','Milan']}]),['PSG','Inter','Milan']);
  assert.deepEqual(prefTeams(null),[]);
});
