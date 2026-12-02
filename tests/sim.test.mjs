import test from 'node:test';
import assert from 'node:assert/strict';
import { buyWeapon, createMatch, disconnect, publicState, rejoin, selectHero, step } from '../dist/client/sim.js';
import { BLOCKS, BOUNDS, CORE_SPAWN, HEROES, SITES, SPAWNS, WEAPONS } from '../dist/client/world.js';

const roster = [
  { id:'a', name:'Azul', team:0, hero:'risco' },
  { id:'b', name:'Branco', team:0, hero:'iris' },
  { id:'c', name:'Cobre', team:1, hero:'risco' },
  { id:'d', name:'Dourado', team:1, hero:'duna' }
];
const ticks = (s,n,inputs={}) => { for(let k=0;k<n;k++) step(s,inputs); };
const launch = (purchases = {}) => {
  const s=createMatch(roster);
  for (const [id, weapon] of Object.entries(purchases)) {
    s.players.find(p=>p.id===id).credits=Math.max(1200,WEAPONS[weapon].price);
    assert.ok(buyWeapon(s,id,weapon));
  }
  ticks(s,900); assert.equal(s.phase,'live'); return s;
};
function arm(s,site=SITES[0]) {
  step(s,{a:{interact:true}});
  assert.equal(s.core.carrier,'a');
  Object.assign(s.players[0],{x:site.x,z:site.z});
  ticks(s,180,{a:{interact:true}});
  assert.equal(s.phase,'armed');
  assert.equal(s.timeLeft,35);
}
function duel(s) {
  Object.assign(s.players[0],{x:-13,z:19,yaw:0});
  Object.assign(s.players[2],{x:-13,z:13,yaw:Math.PI});
}
test('preparação bloqueia comandos, disputa por herói é por equipe e ataque abre após 15 s',()=>{
  const s=createMatch(roster), p=s.players[0];
  assert.equal(selectHero(s,'a','iris'),false);
  assert.equal(selectHero(s,'a','duna'),true);
  assert.equal(p.hp,320);
  ticks(s,899,{a:{fire:true,moveZ:1,interact:true}});
  assert.equal(p.z,SPAWNS[0][0].z); assert.equal(p.shots,0); assert.equal(s.core.carrier,null);
  step(s); assert.equal(s.timeLeft,105); assert.equal(selectHero(s,'a','risco'),false);
});
test('reserva de um Núcleo, sigilo da marca, queda, reconexão e retorno na próxima rodada',()=>{
  const s=launch();
  step(s,{b:{interact:true},a:{interact:true}});
  assert.equal(s.core.carrier,'b');
  assert.equal(publicState(s,0).core.carrier,'b');
  assert.deepEqual(publicState(s,1).core,{x:null,z:null,carrier:null,site:null});
  assert.ok(disconnect(s,'b')); assert.equal(s.core.carrier,null);
  assert.equal(disconnect(s,'b'),false); assert.ok(rejoin(s,'b'));
  assert.equal(s.players[1].alive,false);
  s.timeLeft=1/60; step(s); ticks(s,420);
  assert.equal(s.players[1].alive,true);
});
test('uma queda fora do mapa devolve o Núcleo à base',()=>{
  const s=launch(); step(s,{a:{interact:true}}); s.players[0].x=100;
  disconnect(s,'a'); assert.deepEqual(s.core,{...CORE_SPAWN,carrier:null,site:null});
});
test('instalação exige continuidade e preserva progresso sob dano isolado',()=>{
  const s=launch(); step(s,{a:{interact:true}}); const [p,,q]=s.players;
  Object.assign(p,SITES[0],{id:'a'}); Object.assign(q,{x:p.x,z:p.z-3,yaw:Math.PI});
  for(const interrupt of [{},{fire:true,interact:true},{skill1:true,interact:true}]) {
    ticks(s,30,{a:{interact:true}}); assert.ok(s.interact.progress>0);
    step(s,{a:interrupt}); assert.equal(s.interact,null);
    p.x=SITES[0].x; ticks(s,28);
  }
  ticks(s,15,{a:{interact:true}}); p.x+=4; step(s,{a:{interact:true}});
  assert.equal(s.interact,null); p.x=SITES[0].x;
  ticks(s,30,{a:{interact:true}}); const before=s.interact.progress;
  step(s,{a:{interact:true},c:{fire:true}}); assert.ok(p.hp<210);
  assert.ok(s.interact.progress>before); assert.equal(publicState(s,1).interact,null);
});
test('instalar exatamente em 105 s falha e completar um passo antes funciona nos dois reatores',()=>{
  for(const site of SITES) {
    for(const passes of [180,181]) {
      const s=launch(); step(s,{a:{interact:true}}); Object.assign(s.players[0],{x:site.x,z:site.z});
      s.timeLeft=passes/60;
      ticks(s,180,{a:{interact:true}});
      assert.equal(s.phase,passes===180?'roundEnd':'armed');
      if(passes===180) assert.deepEqual(s.score,[0,1]); else assert.equal(publicState(s,1).core.site,site.id);
    }
  }
});
test('neutralização no último passo vence, mas morte simultânea do defensor a cancela',()=>{
  for(const lethal of [false,true]) {
    const s=launch(); arm(s);
    const p=s.players[0], q=s.players[2];
    Object.assign(q,{x:s.core.x,z:s.core.z}); Object.assign(p,{x:q.x,z:q.z+3,yaw:0});
    s.timeLeft=5; ticks(s,299,{c:{interact:true}}); q.hp=20;
    step(s,{c:{interact:true},a:{fire:lethal}});
    assert.equal(s.phase,'roundEnd'); assert.equal(s.lastWinner,lethal?0:1);
    ticks(s,419); assert.equal(s.score[0]+s.score[1],1);
  }
});
test('mortes conjuntas, paredes sólidas e ausência de fogo amigo',()=>{
  const s=launch(); duel(s);
  s.players[0].hp=s.players[2].hp=20;
  step(s,{a:{fire:true},c:{fire:true}});
  assert.equal(s.players[0].alive,false); assert.equal(s.players[2].alive,false);
  assert.equal(s.players[0].kills,1); assert.equal(s.players[2].kills,1);
  const w=launch(), [p,ally,q]=w.players;
  Object.assign(p,{x:-6.2,z:15,yaw:0}); Object.assign(q,{x:-6.2,z:-2});
  step(w,{a:{fire:true}}); assert.equal(q.hp,210);
  Object.assign(ally,{x:-6.2,z:13}); ticks(w,100,{a:{moveZ:1,fire:true}});
  assert.ok(p.z>=11.35); assert.equal(ally.hp,230);
});
test('munição, cadência de rajada, recarga e confirmação de sequência',()=>{
  const s=launch({a:'carbine'}), p=s.players[0]; duel(s);
  step(s,{a:{fire:true,seq:7}}); assert.equal(p.ammo,26); assert.equal(p.hits,1);
  ticks(s,12,{a:{seq:8}}); assert.equal(p.ammo,24); assert.equal(p.shots,3);
  step(s,{a:{reload:true,seq:7}}); assert.equal(p.reloadLeft,0);
  step(s,{a:{reload:true,seq:9}}); assert.ok(p.reloadLeft>0);
  ticks(s,100); assert.equal(p.ammo,HEROES.risco.ammo);
  p.ammo=0; step(s,{a:{fire:true}}); assert.equal(p.shots,3);
});
test('placa destrutível intercepta disparos e Tranco respeita obstáculos',()=>{
  const s=launch({a:'carbine'}), p=s.players[3], q=s.players[0];
  Object.assign(p,{x:-12,z:14,yaw:Math.PI}); Object.assign(q,{x:-12,z:21,yaw:0});
  step(s,{d:{skill1:true}}); assert.equal(p.cd1,12);
  const shield=s.effects.find(e=>e.kind==='shield'); assert.ok(shield);
  step(s,{a:{fire:true}}); assert.ok(shield.hp<165); assert.equal(p.hp,320);
  ticks(s,65,{a:{fire:true}}); assert.ok(!s.effects.some(e=>e.kind==='shield'));
  Object.assign(p,{x:-6.2,z:13,yaw:0}); step(s,{d:{skill2:true}});
  assert.ok(p.z>=11.35); assert.equal(p.cd2,10);
});
test('impulso lateral, prisma destrutível, cura em linha de visão, anel e marcações da equipe',()=>{
  const s=launch({c:'carbine'}), [p,ally,q]=s.players;
  step(s,{a:{skill1:true,moveX:-1,ping:true},b:{skill2:true},c:{ping:true}});
  assert.ok(p.x < -4); assert.equal(p.cd1,8); assert.equal(ally.cd2,15);
  assert.ok(publicState(s,0).effects.filter(e=>e.kind==='ping').every(e=>e.team===0));
  const before=ally.x; ticks(s,10,{b:{moveX:1}}); assert.ok(ally.x-before>1.2);
  Object.assign(p,{x:-12,z:20,hp:80,yaw:0}); Object.assign(ally,{x:-13,z:20});
  step(s,{b:{skill1:true},a:{skill2:true}}); assert.equal(p.cd2,14); assert.equal(ally.cd1,10);
  assert.ok(s.effects.some(e=>e.kind==='hologram'));
  ticks(s,30); assert.ok(p.hp>90);
  Object.assign(q,{x:-12,z:16,yaw:Math.PI}); step(s,{c:{fire:true}});
  ticks(s,18); assert.ok(!s.effects.some(e=>e.kind==='hologram'));
  const previous=p.hp; Object.assign(ally,{x:-6.2,z:13}); Object.assign(p,{x:-6.2,z:-3});
  ticks(s,15); assert.ok(p.hp<=previous);
});
test('salto e colisão lateral permanecem no espaço jogável',()=>{
  const s=launch(),p=s.players[0]; step(s,{a:{jump:true}}); assert.ok(p.y>0);
  ticks(s,90,{a:{jump:true}}); assert.equal(p.y,0);
  Object.assign(p,{x:BOUNDS.x-.5,z:22}); ticks(s,80,{a:{moveX:1}});
  assert.ok(p.x<BOUNDS.x && !BLOCKS.some(b=>Math.abs(p.x-b.x)<b.w/2 && Math.abs(p.z-b.z)<b.d/2));
});
test('eliminação da defesa antes de armar ou de qualquer equipe depois de armar não encerra rodada',()=>{
  const s=launch(); disconnect(s,'c'); disconnect(s,'d'); step(s); assert.equal(s.phase,'live');
  arm(s); disconnect(s,'a'); disconnect(s,'b'); step(s); assert.equal(s.phase,'armed');
  ticks(s,2099); assert.deepEqual(s.score,[1,0]);
});
test('dez partidas com troca de lados, resultados 4–0 e 3–3 e sem rodada adicional',()=>{
  for(let game=0;game<10;game++) {
    const s=createMatch(roster);
    const winners=game%2===0?[0,0,0,0]:[0,1,0,1,0,1];
    for(let round=0;round<winners.length;round++) {
      ticks(s,900); assert.equal(s.attackTeam,round<3?0:1);
      if(winners[round]===s.attackTeam) {
        s.phase='armed'; s.timeLeft=1/60; step(s);
      } else { s.timeLeft=1/60; step(s); }
      assert.equal(s.lastWinner,winners[round]); ticks(s,420);
    }
    assert.equal(s.phase,'finished'); assert.equal(s.round,winners.length);
    assert.deepEqual(s.score,game%2===0?[4,0]:[3,3]);
    assert.equal(s.winner,game%2===0?0:null);
    const score=[...s.score]; ticks(s,150); assert.deepEqual(s.score,score);
  }
});
test('treino local completa uma partida por entradas dos bots; partida de rede não preenche vagas',()=>{
  const s=createMatch([roster[0]],{training:true});
  assert.equal(s.players.filter(p=>p.bot).length,3);
  for(let i=0;i<45000 && s.phase!=='finished';i++) step(s);
  assert.equal(s.phase,'finished');
  assert.ok(s.players.some(p=>p.bot && p.plants)); assert.ok(s.players.some(p=>p.bot && p.defuses));
  const online=createMatch([roster[0],{...roster[1],bot:true}]);
  assert.equal(online.players.length,2); assert.equal(online.players[1].bot,false);
});

test('comporta exige interação contínua, abre após o alarme e fecha na rodada seguinte',()=>{
  const s=launch();
  Object.assign(s.players[0],{x:0,z:-1.25});
  ticks(s,100,{a:{interact:true}});step(s,{});
  assert.equal(s.gate.progress,0);
  ticks(s,119,{a:{interact:true}});assert.equal(s.gate.remaining,0);
  ticks(s,1,{a:{interact:true}});assert.equal(s.gate.remaining,2);
  ticks(s,119);assert.equal(s.gate.open,false);
  step(s);assert.equal(s.gate.open,true);
  assert.equal(publicState(s,1).gate.open,true);
  s.timeLeft=0;step(s);ticks(s,421);
  assert.equal(s.round,2);assert.equal(s.gate.open,false);
});

test('ultimate da Duna preserva carga no bloqueio e cria duas placas em terreno livre',()=>{
  const s=launch(),p=s.players.find(a=>a.hero==='duna');
  assert.equal(p.charge,40);
  Object.assign(p,{x:BOUNDS.x-1,z:22,charge:100});
  const use={[p.id]:{ultimate:true,yaw:0}};
  step(s,use);assert.equal(p.charge,100);
  step(s);Object.assign(p,{x:8,z:20});
  step(s,use);
  assert.equal(p.charge,0);assert.equal(p.ultimateUsed,true);
  assert.equal(s.effects.filter(e=>e.kind==='shield' && e.owner===p.id).length,2);
  ticks(s,361);assert.equal(s.effects.filter(e=>e.kind==='shield').length,0);
});

test('disparo na cabeça causa dano crítico e a eliminação entra no feed',()=>{
  const s=launch({a:'carbine'}),p=s.players[0],q=s.players[2];
  duel(s);
  // Level aim from eye height crosses the rival's head volume.
  step(s,{a:{fire:true,yaw:0,pitch:0}});
  assert.equal(q.hp,210-30*HEROES.risco.crit);
  assert.equal(p.critTick,s.tick);
  assert.equal(p.crits,1);
  q.hp=20; ticks(s,40,{a:{fire:true,yaw:0,pitch:-.1}});
  assert.equal(q.alive,false);
  const view=publicState(s,0);
  assert.equal(view.feed.at(-1).killer,'a');
  assert.equal(view.feed.at(-1).victim,'c');
  assert.equal('feedSeq' in view,false);
});

test('Maré vital da Íris cura aliados em três pulsos e consome a carga',()=>{
  const s=launch(),iris=s.players[1],ally=s.players[0];
  Object.assign(iris,{x:-12,z:20,charge:100});Object.assign(ally,{x:-13,z:20,hp:40});
  step(s,{b:{ultimate:true}});
  assert.equal(iris.charge,0);
  assert.equal(ally.hp,110);
  ticks(s,170);
  assert.equal(ally.hp,210);
  assert.ok(iris.healed>=170);
});

test('Eco do prisma exige holograma ativo e repete uma rajada de três disparos',()=>{
  const s=launch(),p=s.players[0],q=s.players[2];
  Object.assign(p,{charge:100});
  step(s,{a:{ultimate:true}});
  assert.equal(p.charge,100);
  duel(s);
  step(s,{a:{skill2:true,yaw:0}});step(s);
  step(s,{a:{ultimate:true}});
  assert.equal(p.charge,0);
  const before=q.hp;
  ticks(s,60);
  assert.equal(q.hp,before-90);
});
