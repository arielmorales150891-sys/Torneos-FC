/* Pruebas del sorteo de grupos y llaves del torneo (web/js/sorteo-torneo.js) y de su uso en generate(). */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drawTournament,firstRound,seedFits} from '../web/js/sorteo-torneo.js';
import {blank,newPart,generate,res} from '../web/js/logica.js';

function seed(s){Math.random=()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const ids=n=>[...Array(n)].map((_,i)=>'p'+(i+1));
/* nivel 10 para p1, 9 para p2… (mínimo 1) */
const levels=n=>Object.fromEntries(ids(n).map((id,i)=>[id,Math.max(1,10-i)]));

test('grupos: todos quedan en un solo grupo y los tamaños difieren en 1 como máximo', ()=>{
  for(let s=1;s<=30;s++){seed(s);
    const r=drawTournament('groups',ids(11),{groups:3});
    const all=Object.values(r.groups).flat().sort();
    assert.deepEqual(all,ids(11).sort());
    const sz=Object.values(r.groups).map(g=>g.length);
    assert.ok(Math.max(...sz)-Math.min(...sz)<=1);
    assert.equal(r.steps.length,11);
  }
});

test('grupos con ranking: cada bombo reparte un integrante por grupo y los mejores quedan separados', ()=>{
  for(let s=1;s<=30;s++){seed(s);
    const r=drawTournament('groups',ids(12),{groups:4,lvl:true,levels:levels(12)});
    assert.deepEqual(r.pots[0].slice().sort(),['p1','p2','p3','p4']);
    for(const pot of r.pots){const gs=pot.map(id=>Object.keys(r.groups).find(g=>r.groups[g].includes(id)));assert.equal(new Set(gs).size,pot.length)}
  }
});

test('llaves con ranking: los dos mejores solo pueden cruzarse en la final y ningún cabeza de serie se cruza con otro en primera ronda', ()=>{
  for(let s=1;s<=30;s++){seed(s);
    const r=drawTournament('ko',ids(8),{lvl:true,levels:levels(8)});
    assert.deepEqual(r.order.slice(0,4),['p1','p2','p3','p4']);
    const top=new Set(r.order.slice(0,4));
    assert.ok(r.pairs.every(([a,b])=>!(top.has(a)&&top.has(b))));
    const half=r.pairs.slice(0,2).flat();
    assert.ok(half.includes('p1')!==half.includes('p2'));
  }
});

test('llaves con pases libres: con ranking, los mejores son los que pasan directo', ()=>{
  seed(4);
  const r=drawTournament('ko',ids(6),{lvl:true,levels:levels(6)});
  const byes=r.pairs.filter(([,b])=>b===null).map(([a])=>a).sort();
  assert.deepEqual(byes,['p1','p2']);
  assert.equal(r.pairs.flat().filter(Boolean).length,6);
});

test('llaves sin ranking: todos aparecen una vez en la primera ronda', ()=>{
  seed(9);
  const r=drawTournament('ko',ids(5),{});
  assert.deepEqual(r.pairs.flat().filter(Boolean).sort(),ids(5).sort());
  assert.deepEqual(firstRound(r.order),r.pairs);
});

function torneo(format,n,extra){
  const t=blank('T');t.format=format;Object.assign(t,extra||{});
  t.parts=ids(n).map(id=>({...newPart(),id,p1:id.toUpperCase()}));return t;
}

test('generate usa el sorteo de grupos guardado', ()=>{
  seed(3);
  const t=torneo('groups',8,{groups:2,adv:2});
  t.seed=drawTournament('groups',ids(8),{groups:2});
  assert.ok(seedFits(t,ids(8)));
  assert.equal(generate(t),'');
  assert.deepEqual(t.groupsMap,t.seed.groups);
});

test('generate usa el sorteo de llaves guardado', ()=>{
  seed(5);
  const t=torneo('ko',8);
  t.seed=drawTournament('ko',ids(8),{lvl:true,levels:levels(8)});
  assert.equal(generate(t),'');
  const r0=t.matches.filter(m=>m.st==='elim'&&m.rd===0).map(m=>[res(t,m.A),res(t,m.B)]);
  assert.deepEqual(r0,t.seed.pairs);
});

test('generate ignora un sorteo que ya no coincide con la lista o los grupos', ()=>{
  seed(6);
  const t=torneo('groups',8,{groups:2,adv:2});
  t.seed=drawTournament('groups',ids(8),{groups:4});
  assert.equal(seedFits(t,ids(8)),false);
  const u=torneo('ko',8);u.seed=drawTournament('ko',ids(7),{});
  assert.equal(seedFits(u,ids(8)),false);
  assert.equal(generate(t),'');
  assert.equal(Object.keys(t.groupsMap).length,2);
});
