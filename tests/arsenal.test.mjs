import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,buyWeapon,step,publicState} from '../dist/client/sim.js';
import {WEAPONS,COMBAT_PROFILES} from '../dist/client/world.js';
import {WEAPON_ART,weaponArt} from '../dist/client/weapon-art.js';
const roster=[{id:'a',team:0,hero:'risco'},{id:'b',team:1,hero:'iris'}];
for(const id of ['smg','assault','marksman','heavy']){
 test(id+' compra, munição, tiro, snapshot e arte',()=>{
  const m=createMatch(roster),p=m.players[0],w=WEAPONS[id];
  assert.ok(COMBAT_PROFILES[id]&&WEAPON_ART[id]);
  assert.ok(weaponArt(id).includes('<polygon'));
  const affordable=w.price<=p.credits;
  assert.equal(buyWeapon(m,p.id,id),affordable);
  p.credits=9000;
  if(p.weaponId!==id)assert.ok(buyWeapon(m,p.id,id));
  assert.equal(p.ammo,w.ammo);
  step(m,{},m.timeLeft);step(m,{a:{fire:true,aim:true}});
  assert.equal(p.ammo,w.ammo-1);
  assert.equal(publicState(m,0).players[0].weaponId,id);
  assert.ok(p.recoilPitch>0);
 });
}
test('mobilidade das novas armas tem custo e ADS reduz deslocamento',()=>{
 function run(id,aim){const m=createMatch(roster),p=m.players[0];p.credits=9000;buyWeapon(m,p.id,id);step(m,{},m.timeLeft);const z=p.z;for(let i=0;i<30;i++)step(m,{a:{moveZ:1,aim}});return Math.abs(p.z-z);}
 assert.ok(run('smg',false)>run('heavy',false));
 assert.ok(run('marksman',false)>run('marksman',true));
});
