import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,step,publicState} from '../dist/client/sim.js';
import {REACTOR_DIVIDER} from '../dist/client/world.js';
const roster=[{id:'a',team:0,hero:'risco'},{id:'b',team:1,hero:'iris'}];
function live(){const s=createMatch(roster);step(s,{},s.timeLeft);return s;}
function run(s,n,input){for(let i=0;i<n;i++)step(s,{a:input});}
test('deslize consome energia, tem duração finita e não repete com C mantido',()=>{
 const s=live(),p=s.players[0];Object.assign(p,{x:0,z:40,yaw:0});
 run(s,20,{moveZ:1,sprint:true});const before=p.stamina,z=p.z;
 step(s,{a:{moveZ:1,sprint:true,crouch:true}});
 assert.equal(p.moveMode,'slide');assert.ok(p.stamina<=before-21);assert.ok(p.slideLeft>0);assert.ok(p.z<z);
 run(s,40,{moveZ:1,crouch:true,sprint:true});assert.equal(p.slideLeft,0);assert.equal(p.moveMode,'crouch');
});
test('deslize não atravessa a divisão dos reatores',()=>{
 const s=live(),p=s.players[0];Object.assign(p,{x:-10,z:-22,yaw:-Math.PI/2});
 run(s,22,{moveZ:1,sprint:true});
 step(s,{a:{moveZ:1,sprint:true,crouch:true}});run(s,40,{moveZ:1,crouch:true});
 assert.ok(p.x<=-REACTOR_DIVIDER.w/2-.35);
});
test('pouso emite evento e modo silencioso não emite passos regulares',()=>{
 const s=live(),p=s.players[0];Object.assign(p,{x:0,z:40});
 run(s,1,{jump:true});assert.ok(p.y>0);
 run(s,45,{});assert.equal(p.y,0);assert.ok(p.landTick>0);assert.equal(p.footKind,'land');
 const old=p.footTick;run(s,60,{moveZ:1,quiet:true});assert.equal(p.footTick,old);
 run(s,60,{moveZ:1});assert.ok(p.footTick>old);assert.equal(p.footKind,'walk');
 assert.equal(publicState(s,0).players[0].footTick,p.footTick);
});
