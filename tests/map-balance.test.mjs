import test from 'node:test';
import assert from 'node:assert/strict';
import { auditMap, validateMap } from '../tools/validate-map.mjs';
import { routeTo } from '../dist/client/sim.js';

test('Maré Alta satisfaz tempos, acessos e linhas de visão do CP02',()=>{
  const audit=auditMap();
  assert.deepEqual(validateMap(audit),[]);
  assert.ok(audit.routes['rotacao-frente-AB'].seconds<audit.routes['rotacao-norte-AB'].seconds);
  assert.equal(audit.routes['manutencao-O-norte'].ticks,audit.routes['manutencao-L-norte'].ticks);
  assert.equal(audit.routes['manutencao-O-sul'].ticks,audit.routes['manutencao-L-sul'].ticks);
});

test('bots encontram o corredor entre a torre e a manutenção nos dois sentidos',()=>{
  const south={x:-6,z:-30}, north={x:-6,z:-38};
  for(const [origin,destination] of [[south,north],[north,south]]){
    const path=routeTo(origin,destination);
    assert.ok(path.length>=4);
    assert.deepEqual(path.at(0),origin);
    assert.deepEqual(path.at(-1),destination);
    assert.ok(path.every(p=>p.x===-6&&!p.y));
  }
});
