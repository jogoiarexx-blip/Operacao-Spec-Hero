import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,step,publicState} from '../dist/client/sim.js';
import {BLOCKS,REACTOR_DIVIDER} from '../dist/client/world.js';
const roster=[{id:'a',team:0,hero:'risco'},{id:'b',team:1,hero:'iris'}];
function live(){const s=createMatch(roster);step(s,{},s.timeLeft);return s;}
test('transposição de barreira baixa tem trajetória, custo e aterrissagem',()=>{
 const s=live(),p=s.players[0],b=BLOCKS.find(x=>x.id==='barreira-patio-o');
 Object.assign(p,{x:b.x,z:b.z+b.d/2+.65,yaw:0});
 step(s,{a:{moveZ:1,jump:true}});
 assert.equal(p.moveMode,'vault');assert.ok(p.vaultLeft>0);assert.equal(p.stamina,82);
 const z=p.z;for(let i=0;i<18;i++)step(s,{a:{fire:true,interact:true}});
 assert.ok(p.z<z);assert.ok(p.y>=b.h);assert.equal(p.shots,0);
 assert.equal(publicState(s,0).players[0].vault,undefined);
 for(let i=0;i<30;i++)step(s);
 assert.equal(p.vaultLeft,0);assert.equal(p.y,0);assert.ok(p.z<b.z-b.d/2-.35);
});
test('divisor entre reatores não é transponível',()=>{
 const s=live(),p=s.players[0];Object.assign(p,{x:-REACTOR_DIVIDER.w/2-.65,z:-22,yaw:-Math.PI/2});
 step(s,{a:{jump:true,moveZ:1}});
 assert.equal(p.vaultLeft,0);
 for(let i=0;i<60;i++)step(s,{a:{moveZ:1}});
 assert.ok(p.x<=-REACTOR_DIVIDER.w/2-.35);
});
test('transposição exige energia e ponto de chegada livre',()=>{
 const s=live(),p=s.players[0],b=BLOCKS.find(x=>x.id==='barreira-patio-o');
 Object.assign(p,{x:b.x,z:b.z+b.d/2+.65,yaw:0,stamina:10});
 step(s,{a:{jump:true,moveZ:1}});assert.equal(p.vaultLeft,0);
});
