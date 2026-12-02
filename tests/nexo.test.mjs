import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { createMatch, publicState, step } from '../dist/client/sim.js';
import { HEROES } from '../dist/client/world.js';
import { IRIS_MOTIONS, clipKind } from '../dist/client/iris-model.js';
import { localDatabase } from '../backend/local.mjs';
import { api } from '../backend/worker.js';

test('Nexo entra em uma sala com seu próprio identificador e atributos',async()=>{
  const db=localDatabase();
  try{
    const response=await api(new Request('https://spec.test/api/rooms',{
      method:'POST',body:JSON.stringify({name:'Jogador',hero:'nexo',mode:'ruptura',teamSize:3})
    }),{DB:db});
    assert.ok(response.ok);
    const {room}=await response.json();
    assert.equal(room.players[0].hero,'nexo');
    assert.equal(createMatch(room.players,room).players[0].hp,HEROES.nexo.hp);
  }finally{db.close();}
});

test('Varredura marca apenas rivais visíveis para sua própria equipe',()=>{
  const match=createMatch([{id:'n',team:0,hero:'nexo'},{id:'v',team:1,hero:'risco'},{id:'o',team:1,hero:'duna'}]);
  step(match,{},match.timeLeft);
  const [n,v,o]=match.players;
  Object.assign(n,{x:-6.2,z:11.5});
  Object.assign(v,{x:-1.5,z:14});
  Object.assign(o,{x:-6.2,z:-1.5});
  step(match,{n:{skill1:true}});
  const ally=publicState(match,0).effects.filter(e=>e.kind==='ping');
  assert.equal(ally.length,1);
  assert.equal(ally[0].x,v.x);
  assert.equal(ally[0].z,v.z);
  assert.ok(publicState(match,1).effects.every(e=>e.kind!=='ping'));
});

test('Passo curto respeita sólidos e Circuito de avanço consome a carga',()=>{
  const match=createMatch([{id:'n',team:0,hero:'nexo'}]);
  step(match,{},match.timeLeft);
  const [n]=match.players;
  Object.assign(n,{x:-6.2,z:12.1,charge:100});
  step(match,{n:{yaw:0,skill2:true,ultimate:true}});
  assert.ok(n.z>=11.36);
  assert.ok(n.z<12.1);
  const circuit=match.effects.find(e=>e.kind==='ring');
  assert.equal(circuit.radius,7.5);
  assert.equal(n.charge,0);
  assert.equal(n.ultimateUsed,true);
});

test('modelo Nexo inclui 20 animações associadas ao próprio esqueleto e recursos locais',async()=>{
  const dir=new URL('../dist/client/assets/nexo/',import.meta.url);
  const model=JSON.parse(await readFile(new URL('nexo.gltf',dir),'utf8'));
  assert.equal(model.skins.length,1);
  assert.deepEqual(model.animations.map(clip=>clipKind(clip.name)).sort(),Object.keys(IRIS_MOTIONS).sort());
  assert.ok(model.nodes.some(n=>n.name==='IrisWeaponMount'));
  for(const buffer of model.buffers){
    const contents=await readFile(new URL(buffer.uri,dir));
    assert.equal(contents.byteLength,buffer.byteLength);
  }
  for(const {uri} of model.images)assert.ok((await readFile(new URL(uri,dir))).length>1000);
});
