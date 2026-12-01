import {test} from 'node:test';
import assert from 'node:assert/strict';
import {snapshot,changes,progress,vectorVisualState,vectorTriggered,vectorFade} from '../dist/client/specfx.js';
const player={id:'local',team:0,hero:'iris',alive:true,hp:120,cd1:0,cd2:0,x:0,z:-1.25};
const match={round:1,mode:'ruptura',phase:'live',score:[0,0],gate:{open:false,progress:0},core:{x:null,z:null,carrier:null}};
const kinds=(old,s,p)=>changes(old,s,p).events.map(e=>e.kind);
test('initial snapshot and round changes never replay old effects',()=>{
 assert.deepEqual(kinds(null,match,player),[]);
 assert.deepEqual(kinds(snapshot(match,player),{...match,round:2,core:{carrier:'local'}},player),[]);
});
test('pickup is local, once, and uses local position only',()=>{
 const next={...match,core:{carrier:'local'}};const result=changes(snapshot(match,player),next,player);
 assert.deepEqual(result.events.map(e=>e.kind),['pickup']);assert.equal(result.events[0].pos.z,player.z);
 assert.deepEqual(kinds(result.next,next,player),[]);
 assert.deepEqual(kinds(snapshot(match,player),{...match,core:{carrier:'other'}},player),[]);
});
test('skill and heal react to confirmed state changes',()=>{
 assert.deepEqual(kinds(snapshot(match,player),match,{...player,cd1:10,hp:123}),['skill','heal']);
 assert.deepEqual(kinds(snapshot(match,{...player,alive:false}),match,player),[]);
});
test('plant and defuse are detected without revealing hidden core coordinates',()=>{
 const armed={...match,phase:'armed',core:{x:15,z:-22,site:'B'}};
 assert.deepEqual(kinds(snapshot(match,player),armed,player),['plant']);
 assert.deepEqual(kinds(snapshot(armed,player),{...armed,phase:'roundEnd',reason:'Núcleo neutralizado'},player),['defuse']);
 assert.deepEqual(kinds(snapshot(armed,player),{...armed,phase:'roundEnd',reason:'Núcleo detonado'},player),[]);
});
test('control and extraction only confirm allied public scoring events',()=>{
 const control={...match,mode:'controle',control:{zone:'A',occupancy:1},objective:{x:15,z:-22,radius:3.4}};
 assert.deepEqual(kinds(snapshot(control,player),{...control,control:{zone:'A',occupancy:0}},player),['capture']);
 const extraction={...match,mode:'extracao',base:{x:0,z:41}};
 assert.deepEqual(kinds(snapshot(extraction,player),{...extraction,score:[0,1]},player),[]);
 assert.deepEqual(kinds(snapshot(extraction,player),{...extraction,score:[1,0]},player),['delivery']);
});
test('progress is bounded, local, and only visible during an eligible action',()=>{
 assert.equal(progress({...match,interact:{id:'local',progress:1.3}},player),1);
 assert.equal(progress({...match,interact:{id:'other',progress:.4}},player),null);
 const gate={...match,gate:{progress:1,open:false}};
 assert.equal(progress(gate,player,true),.5);assert.equal(progress(gate,player,false),null);
 assert.equal(progress(gate,{...player,x:6},true),null);
 assert.equal(progress(gate,{...player,alive:false},true),null);
});
test('gate opens once and uses the public terminal position',()=>{
 const opened={...match,gate:{open:true,progress:0}};
 const result=changes(snapshot(match,player),opened,player);
 assert.deepEqual(result.events.map(e=>e.kind),['gate']);
 assert.deepEqual(kinds(result.next,opened,player),[]);
});
test('hidden objective coordinates never produce a world marker',()=>{
 const result=changes(snapshot(match,player),{...match,phase:'armed',core:{x:null,z:null}},player);
 assert.equal(result.events[0].pos,null);
});

test('Passo Vetorial is distinct from Risco hologram and other skills',()=>{
 const r={...player,hero:'risco',cd1:0};
 assert.deepEqual(kinds(snapshot(match,r),match,{...r,cd1:8}),['vector']);
 assert.deepEqual(kinds(snapshot(match,r),match,{...r,cd2:10}),['skill']);
 assert.equal(vectorTriggered({...r,cd1:9},{...r,cd1:8}),false);
});
test('vector trail lasts .85s independently of snapshot TTL and leaves original state untouched',()=>{
 const r={...player,hero:'risco'}, d={...player,id:'duna',hero:'duna'};
 const e={id:1,kind:'dash',owner:r.id,team:r.team,x:3.6,z:0,fromX:0,fromZ:0,ttl:.32};
 const other={...e,id:2,owner:d.id};
 const state={...match,players:[r,d],effects:[e,other]};
 let frame=vectorVisualState(state,null,0);
 assert.equal(frame.state.effects.find(x=>x.id===1).ttl,.85);
 assert.equal(frame.state.effects.find(x=>x.id===2),other);
 assert.equal(e.ttl,.32);assert.equal(e.vector,undefined);
 frame=vectorVisualState({...state,effects:[]},frame.memory,.1);
 assert.ok(frame.state.effects[0].ttl>.7);
 for(let i=0;i<8;i++)frame=vectorVisualState({...state,effects:[]},frame.memory,.1);
 assert.equal(frame.state.effects.length,0);
 assert.equal(vectorFade(.85),0);
});
test('vector trail never carries over to a new round',()=>{
 const state={...match,players:[{...player,hero:'risco'}],effects:[{id:3,kind:'dash',owner:player.id,x:2,z:0,fromX:0,fromZ:0,ttl:.32}]};
 const first=vectorVisualState(state,null,0);
 const next=vectorVisualState({...state,round:2,effects:[]},first.memory,.1);
 assert.equal(next.state.effects.length,0);
});
