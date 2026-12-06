import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,step,publicState} from '../dist/client/sim.js';
const roster=[{id:'a',team:0,hero:'risco'},{id:'b',team:1,hero:'iris'}];
function live(opts={}){const s=createMatch(roster,opts);step(s,{},s.timeLeft);return s;}
test('disparo informa arma e tipo de superfície real, com normal de parede',()=>{
 const s=live(),[p,q]=s.players;Object.assign(p,{x:-6.2,z:15,yaw:0});Object.assign(q,{x:-6.2,z:-2});
 step(s,{a:{fire:true}});
 const shot=publicState(s,0).effects.find(e=>e.kind==='shot');
 assert.equal(shot.weaponId,'service');assert.equal(shot.surface,'concrete');
 assert.equal(Math.abs(shot.nx)+Math.abs(shot.ny)+Math.abs(shot.nz),1);
});
test('disparo sem obstáculo não gera impacto falso',()=>{
 const s=live(),p=s.players[0];Object.assign(p,{x:0,z:46,yaw:Math.PI,pitch:.5});
 step(s,{a:{fire:true}});
 assert.equal(s.effects.find(e=>e.kind==='shot').surface,'none');
});
test('bot com ameaça próxima visível e arma vazia usa pistola e mantém carregadores',()=>{
 const s=live({training:true,teamSize:2});const bot=s.players.find(p=>p.bot&&p.team===0),rival=s.players.find(p=>p.team===1&&!p.bot);
 Object.assign(bot,{x:-12,z:16,yaw:Math.PI,weaponId:'carbine',ammo:0,slot:1,sidearmAmmo:12,reloadLeft:0,burst:0});
 Object.assign(rival,{x:-12,z:19});
 for(let j=0;j<20&&bot.slot!==2;j++)step(s);
 assert.equal(bot.slot,2);assert.equal(bot.weaponId,'service');assert.equal(bot.holsteredWeapon,'carbine');assert.equal(bot.holsteredAmmo,0);
});

test('caixa leve reduz o dano e registra os impactos; pistola e terminal bloqueiam',()=>{
 function fire(id,x,start,end){
   const s=live(),[p,q]=s.players;
   Object.assign(p,{x,z:start,yaw:0,pitch:-.045,weaponId:id});
   Object.assign(q,{x,z:end});
   const hp=q.hp;
   step(s,{a:{fire:true}});
   return {damage:hp-q.hp,shot:s.effects.find(e=>e.kind==='shot'),covered:p.coverHitTick===s.tick};
 }
 const through=fire('marksman',-14.8,13,5);
 assert.ok(Math.abs(through.damage-110*.55)<1e-6);
 assert.equal(through.shot.entry.surface,'crate');
 assert.equal(through.shot.surface,'operator');
 assert.equal(through.covered,true);
 const blocked=fire('service',-14.8,13,5);
 assert.equal(blocked.damage,0);
 assert.equal(blocked.shot.surface,'crate');
 assert.equal(blocked.shot.entry,undefined);
 const terminal=fire('marksman',0,1,-6);
 assert.equal(terminal.damage,0);
 assert.equal(terminal.shot.entry,undefined);
});

test('raio que termina no piso informa um impacto vertical',()=>{
 const s=live(),p=s.players[0];
 Object.assign(p,{x:0,z:46,yaw:Math.PI,pitch:-.9});
 step(s,{a:{fire:true}});
 const shot=s.effects.find(e=>e.kind==='shot');
 assert.equal(shot.surface,'concrete');
 assert.equal(shot.ny,1);
 assert.ok(Math.abs(shot.toY)<1e-8);
});
