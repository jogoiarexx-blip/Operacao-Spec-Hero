import test from 'node:test';
import assert from 'node:assert/strict';
import {CORE_MODEL,CAPSULE_MODEL,objectiveVisual} from '../dist/client/rupture-fx.js';
test('modelos distintos, dimensões finitas e orçamento fixo',()=>{
 assert.ok(CORE_MODEL.length>CAPSULE_MODEL.length&&CORE_MODEL.length<=40);
 for(const recipe of [CORE_MODEL,CAPSULE_MODEL])for(const p of recipe){
  assert.ok([p.x,p.y,p.z,p.w,p.h,p.d].every(Number.isFinite));
  assert.ok(p.w>0&&p.h>0&&p.d>0);
 }
 assert.ok(CORE_MODEL.some(p=>p.shape==='crystal'));
});
test('estado do núcleo distingue espera, instalação ativa e alerta final',()=>{
 const idle=objectiveVisual({mode:'ruptura',phase:'live'});
 const active=objectiveVisual({mode:'ruptura',phase:'armed',timeLeft:20});
 const critical=objectiveVisual({mode:'ruptura',phase:'armed',timeLeft:4});
 assert.equal(idle.armed,false);assert.equal(active.armed,true);assert.equal(critical.critical,true);
 assert.equal(new Set([idle.ink,active.ink,critical.ink]).size,3);
});
test('extração permanece distinta e movimento reduzido desativa pulsação',()=>{
 const capsule=objectiveVisual({mode:'extracao',phase:'live'});
 const reduced=objectiveVisual({mode:'ruptura',phase:'armed',timeLeft:4},true);
 assert.equal(capsule.extraction,true);assert.equal(capsule.armed,false);
 assert.equal(reduced.glow,0);assert.equal(reduced.critical,true);
});
