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
