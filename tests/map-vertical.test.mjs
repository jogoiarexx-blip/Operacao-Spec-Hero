import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, disconnect, routeTo, step } from '../dist/client/sim.js';
import { CATWALK, STAIR_REACH, SITES, isAirborne, tacticalMapPlayers } from '../dist/client/world.js';

const roster=[{id:'a',team:0,hero:'duna'},{id:'b',team:1,hero:'risco'}];
function live(options, seats=roster){
  const state=createMatch(seats,options);
  step(state,{},state.timeLeft);
  return state;
}

for(const dir of [-1,1]){
  test('atravessa a passarela pelas escadas no sentido '+dir,()=>{
    const state=live(), [p]=state.players;
    Object.assign(p,{x:0,z:CATWALK.z-dir*(STAIR_REACH+1)});
    let highest=0, up=false, down=false;
    for(let i=0;i<240;i++){
      step(state,{a:{yaw:0,moveZ:-dir}});
      highest=Math.max(highest,p.y);
      up ||= p.stair>.9; down ||= p.stair<-.9;
      assert.equal(isAirborne(p),false);
    }
    assert.ok((p.z-CATWALK.z)*dir>STAIR_REACH);
    assert.equal(highest,CATWALK.y);
    assert.equal(p.y,0);
    assert.ok(up&&down);
  });
}

test('permite cruzar sob a passarela e bloqueia saltos no tabuleiro',()=>{
  const state=live(),[p]=state.players;
  Object.assign(p,{x:-3,z:CATWALK.z});
  for(let i=0;i<32;i++)step(state,{a:{yaw:0,moveX:1}});
  assert.ok(Math.abs(p.x)<.2);
  let maxY=0;
  for(let i=0;i<50;i++){
    step(state,{a:{jump:i===0}});
    maxY=Math.max(maxY,p.y);
  }
  assert.ok(maxY>.57&&maxY<.65);
  assert.equal(p.y,0);
  for(let i=0;i<38;i++)step(state,{a:{yaw:0,moveX:1}});
  assert.ok(p.x>3);
});

test('corrimão segura a travessia lateral e o deck intercepta tiros entre pisos',()=>{
  const state=live(),[p,rival]=state.players;
  Object.assign(p,{x:0,y:CATWALK.y,z:CATWALK.z});
  Object.assign(rival,{x:.24,z:CATWALK.z});
  step(state,{a:{yaw:-Math.PI/2,pitch:-1.48,fire:true}});
  const shot=state.effects.find(e=>e.kind==='shot');
  assert.equal(shot.surface,'metal');
  assert.ok(Math.abs(shot.toY-CATWALK.y)<1e-5);
  assert.equal(rival.hp,210);
  for(let i=0;i<60;i++)step(state,{a:{yaw:0,moveX:1}});
  assert.ok(p.x>1&&p.x<CATWALK.w/2);
  assert.equal(p.y,CATWALK.y);
});

test('Núcleo e cápsula caem na passarela e podem ser recolhidos somente ao alcance',()=>{
  for(const mode of ['ruptura','extracao']){
    const state=live({mode},[...roster,{id:'c',team:0,hero:'iris'}]);
    const [carrier,,ally]=state.players, item=state.core||state.capsule;
    Object.assign(carrier,{x:0,y:CATWALK.y,z:CATWALK.z});
    Object.assign(item,{carrier:carrier.id});
    disconnect(state,carrier.id);
    assert.equal(item.y,CATWALK.y);
    Object.assign(ally,{x:0,y:0,z:CATWALK.z});
    step(state,{c:{interact:true}});
    assert.equal(item.carrier,null);
    ally.y=CATWALK.y;
    step(state,{c:{interact:true}});
    assert.equal(item.carrier,ally.id);
    assert.equal(item.y,undefined);
  }
});

test('rotas de bot ligam os dois níveis sem conectar o piso diretamente ao tabuleiro',()=>{
  const start={x:-4,y:0,z:CATWALK.z};
  const elevated={x:0,y:CATWALK.y,z:CATWALK.z};
  for(const [origin,dest] of [[start,elevated],[elevated,start]]){
    const path=routeTo(origin,dest);
    assert.ok(path.length>6);
    assert.ok(path.some(p=>p.y>0&&p.y<CATWALK.y));
    assert.ok(path.some(p=>p.y===CATWALK.y));
    assert.ok(path.some(p=>Math.abs(p.z-CATWALK.z)>STAIR_REACH));
  }
});

test('bot sobe, recolhe o Núcleo e volta ao piso para seguir ao objetivo',()=>{
  const state=live({format:'versus'},[{...roster[0],hero:'iris'},roster[1]]);
  const bot=state.players.find(p=>p.bot&&p.team===0);
  for(const p of state.players)if(p!==bot&&p.id!=='a'){p.connected=false;p.alive=false;}
  Object.assign(bot,{x:-3.7,z:CATWALK.z});
  Object.assign(state.core,{x:0,y:CATWALK.y,z:CATWALK.z});
  let climbed=false, collected=false;
  for(let i=0;i<1500;i++){
    step(state);
    climbed ||= bot.y>=2.2;
    collected ||= state.core.carrier===bot.id;
    if(collected&&bot.z<12&&!bot.y)break;
  }
  assert.ok(climbed&&collected,JSON.stringify({x:bot.x,y:bot.y,z:bot.z,route:bot.route}));
  assert.ok(bot.z<12&&bot.y===0);
  assert.ok(SITES.every(site=>Math.abs(site.z-CATWALK.z)>30));
});

test('minimapa recebe a altura do aliado e preserva o sigilo da equipe rival',()=>{
  const state=live({},[...roster,{id:'c',team:0,hero:'iris'}]),[viewer,rival,ally]=state.players;
  for(const p of [ally,rival])Object.assign(p,{x:0,y:CATWALK.y,z:CATWALK.z});
  const markers=tacticalMapPlayers(state,viewer);
  assert.equal(markers.find(p=>p.id==='c').y,CATWALK.y);
  assert.equal(markers.some(p=>p.id==='b'),false);
});

test('a Duna implanta cobertura no piso em que está e não dentro do tabuleiro',()=>{
  for(const y of [0,CATWALK.y]){
    const state=live(),[p]=state.players;
    Object.assign(p,{x:0,y,z:CATWALK.z});
    step(state,{a:{yaw:0,skill1:true}});
    const shield=state.effects.find(e=>e.kind==='shield');
    assert.ok(shield);
    assert.equal(shield.y,y);
  }
});

test('o salto na passarela aterrissa no piso elevado',()=>{
  const state=live(),[p]=state.players;
  Object.assign(p,{x:0,y:CATWALK.y,z:CATWALK.z});
  step(state,{a:{jump:true}});
  assert.ok(p.y>CATWALK.y&&isAirborne(p));
  for(let i=0;i<60;i++)step(state);
  assert.equal(p.y,CATWALK.y);
  assert.ok(p.landTick>0);
});
