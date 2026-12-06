import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,buyWeapon,step,publicState} from '../dist/client/sim.js';
const roster=[{id:'a',team:0,hero:'risco'},{id:'b',team:1,hero:'iris'},{id:'c',team:0,hero:'duna'},{id:'d',team:1,hero:'nexo'}];
const run=(s,n,input={})=>{for(let i=0;i<n;i++)step(s,input);};
function live(){const s=createMatch(roster);s.players[0].credits=9000;buyWeapon(s,'a','assault');step(s,{},s.timeLeft);return s;}
test('troca de slots mantém munição independente e cancela recarga',()=>{
 const s=live(),p=s.players[0];p.ammo=19;
 step(s,{a:{slot:2}});assert.equal(p.weaponId,'service');assert.equal(p.ammo,12);
 run(s,30,{a:{fire:true}});assert.ok(p.ammo<12);const side=p.ammo;
 step(s,{a:{slot:1}});assert.equal(p.weaponId,'assault');assert.equal(p.ammo,19);
 step(s,{a:{reload:true}});assert.ok(p.reloadLeft>0);
 step(s,{a:{slot:2}});assert.equal(p.reloadLeft,0);assert.equal(p.ammo,side);assert.ok(p.fireLeft>0);
});
test('arma caída preserva munição e não permite coleta distante',()=>{
 const s=live(),[p,q]=s.players;
 Object.assign(p,{x:-12,z:16,hp:1,ammo:17});
 Object.assign(q,{x:-12,z:19,yaw:0});
 step(s,{b:{fire:true}});
 assert.equal(p.alive,false);
 const drop=s.effects.find(e=>e.kind==='weapon-drop');
 assert.ok(drop);assert.equal(drop.weaponId,'assault');assert.equal(drop.ammo,17);
 step(s,{b:{pickup:true}});assert.equal(q.weaponId,'service');
 step(s);Object.assign(q,{x:-12,z:17});
 step(s,{b:{pickup:true}});assert.equal(q.weaponId,'assault');assert.equal(q.ammo,17);
 assert.ok(!s.effects.some(e=>e.id===drop.id));
 assert.equal(publicState(s,1).players.find(a=>a.id==='b').weaponId,'assault');
});
test('eliminação com pistola equipada deixa a arma principal correta',()=>{
 const s=live(),[p,q]=s.players;p.ammo=13;step(s,{a:{slot:2}});
 Object.assign(p,{x:-12,z:16,hp:1});Object.assign(q,{x:-12,z:19,yaw:0});
 step(s,{b:{fire:true}});assert.equal(p.alive,false);
 const drop=s.effects.find(e=>e.kind==='weapon-drop');assert.ok(drop);
 assert.equal(drop.weaponId,'assault');assert.equal(drop.ammo,13);
 assert.equal(p.slot,1);assert.equal(p.weaponId,'service');
});
test('coleta concorrente não duplica arma e substituição preserva carregador',()=>{
 const s=live(),[p,q,c,d]=s.players;
 Object.assign(p,{x:-12,z:16,hp:1,ammo:17});
 Object.assign(q,{x:-12,z:19,yaw:0,weaponId:'arc',ammo:9});
 step(s,{b:{fire:true}});
 Object.assign(q,{x:-12,z:17});Object.assign(d,{x:-12,z:15});
 step(s,{b:{pickup:true},d:{pickup:true}});
 assert.equal(q.weaponId,'assault');assert.equal(q.ammo,17);
 assert.ok(d.weaponId!=='assault');
});

test('a inspeção replica o instante de início e para ao mirar ou disparar',()=>{
 const s=live(),p=s.players[0];
 step(s,{a:{inspect:true}});
 const start=s.tick;
 assert.equal(publicState(s,0).players[0].inspectTick,start);
 step(s,{a:{inspect:true}});
 assert.equal(p.inspectTick,start);
 step(s,{a:{aim:true}});
 assert.equal(p.inspectTick,-1000);
 step(s,{a:{inspect:true}});
 assert.equal(p.inspectTick,s.tick);
 step(s,{a:{fire:true}});
 assert.equal(p.inspectTick,-1000);
 assert.equal(p.shotTick,s.tick);
});
