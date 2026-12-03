import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,step,routeTo} from '../dist/client/sim.js';
import {BLOCKS,INTERIORS,interiorAt} from '../dist/client/world.js';
const roster=[{id:'a',team:0,hero:'risco'},{id:'b',team:1,hero:'iris'}];
function live(){const s=createMatch(roster);step(s,{},s.timeLeft);return s;}
test('quatro interiores sem alterar a manutenção ou os edifícios centrais',()=>{
 assert.equal(INTERIORS.length,4);
 assert.ok(['manutencao-reatores','armazem-cais','oficina','controle-a','controle-b'].every(id=>BLOCKS.some(b=>b.id===id)));
});
for(const hall of INTERIORS.filter(b=>b.theme)){
 test(hall.code+' travessia nos dois sentidos e caminho na malha dos bots',()=>{
  const s=live(),p=s.players[0];
  for(const side of [-1,1]){
   const start={x:hall.x,z:hall.z+side*(hall.d/2+.8)},end={x:hall.x,z:hall.z-side*(hall.d/2+.8)};
   Object.assign(p,start,{yaw:side>0?0:Math.PI});
   const frames=Math.ceil((hall.d+1.6)*60/5.5);
   for(let i=0;i<frames;i++)step(s,{a:{moveZ:1}});
   assert.ok(Math.hypot(p.x-end.x,p.z-end.z)<.15);
   const route=routeTo(start,end);
   assert.ok(route.some(n=>interiorAt(n)?.id===hall.id));
  }
 });
 test(hall.code+' paredes e equipamento continuam sólidos',()=>{
  const s=live(),[p,q]=s.players;
  Object.assign(p,{x:hall.x-2.15,z:hall.z+hall.d/2+.8,yaw:0});
  Object.assign(q,{x:p.x,z:hall.z+hall.d/2-.8});
  step(s,{a:{fire:true}});assert.equal(q.hp,230);
  assert.ok(s.effects.some(e=>e.kind==='shot'&&e.surface==='concrete'));
  assert.equal(BLOCKS.filter(b=>b.hall===hall.id).length,8);
 });
}
