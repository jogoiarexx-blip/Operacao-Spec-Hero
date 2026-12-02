import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,step,publicState} from '../dist/client/sim.js';
import {eyeHeight,bodyHeight,combatSpread} from '../dist/client/world.js';
const roster=[{id:'a',team:0,hero:'risco'},{id:'b',team:1,hero:'iris'}];
function live(){const s=createMatch(roster);step(s,{},s.timeLeft);return s;}
function run(s,n,input){for(let i=0;i<n;i++)step(s,{a:input});}
function travel(input){const s=live(),p=s.players[0];Object.assign(p,{x:0,z:40,yaw:0});run(s,60,input);return {d:40-p.z,p};}
test('corrida é mais rápida e consome energia; caminhada silenciosa e agachamento são mais lentos',()=>{
 const normal=travel({moveZ:1}),sprint=travel({moveZ:1,sprint:true}),quiet=travel({moveZ:1,quiet:true}),crouch=travel({moveZ:1,crouch:true});
 assert.ok(sprint.d>normal.d&&normal.d>quiet.d&&quiet.d>crouch.d);
 assert.ok(sprint.p.stamina<100&&sprint.p.stamina>0);assert.equal(crouch.p.crouchAmount,1);
 assert.ok(eyeHeight(crouch.p)<eyeHeight(normal.p));assert.ok(bodyHeight(crouch.p)<bodyHeight(normal.p));
});
test('energia não fica negativa e sprint recupera ao parar; tiro cancela corrida',()=>{
 const s=live(),p=s.players[0];Object.assign(p,{x:0,z:40,yaw:0});
 run(s,350,{moveZ:1,sprint:true});assert.ok(p.stamina>=0&&p.stamina<=100);
 run(s,300,{});assert.equal(p.stamina,100);
 run(s,30,{moveZ:1,sprint:true});assert.equal(p.moveMode,'sprint');
 run(s,30,{moveZ:1,sprint:true,fire:true});assert.equal(p.moveMode,'normal');assert.ok(p.shots>0);
});
test('agachamento impede salto e reduz área atingível',()=>{
 const s=live(),[p,q]=s.players;
 Object.assign(p,{x:-12,z:19,yaw:0});Object.assign(q,{x:-12,z:16,yaw:0});
 for(let i=0;i<12;i++)step(s,{b:{crouch:true}});
 assert.ok(q.crouchAmount>.9);
 step(s,{a:{fire:true},b:{crouch:true,jump:true}});assert.equal(q.y,0);assert.equal(q.hp,230);
 assert.ok(publicState(s,0).players.find(a=>a.id==='b').crouchAmount>.9);
});
test('deslocamento diagonal não aumenta velocidade',()=>{
 const s=live(),p=s.players[0];Object.assign(p,{x:0,z:40,yaw:0});run(s,20,{moveZ:1,moveX:1});assert.ok(Math.hypot(p.x,p.z-40)<=5.5/3+.001);
});
