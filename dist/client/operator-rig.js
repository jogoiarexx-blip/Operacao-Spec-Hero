// Positions from the source rig guide the target's joint directions.
// Each target keeps its own attachment points and segment lengths.
import { createOperatorSampler, hidesOperatorWeapon, OPERATOR_GESTURES } from './iris-model.js?v=cp09';
import { isAirborne } from './world.js?v=cp09';

export const OPERATOR_JOINTS = Object.freeze({
  hips:'Bone_001', chest:'Bone_003', head:'Bone_016',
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
    this.headRotation=new T.Quaternion();
    this.inverseHead=this.sampler.nodes.head.getWorldQuaternion(new T.Quaternion()).invert();
    this.gripOffset=new T.Vector3();
    this.gripTarget=new T.Vector3();
    this.axis=new T.Vector3();
    this.elbow=new T.Vector3();
    this.floor=0;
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
  supportHand(chain,target){
    const [upper,lower,hand]=chain.groups,[first,second]=chain.lengths;
    this.axis.subVectors(target,upper.position);
    const distance=Math.max(Math.abs(first-second)+.001,Math.min(this.axis.length(),first+second-.001));
    if(this.axis.lengthSq()<1e-8)return;
    this.axis.normalize();
    const along=(first*first-second*second+distance*distance)/(2*distance);
    this.elbow.subVectors(lower.position,upper.position);
    this.elbow.addScaledVector(this.axis,-this.elbow.dot(this.axis)).normalize();
    lower.position.copy(upper.position).addScaledVector(this.axis,along)
      .addScaledVector(this.elbow,Math.sqrt(Math.max(0,first*first-along*along)));
    hand.position.copy(upper.position).addScaledVector(this.axis,distance);
    upper.quaternion.setFromUnitVectors(this.down,this.direction.subVectors(lower.position,upper.position).normalize());
    lower.quaternion.setFromUnitVectors(this.down,this.direction.subVectors(hand.position,lower.position).normalize());
    hand.quaternion.copy(lower.quaternion);
  }
  update(player,state,dt,motion,reduced,dead){
    if(!this.sampler&&!this.connect())return false;
    this.sampler.update(player,state,dt,motion,reduced,dead);
    const {nodes,rig}=this.sampler, p=this.samples;
    const {hip,head,gun,arms,legs,gunLength}=this.target;
    const profile=OPERATOR_GESTURES[player.hero]||OPERATOR_GESTURES.risco;
    for(const key of Object.keys(p))p[key].setFromMatrixPosition(nodes[key].matrixWorld);
    const torso=hip;
    nodes.chest.getWorldQuaternion(this.torsoRotation).multiply(this.inverseChest);
    torso.quaternion.copy(this.torsoRotation);
    if(!dead)torso.rotateX((player.sprintBlend||0)*profile.lean);
    nodes.head.getWorldQuaternion(this.headRotation).multiply(this.inverseHead);
    head.quaternion.copy(torso.quaternion).invert().multiply(this.headRotation);
    const shift=p.hips.sub(this.hipRest);
    torso.position.set(bounded(shift.x,.18),.86+Math.max(-.72,shift.y),bounded(shift.z,.28))
      .sub(this.direction.set(0,.86,0).applyQuaternion(torso.quaternion));
    for(let i=0;i<2;i++){
      const suffix=i?'R':'L';
      const hand=this.chain(arms[i],p['shoulder'+suffix],p['elbow'+suffix],p['hand'+suffix],torso);
      hand.quaternion.copy(arms[i].groups[1].quaternion);
      if(i){
        nodes.grip.getWorldQuaternion(gun.quaternion);
        this.gripOffset.subVectors(p.grip,p.handR);
        if(this.gripOffset.lengthSq()>.13**2)this.gripOffset.setLength(.13);
        gun.position.copy(hand.position).add(this.gripOffset);
        gun.rotateX(bounded(player.pitch||0,1)*.55);
      }
      const foot=this.chain(legs[i],p['hip'+suffix],p['knee'+suffix],p['ankle'+suffix],torso);
      this.direction.subVectors(p['toe'+suffix],p['ankle'+suffix]).normalize();
      foot.quaternion.setFromUnitVectors(this.forward,this.direction);
    }
    if(!dead&&['aim','fire'].includes(rig.kind)){
      this.gripTarget.subVectors(p.handL,p.handR).add(arms[1].groups[2].position);
      this.supportHand(arms[0],this.gripTarget);
    }
    const ankleFloor=Math.min(legs[0].groups[2].position.y,legs[1].groups[2].position.y);
    const supported=!dead&&!isAirborne(player,.09)&&player.moveMode!=='vault';
    const correction=supported?bounded(.09-ankleFloor,.17):0;
    this.floor=dead||!supported?0:this.floor+(correction-this.floor)*(1-Math.exp(-dt*20));
    for(const group of this.floorMeshes)group.position.y+=this.floor;
    gun.visible=!dead&&!hidesOperatorWeapon(rig.kind);
    gun.scale.z=gunLength*(['carbine','fragment','smg','assault','marksman','heavy'].includes(player.weaponId)?1:.69);
    return true;
  }
  dispose(){this.sampler?.dispose();}
}
