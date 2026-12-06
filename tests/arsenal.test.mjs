import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,createRange,buyWeapon,step,publicState} from '../dist/client/sim.js';
import {WEAPONS,COMBAT_PROFILES} from '../dist/client/world.js';
import {WEAPON_ART,WEAPON_MOTION,weaponArt,weaponPose} from '../dist/client/weapon-art.js';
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

test('cada arma termina a recarga e o saque com suas peças na posição inicial',()=>{
 for(const [id,weapon] of Object.entries(WEAPONS)){
   const profile=WEAPON_MOTION[id];
   assert.ok(profile.optic&&profile.mag!==profile.bolt);
   assert.ok(WEAPON_ART[id].parts[profile.mag]&&WEAPON_ART[id].parts[profile.bolt]);
   const tick=100;
   const player={equipTick:tick-60,shotTick:tick-60,reloadLeft:weapon.reload*(1-(profile.out+profile.in)*.5)};
   const reload=weaponPose(id,player,tick,weapon.reload,0,false);
   assert.equal(reload.magazine,profile.drop);
   assert.ok(reload.drop>0&&reload.roll!==0);
   player.reloadLeft=0;
   const idle=weaponPose(id,player,tick,weapon.reload,0,false);
   assert.ok(Object.values(idle).every(value=>!value));
   const inspection=weaponPose(id,player,tick,weapon.reload,.4,true);
   assert.equal(inspection.inspect,.5);
 }
});

test('campo de tiro move os alvos, libera o arsenal e mede precisão por arma',()=>{
 const s=createRange(roster[0]),[p]=s.players;
 assert.equal(s.players.length,1);
 for(const id of Object.keys(WEAPONS))assert.equal(buyWeapon(s,p.id,id),true);
 assert.equal(p.credits,0);
 assert.ok(buyWeapon(s,p.id,'service'));
 const target=s.range.targets[0],x=target.x;
 step(s);
 assert.notEqual(target.x,x);
 const yaw=-Math.atan2(target.x-p.x,p.z-target.z);
 step(s,{a:{fire:true,yaw,pitch:-.045}});
 assert.equal(p.hits,1);
 assert.equal(target.hitTick,s.tick);
 step(s,{},.4);
 step(s,{a:{fire:true,yaw:Math.PI}});
 assert.deepEqual(publicState(s,0).range.byWeapon.service,{shots:2,hits:1});
 assert.equal(s.phase,'live');
});
