import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,step} from '../dist/client/sim.js';
import {BLOCKS,INTERIORS,INTERIOR_OVERHEAD,interiorAt,REACTOR_DIVIDER} from '../dist/client/world.js';
const roster=[{id:'a',team:0,hero:'risco'},{id:'b',team:1,hero:'iris'}];
function live(){const s=createMatch(roster);step(s,{},s.timeLeft);return s;}
function run(s,n,input){for(let i=0;i<n;i++)step(s,{a:input});}
for(const hall of INTERIORS.filter(b=>!b.theme)){
 test(hall.code+' é atravessável nos dois sentidos, com paredes e estoque lateral',()=>{
  const s=live(),p=s.players[0];
  for(const side of [-1,1]){
   Object.assign(p,{x:hall.x,z:hall.z+side*3.8,yaw:side>0?0:Math.PI});
   run(s,45,{moveZ:1});assert.equal(interiorAt(p)?.id,hall.id);
   run(s,45,{moveZ:1});assert.ok((p.z-hall.z)*side<-3.4);
  }
  Object.assign(p,{x:hall.x,z:hall.z,yaw:Math.PI/2});
  run(s,90,{moveZ:1});assert.ok(p.x>hall.x-hall.w/2);
  assert.ok(BLOCKS.filter(b=>b.hall===hall.id).length===7);
 });
 test(hall.code+' paredes bloqueiam disparos e entrada central não bloqueia',()=>{
  const s=live(),[p,q]=s.players;
  Object.assign(p,{x:hall.x,z:hall.z+3.8,yaw:0});Object.assign(q,{x:hall.x,z:hall.z});
  step(s,{a:{fire:true}});assert.ok(q.hp<230);
  const t=live(),[a,b]=t.players;
  Object.assign(a,{x:hall.x-2.9,z:hall.z+3.8,yaw:0});Object.assign(b,{x:a.x,z:hall.z});
  step(t,{a:{fire:true}});assert.equal(b.hp,230);
  const shot=t.effects.find(e=>e.kind==='shot');assert.ok(Math.abs(shot.toZ-(hall.z+3))<.01);
 });
}
test('telhado não é sólido no piso e bloqueia disparo ascendente',()=>{
 const hall=INTERIORS[0],s=live(),p=s.players[0];Object.assign(p,{x:hall.x,z:hall.z,pitch:1.4,yaw:0});
 step(s,{a:{fire:true}});const shot=s.effects.find(e=>e.kind==='shot');
 assert.ok(Math.abs(shot.toY-(hall.h-.24))<.01);
 assert.ok(INTERIOR_OVERHEAD.every(b=>!BLOCKS.includes(b)&&b.y>=3.15));
 assert.ok(BLOCKS.includes(REACTOR_DIVIDER));
});
