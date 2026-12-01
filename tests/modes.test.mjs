import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch, step, publicState} from '../dist/client/sim.js';
import {CAPSULE_SPAWN, CONTROL_ZONES, DELIVERY_BASES} from '../dist/client/world.js';

for (const mode of ['ruptura','controle','extracao']) {
  for (const teamSize of [2,3]) {
    test(mode+' '+teamSize+'v'+teamSize+' conclui o treino com o elenco correto',()=>{
      const match=createMatch([{id:'local',team:0,hero:'iris'}],{mode,teamSize,training:true});
      for(const team of [0,1]){
        const members=match.players.filter(p=>p.team===team);
        assert.equal(members.length,teamSize);
        assert.equal(new Set(members.map(p=>p.hero)).size,teamSize);
        assert.equal(new Set(members.map(p=>[p.x,p.z].join(','))).size,teamSize);
      }
      for(let frame=0;frame<60000 && match.phase!=='finished';frame++)step(match);
      assert.equal(match.phase,'finished');
      assert.deepEqual(publicState(match,0).score,publicState(match,1).score);
      assert.ok(Math.max(...match.score)>0);
    });
  }
}

function active(mode){
  const roster=[0,1].flatMap(team=>['duna','iris'].map(hero=>({team,hero,id:team+'-'+hero})));
  const match=createMatch(roster,{mode});
  for(let i=0;i<900;i++)step(match);
  return match;
}
test('Controle pausa a pontuação quando as duas equipes disputam a zona',()=>{
  const match=active('controle');
  Object.assign(match.players[0],CONTROL_ZONES[0]);
  for(let i=0;i<60;i++)step(match);
  assert.deepEqual(match.score,[1,0]);
  Object.assign(match.players[2],CONTROL_ZONES[0]);
  for(let i=0;i<60;i++)step(match);
  assert.deepEqual(match.score,[1,0]);
  assert.equal(publicState(match,1).control.occupancy,'contested');
});
test('Extração oculta o portador para os rivais e confirma a terceira entrega',()=>{
  const match=active('extracao');
  const carrier=match.players[0];
  Object.assign(carrier,CAPSULE_SPAWN);
  step(match,{[carrier.id]:{interact:true}});
  assert.equal(publicState(match,0).capsule.carrier,carrier.id);
  assert.equal(publicState(match,1).capsule.carrier,null);
  match.score[0]=2;
  Object.assign(carrier,DELIVERY_BASES[0]);
  step(match);
  assert.equal(match.phase,'finished');
  assert.deepEqual(match.score,[3,0]);
});
