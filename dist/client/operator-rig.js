// Positions from the source rig guide the target's joint directions.
// Each target keeps its own attachment points and segment lengths.
import { createOperatorSampler, hidesOperatorWeapon } from './iris-model.js?v=move04';

export const OPERATOR_JOINTS = Object.freeze({
  hips:'Bone_001', chest:'Bone_003',
  shoulderL:'Bone_021', elbowL:'Bone_020', handL:'Bone_019',
  shoulderR:'Bone_026', elbowR:'Bone_025', handR:'Bone_024',
  hipL:'Bone_010', kneeL:'Bone_009', ankleL:'Bone_008', toeL:'Bone_007',
  hipR:'Bone_015', kneeR:'Bone_014', ankleR:'Bone_013', toeR:'Bone_012',
  grip:'IrisWeaponMount'
});

const bounded=(n,x)=>Math.max(-x,Math.min(x,n));

export class OperatorRetarget {
  constructor(T,target){
    this.target=target;
    this.T=T;
  }
  connect(){
    const {T,target}=this;
    this.sampler=createOperatorSampler(OPERATOR_JOINTS);
    if(!this.sampler)return false;
    this.samples=Object.fromEntries(Object.keys(OPERATOR_JOINTS).map(key=>[key,new T.Vector3()]));
    this.down=new T.Vector3(0,-1,0);
    this.forward=new T.Vector3(0,0,-1);
    this.direction=new T.Vector3();
    this.torsoRotation=new T.Quaternion();
    this.inverseChest=this.sampler.nodes.chest.getWorldQuaternion(new T.Quaternion()).invert();
    this.hipRest=this.sampler.nodes.hips.getWorldPosition(new T.Vector3());
    this.floorMeshes=[target.hip,target.gun,...target.arms.flatMap(chain=>chain.groups),
      ...target.legs.flatMap(chain=>chain.groups)];
    return true;
  }
  chain(chain,a,b,c,torso){
    const [upper,lower,end]=chain.groups, [first,second]=chain.lengths;
    upper.position.copy(chain.anchor).applyQuaternion(torso.quaternion).add(torso.position);
    this.direction.subVectors(b,a).normalize();
    upper.quaternion.setFromUnitVectors(this.down,this.direction);
    lower.position.copy(upper.position).addScaledVector(this.direction,first);
    this.direction.subVectors(c,b).normalize();
    lower.quaternion.setFromUnitVectors(this.down,this.direction);
    end.position.copy(lower.position).addScaledVector(this.direction,second);
    return end;
  }
  update(player,state,dt,motion,reduced,dead){
    if(!this.sampler&&!this.connect())return false;
    this.sampler.update(player,state,dt,motion,reduced,dead);
    const {nodes,rig}=this.sampler, p=this.samples;
    const {hip,gun,arms,legs,gunLength}=this.target;
    for(const key of Object.keys(p))p[key].setFromMatrixPosition(nodes[key].matrixWorld);
    const torso=hip;
    nodes.chest.getWorldQuaternion(this.torsoRotation).multiply(this.inverseChest);
    torso.quaternion.copy(this.torsoRotation);
    const shift=p.hips.sub(this.hipRest);
    torso.position.set(bounded(shift.x,.18),.86+Math.max(-.72,shift.y),bounded(shift.z,.28))
      .sub(this.direction.set(0,.86,0).applyQuaternion(torso.quaternion));
    for(let i=0;i<2;i++){
      const suffix=i?'R':'L';
      const hand=this.chain(arms[i],p['shoulder'+suffix],p['elbow'+suffix],p['hand'+suffix],torso);
      hand.quaternion.copy(arms[i].groups[1].quaternion);
      if(i){
        nodes.grip.getWorldQuaternion(gun.quaternion);
        gun.position.copy(hand.position).add(this.direction.set(.012,.023,-.018).applyQuaternion(gun.quaternion));
      }
      const foot=this.chain(legs[i],p['hip'+suffix],p['knee'+suffix],p['ankle'+suffix],torso);
      this.direction.subVectors(p['toe'+suffix],p['ankle'+suffix]).normalize();
      foot.quaternion.setFromUnitVectors(this.forward,this.direction);
    }
    const ankleFloor=Math.min(legs[0].groups[2].position.y,legs[1].groups[2].position.y);
    // Keep the stance close to the deck. The actor's authoritative jump height stays untouched.
    const floorCorrection=!dead && player.y<.07?bounded(.09-ankleFloor,.18):0;
    for(const group of this.floorMeshes)group.position.y+=floorCorrection;
    gun.visible=!dead&&!hidesOperatorWeapon(rig.kind);
    gun.scale.z=gunLength*(['carbine','fragment','smg','assault','marksman','heavy'].includes(player.weaponId)?1:.69);
    return true;
  }
  dispose(){this.sampler?.dispose();}
}
