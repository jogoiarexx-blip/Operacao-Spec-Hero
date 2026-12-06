import test from 'node:test';
import assert from 'node:assert/strict';
import {locomotionPose,locomotionAction} from '../dist/client/iris-model.js';
test('repouso não adiciona rotação e postura morta não recebe offsets',()=>{
 for(const input of [{},{dead:true,moveMode:'slide',crouchAmount:1,sprintBlend:1,side:5}]){
  assert.ok(Object.values(locomotionPose(input)).flat().every(v=>v===0));
 }
});
test('deslize, corrida, agachamento e transposição têm poses distintas e limitadas',()=>{
 const poses=[{moveMode:'slide',crouchAmount:1},{moveMode:'sprint',sprintBlend:1},{moveMode:'crouch',crouchAmount:1},{moveMode:'vault',vaultLeft:.34}].map(locomotionPose);
 assert.equal(new Set(poses.map(p=>JSON.stringify(p))).size,4);
 assert.ok(poses.every(p=>Object.values(p).flat().every(v=>Number.isFinite(v)&&Math.abs(v)<=1)));
 assert.ok(poses[0].thighR[0]>poses[2].thighR[0]);
});
test('inclinação lateral é simétrica e atenuada em ADS',()=>{
 const left=locomotionPose({side:-5.5}),right=locomotionPose({side:5.5}),aim=locomotionPose({side:5.5,aim:true});
 assert.equal(left.spine[2],-right.spine[2]);assert.ok(Math.abs(aim.spine[2])<Math.abs(right.spine[2]));
});
test('transições preservam prioridades de morte, recarga e disparo',()=>{
 assert.equal(locomotionAction({dead:true,moveMode:'vault'}),'death');
 assert.equal(locomotionAction({moveMode:'vault'}),'jump');
 assert.equal(locomotionAction({moveMode:'slide'}),'aim');
 assert.equal(locomotionAction({moveMode:'slide',reload:true}),'reload');
 assert.equal(locomotionAction({moveMode:'crouch',fire:true}),'fire');
});

test('troca e inspeção têm posturas próprias e respeitam tiro e recarga',()=>{
 assert.equal(locomotionAction({equip:true,inspect:true}),'equip');
 assert.equal(locomotionAction({inspect:true,fire:true}),'fire');
 assert.equal(locomotionAction({inspect:true,reload:true}),'reload');
 assert.equal(locomotionAction({inspect:true}),'inspect');
 const inspect=locomotionPose({kind:'inspect',phase:.5,hero:'iris'});
 const equip=locomotionPose({kind:'equip',phase:.5,hero:'iris'});
 assert.notDeepEqual(inspect.upperArmR,equip.upperArmR);
 assert.notDeepEqual(locomotionPose({kind:'equip',phase:.5,hero:'duna'}).upperArmR,equip.upperArmR);
 assert.ok(locomotionPose({pitch:.8,turn:.4}).head[0]>0);
});
