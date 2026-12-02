import test from 'node:test';
import assert from 'node:assert/strict';
import { BOT_DIFFICULTIES, botDifficultyOf, createMatch, step, publicState } from '../dist/client/sim.js';

const roster=[{id:'local',team:0,hero:'iris'}];
test('dificuldades válidas, padrão e proteção do Versus',()=>{
  for(const level of Object.keys(BOT_DIFFICULTIES)){
    const m=createMatch(roster,{training:true,botDifficulty:level});
    assert.equal(m.botDifficulty,level);
    assert.equal(publicState(m,0).botDifficulty,level);
  }
  assert.equal(botDifficultyOf('invalid'),'normal');
  assert.equal(createMatch(roster,{training:true}).botDifficulty,'normal');
  assert.equal(createMatch([...roster,{id:'guest',team:1,hero:'nexo'}],{format:'versus',botDifficulty:'expert'}).botDifficulty,'normal');
  assert.ok(BOT_DIFFICULTIES.easy.reaction>BOT_DIFFICULTIES.expert.reaction);
  assert.ok(BOT_DIFFICULTIES.easy.error>BOT_DIFFICULTIES.expert.error);
  assert.ok(BOT_DIFFICULTIES.easy.burst<BOT_DIFFICULTIES.expert.burst);
});
for(const level of Object.keys(BOT_DIFFICULTIES)){
  test('Treino '+level+' avança sem valores inválidos',()=>{
    const m=createMatch(roster,{training:true,teamSize:3,botDifficulty:level});
    for(let i=0;i<6000;i++)step(m);
    assert.ok(m.players.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.z)&&Number.isFinite(p.hp)));
    assert.ok(m.players.some(p=>p.bot&&p.shots>0));
  });
}
