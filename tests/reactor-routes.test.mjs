import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, step } from '../dist/client/sim.js';
import { CORE_BLAST, REACTOR_DIVIDER, SITES } from '../dist/client/world.js';

const roster = [
  {id:'attack', team:0, hero:'risco'},
  {id:'defend', team:1, hero:'duna'}
];
function live(options) {
  const match=createMatch(roster,options);
  step(match,{},match.timeLeft);
  return match;
}

test('a manutenção bloqueia corrida, salto, Passo Vetorial e tiros diretos de A para B',()=>{
  const match=live(), [attack,defend]=match.players, [a,b]=SITES;
  Object.assign(attack,{x:a.x,z:a.z});
  Object.assign(defend,{x:b.x,z:b.z});
  match.gate.open=true;
  const fire={seq:1,yaw:-Math.PI/2,fire:true};
  step(match,{attack:fire});
  assert.equal(defend.hp,320);
  const shot=match.effects.find(e=>e.kind==='shot');
  assert.ok(Math.abs(shot.toX+REACTOR_DIVIDER.w/2)<.001);
  for(let i=0;i<180;i++)step(match,{attack:{seq:i+2,yaw:0,moveX:1}});
  const stopped=attack.x;
  assert.ok(stopped< -REACTOR_DIVIDER.w/2);
  assert.ok(stopped> -REACTOR_DIVIDER.w/2-1);
  step(match,{attack:{seq:182,yaw:0,moveX:1,jump:true,skill1:true}});
  assert.equal(attack.x,stopped);
  assert.ok(attack.y>0);
  assert.ok(match.effects.some(e=>e.kind==='dash'));
});

const routes=[
  ['norte',[{x:-15,z:-38.7},{x:12,z:-38.7},{x:12,z:-22}]],
  ['passarela',[{x:-10.8,z:-22},{x:-10.8,z:-15.96},{x:10.8,z:-15.96},{x:10.8,z:-22}]]
];
function travel(match,p,path) {
  for (const target of path) {
    const dx=target.x-p.x,dz=target.z-p.z,n=Math.ceil(Math.hypot(dx,dz)*60/5.5);
    for(let i=0;i<n;i++)step(match,{[p.id]:{yaw:0,moveX:dx*60/(n*5.5),moveZ:-dz*60/(n*5.5)}});
    assert.ok(Math.hypot(p.x-target.x,p.z-target.z)<.035,
      'Ponto da rota bloqueado: '+JSON.stringify({target,x:p.x,z:p.z}));
  }
}
for (const [name,waypoints] of routes){
  test('rotação pelo corredor '+name+' funciona nos dois sentidos com a comporta fechada',()=>{
    const [a,b]=SITES,path=[a,...waypoints,b];
    for(const points of [path,[...path].reverse()]){
      const match=live(), p=match.players[0];
      Object.assign(p,{x:points[0].x,z:points[0].z});
      travel(match,p,points.slice(1));
      assert.equal(match.gate.open,false);
    }
  });
}

test('bots contornam a manutenção e desarmam partindo do reator oposto',()=>{
  for(const site of SITES){
    const match=live({format:'versus'}), bot=match.players.find(p=>p.team===1&&p.bot);
    const opposite=SITES.find(p=>p!==site);
    for(const p of match.players){
      if(p!==bot && p.id!=='attack'){p.alive=false;p.connected=false;}
    }
    Object.assign(bot,{x:opposite.x,z:opposite.z});
    match.phase='armed';
    match.core={...site,carrier:null,site:site.id};
    match.timeLeft=CORE_BLAST.fuse;
    for(let i=0;i<1200&&match.phase==='armed';i++)step(match);
    assert.equal(match.reason,'Núcleo neutralizado',site.id);
    assert.equal(bot.defuses,1);
    assert.equal(match.detonation,null);
  }
});
