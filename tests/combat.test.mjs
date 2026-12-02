import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,step,publicState} from '../dist/client/sim.js';
import {COMBAT_PROFILES,combatSpread,WEAPONS} from '../dist/client/world.js';
const roster=[{id:'a',team:0,hero:'risco'},{id:'b',team:1,hero:'iris'}];
function live(){const m=createMatch(roster);step(m,{},m.timeLeft);return m;}
test('cada arma possui perfil; ADS reduz dispersão e salto aumenta',()=>{
  for(const id of Object.keys(WEAPONS)){
    assert.ok(COMBAT_PROFILES[id]);
    const p={weaponId:id,combatMove:1,y:0,recoilPitch:0,aim:false};
    const hip=combatSpread(p);assert.ok(hip>0);p.aim=true;assert.ok(combatSpread(p)<hip);
    p.aim=false;p.y=.2;assert.ok(combatSpread(p)>hip);
  }
});
test('recuo acumula, aparece no snapshot e recupera ao parar de disparar',()=>{
  const m=live(),p=m.players[0];p.weaponId='carbine';p.ammo=27;
  step(m,{a:{fire:true}});const first=p.recoilPitch;assert.ok(first>0);
  for(let j=0;j<12;j++)step(m);
  assert.ok(p.recoilPitch>first);assert.equal(publicState(m,0).players[0].recoilPitch,p.recoilPitch);
  for(let j=0;j<120;j++)step(m);
  assert.equal(p.recoilPitch,0);
});
test('dispersão e recuo são determinísticos na simulação',()=>{
  const a=live(),b=live();
  for(let i=0;i<180;i++){const input={a:{fire:true,moveX:i%2,aim:i%3===0}};step(a,input);step(b,input);}
  assert.deepEqual(publicState(a,0),publicState(b,0));
});
