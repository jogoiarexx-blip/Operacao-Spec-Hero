import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chooseIrisAction,clipKind,skinWeights} from '../dist/client/iris-model.js';
test('action priorities preserve death, jump, healing, reload and locomotion',()=>{
 assert.equal(chooseIrisAction({dead:true,fire:true}),'death');
 assert.equal(chooseIrisAction({airborne:true,cast:'heal'}),'jump');
 assert.equal(chooseIrisAction({cast:'heal',reload:true}),'heal');
 assert.equal(chooseIrisAction({reload:true,fire:true}),'reload');
 assert.equal(chooseIrisAction({speed:5}),'run');
 assert.equal(chooseIrisAction({speed:2}),'walk');
 assert.equal(chooseIrisAction({speed:0}),'idle');
});
test('maps native animation clip names without guessing unknown names',()=>{
 assert.equal(clipKind('Armature|Mixamo.com|Running'),'run');
 assert.equal(clipKind('Rifle Reload'),'reload');
 assert.equal(clipKind('Unknown action'),null);
});
test('automatic skinning weights are normalized and favor the correct side',()=>{
 const segments=[{a:[0,0,0],b:[0,1,0],region:'core'},{a:[.2,1,0],b:[.6,1,0],side:1,region:'arm'},{a:[-.2,1,0],b:[-.6,1,0],side:-1,region:'arm'},{a:[.15,.8,0],b:[.15,.1,0],side:1,region:'leg'},{a:[-.15,.8,0],b:[-.15,.1,0],side:-1,region:'leg'}];
 const w=skinWeights([.54,1,0],segments);
 assert.equal(w.indices[0],1);
 assert.ok(w.weights[0]>.8);
 assert.ok(Math.abs(w.weights.reduce((a,b)=>a+b,0)-1)<1e-9);
});

test('the served GLB is the exact original asset with a valid glTF 2 container',async()=>{
 const {readFile}=await import('node:fs/promises');
 const [model,original]=await Promise.all([
   readFile(new URL('../dist/client/assets/iris.glb',import.meta.url)),
   readFile(new URL('../Assets/Meshy_AI_Vanguard_Valkyrie_20261201_character.glb',import.meta.url))
 ]);
 assert.ok(model.equals(original));
 assert.equal(model.toString('ascii',0,4),'glTF');
 assert.equal(model.readUInt32LE(4),2);
 assert.equal(model.readUInt32LE(8),model.length);
 const jsonLength=model.readUInt32LE(12);
 assert.equal(model.toString('ascii',16,20),'JSON');
 const json=JSON.parse(model.toString('utf8',20,20+jsonLength));
 assert.ok(json.meshes?.length>0);
 console.log('Iris GLB:',{skins:json.skins?.length||0,animations:(json.animations||[]).map(x=>x.name),extensions:json.extensionsUsed||[]});
});
