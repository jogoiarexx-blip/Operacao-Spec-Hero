import test from 'node:test';
import assert from 'node:assert/strict';
import {MAP_SECTORS,mapSector,tacticalMapPlayers,SECTOR_MARKS,BOUNDS,SITES} from '../dist/client/world.js';
test('nove setores cobrem a área jogável e identificam os reatores',()=>{
 assert.equal(MAP_SECTORS.length,9);
 for(let x=-BOUNDS.x;x<=BOUNDS.x;x+=1)for(let z=-BOUNDS.z;z<=BOUNDS.z;z+=1)assert.ok(mapSector({x,z}));
 assert.equal(mapSector(SITES[0]).id,'reactor-a');assert.equal(mapSector(SITES[1]).id,'reactor-b');
 assert.equal(mapSector({x:0,z:40}).id,'south');
});
test('minimapa não divulga rivais nem aliados eliminados/desconectados',()=>{
 const viewer={id:'a',team:0,alive:true,x:1,z:2,yaw:0};
 const state={players:[viewer,{id:'b',team:0,alive:true,x:2,z:3},{id:'c',team:1,alive:true,x:3,z:4},{id:'d',team:0,alive:false,x:4,z:5},{id:'e',team:0,alive:true,connected:false,x:5,z:6}]};
 const markers=tacticalMapPlayers(state,viewer);
 assert.deepEqual(markers.map(p=>p.id),['a','b']);assert.equal(markers[0].self,true);
});
test('marcas permanecem no mapa e fora dos centros de instalação',()=>{
 for(const m of SECTOR_MARKS){
  assert.ok(Math.abs(m.x)+m.w/2<=BOUNDS.x&&Math.abs(m.z)+m.d/2<=BOUNDS.z);
  assert.ok(SITES.every(s=>Math.hypot(s.x-m.x,s.z-m.z)>3));
 }
});
