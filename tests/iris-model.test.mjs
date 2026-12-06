import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chooseIrisAction,chooseOperatorAction,clipKind,skinWeights,IRIS_MOTIONS,hasOperatorModel,registerOperatorModel} from '../dist/client/iris-model.js';
import {OPERATOR_JOINTS} from '../dist/client/operator-rig.js';
test('action priorities preserve death, jump, healing, reload and locomotion',()=>{
 assert.equal(chooseIrisAction({dead:true,fire:true}),'death');
 assert.equal(chooseIrisAction({airborne:true,cast:'heal'}),'jump');
 assert.equal(chooseIrisAction({cast:'heal',reload:true}),'heal');
 assert.equal(chooseIrisAction({reload:true,fire:true}),'reload');
 assert.equal(chooseIrisAction({speed:5}),'run');
 assert.equal(chooseIrisAction({speed:2}),'walk');
 assert.equal(chooseIrisAction({speed:0}),'idle');
 assert.equal(chooseIrisAction({speed:4,side:3,forward:1}),'right');
 assert.equal(chooseIrisAction({speed:4,side:-3,forward:1}),'left');
 assert.equal(chooseIrisAction({speed:4,forward:-3}),'backpedal');
 assert.equal(chooseIrisAction({aim:true}),'aim');
 assert.equal(chooseIrisAction({land:true,speed:5}),'land');
 assert.equal(chooseIrisAction({interact:'plant',aim:true}),'plant');
 assert.equal(chooseIrisAction({interact:'defuse'}),'defuse');
 assert.equal(chooseOperatorAction({cast:'dash',speed:5}),'dash');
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

test('the animation GLB covers each preview state and only targets the original rig and wrist socket',async()=>{
 const {readFile}=await import('node:fs/promises');
 const assets=new URL('../dist/client/assets/',import.meta.url);
 const get=async name=>{
   const bytes=await readFile(new URL(name,assets));
   assert.equal(bytes.readUInt32LE(8),bytes.length);
   return JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
 };
 const [rig,motion]=await Promise.all([get('iris.glb'),get('iris-motion.glb')]);
 assert.equal(motion.meshes,undefined);
 assert.equal(motion.images,undefined);
 const sourceBones=new Set(motion.nodes.map(node=>node.name));
 const required=Object.values(OPERATOR_JOINTS);
 assert.equal(new Set(required).size,required.length);
 for (const name of required) assert.ok(sourceBones.has(name), 'Missing shared joint '+name);
 assert.deepEqual(motion.animations.map(a=>clipKind(a.name)).sort(),Object.keys(IRIS_MOTIONS).sort());
 for(const clip of motion.animations){
   const sockets=clip.channels.filter(({target})=>motion.nodes[target.node].name==='IrisWeaponMount');
   assert.equal(sockets.length,2);
   for(const {target} of clip.channels){
     assert.ok(target.node===rig.nodes.length || motion.nodes[target.node].name===rig.nodes[target.node].name);
     assert.ok(target.path==='rotation'||target.path==='translation');
   }
 }
});

test('compact Iris reuses the original geometry, joints, weights and bind poses',async()=>{
 const {readFile}=await import('node:fs/promises');
 const assets=new URL('../dist/client/assets/',import.meta.url);
 const [source,manifest,binary]=await Promise.all([
  readFile(new URL('iris.glb',assets)),
  readFile(new URL('iris-runtime/iris.gltf',assets),'utf8'),
  readFile(new URL('iris-runtime/model.bin',assets))
 ]);
 const length=source.readUInt32LE(12), original=JSON.parse(source.toString('utf8',20,20+length)), runtime=JSON.parse(manifest);
 assert.deepEqual(runtime.nodes,original.nodes);
 assert.deepEqual(runtime.meshes,original.meshes);
 assert.deepEqual(runtime.skins,original.skins);
 for(const [i,accessor] of runtime.accessors.entries()){
  const old=original.accessors[i];
  const {bufferView,...properties}=accessor;
  const {bufferView:oldView,...oldProperties}=old;
  assert.deepEqual(properties,oldProperties);
  const a=runtime.bufferViews[bufferView], b=original.bufferViews[oldView], offset=28+length+(b.byteOffset||0);
  assert.ok(binary.subarray(a.byteOffset,a.byteOffset+a.byteLength).equals(source.subarray(offset,offset+b.byteLength)));
 }
 let size=Buffer.byteLength(manifest)+binary.length;
 for(const texture of runtime.textures){
  const image=runtime.images[texture.extensions.EXT_texture_webp.source];
  const bytes=await readFile(new URL('iris-runtime/'+image.uri,assets));
  assert.equal(bytes.toString('ascii',0,4),'RIFF');
  assert.equal(bytes.toString('ascii',8,12),'WEBP');
  size+=bytes.length;
 }
 assert.ok(size<source.length*.6);
});

test('registra recursos adicionais sem trocar os modelos existentes',()=>{
 assert.equal(registerOperatorModel('iris','assets/other.gltf'),false);
 assert.equal(registerOperatorModel('fixture-cp07-glb','assets/fixture.glb'),true);
 assert.equal(registerOperatorModel('fixture-cp07-gltf','assets/fixture.gltf'),true);
 assert.equal(hasOperatorModel('fixture-cp07-gltf'),true);
 assert.equal(clipKind('Weapon Switch'),'equip');
 assert.equal(clipKind('Weapon Inspect'),'inspect');
});
