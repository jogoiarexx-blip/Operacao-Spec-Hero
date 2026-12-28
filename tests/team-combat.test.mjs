import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,step,publicState} from '../dist/client/sim.js';

function setup(hero='nexo'){
  const m=createMatch([{id:'a',team:0,hero},{id:'b',team:0,hero:'risco'},{id:'c',team:1,hero:'iris'}]);
  step(m,{},m.timeLeft);
  const [a,b,c]=m.players;
  Object.assign(a,{x:1,z:14});
  Object.assign(b,{x:-1,z:16,yaw:0});
  Object.assign(c,{x:-1,z:11,hp:1});
  return {m,a,b,c};
}
test('parada gradual e recuperação mais rápida com mira',()=>{
  const {m,b}=setup();
  step(m,{b:{moveX:1}});
  const start=b.combatMove;
  step(m);
  assert.ok(b.combatMove>0&&b.combatMove<start);
  const before=b.combatMove;
  step(m,{b:{aim:true}});
  assert.ok(before-b.combatMove>start-before);
  for(let i=0;i<10;i++)step(m);
  assert.equal(b.combatMove,0);
});
for(const [hero,kind] of [['nexo','scan'],['iris','heal'],['risco','hologram'],['duna','shield']]){
  test('assistência de '+hero+' sem duplicar dano',()=>{
    const {m,a,b,c}=setup(hero);
    b.hp=50;
    if(hero==='duna'||hero==='risco'){
      Object.assign(a,{x:-1,z:16,yaw:0});
      b.x=2;
      step(m,{a:hero==='risco'?{skill2:true}:{skill1:true},c:{fire:true,yaw:Math.PI,pitch:-.05}});
      b.yaw=Math.atan2(3,5);
    }else step(m,{a:{skill1:true}});
    assert.ok(!('support' in publicState(m,1).players[0]));
    c.contributors.a=m.tick;
    a.charge=99;
    step(m,{b:{fire:true}});
    assert.equal(c.alive,false);
    assert.deepEqual(m.feed.at(-1).assists,[{id:'a',kind}]);
    assert.equal(a.assists,1);
    assert.equal(a.charge,100);
    assert.equal(b.assists,0);
  });
}
test('varredura vencida não dá assistência',()=>{
  const {m,a}=setup();
  step(m,{a:{skill1:true}});
  step(m,{},3);
  step(m,{b:{fire:true}});
  assert.equal(m.feed.length,1);
  assert.equal(a.assists,0);
});
