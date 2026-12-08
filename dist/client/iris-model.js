import { weaponOf, isAirborne } from './world.js?v=cp09';

// Iris: original Meshy GLB, loaded once. Visual-only animation; simulation stays authoritative.
const LOOPS = new Set(['idle','walk','run','backpedal','left','right','aim','showcase']);
const MOVEMENT = new Set(['walk','run','backpedal','left','right']);
const UPPER_ACTIONS = new Set(['aim','fire','reload','hit','equip','inspect']);
const LOWER_JOINTS=['hips','thighL','thighR','shinL','shinR','footL','footR'];
export const OPERATOR_GESTURES=Object.freeze({
  duna:Object.freeze({skills:['ring','dash'],idle:.68,weight:1.15,lean:.07}),
  risco:Object.freeze({skills:['dash','ring'],idle:1.17,weight:.82,lean:.095}),
  iris:Object.freeze({skills:['heal','ring'],idle:.94,weight:.85,lean:.045}),
  nexo:Object.freeze({skills:['heal','dash'],idle:1.04,weight:.92,lean:.055})
});
const gestureFor=id=>Object.hasOwn(OPERATOR_GESTURES,id)?OPERATOR_GESTURES[id]:OPERATOR_GESTURES.risco;
export const OPERATOR_MOTIONS=Object.freeze({
  crouch:'Agachamento',slide:'Deslize',vault:'Transposição',equip:'Troca de arma',inspect:'Inspeção de arma',dash:'Arrancada'
});
const UNARMED = new Set(['heal','ring','surge','plant','defuse','interact','death','showcase']);
export const IRIS_MOTIONS = Object.freeze({
  idle:'Repouso', walk:'Caminhada', run:'Corrida', backpedal:'Recuo', left:'Passo lateral esquerdo',
  right:'Passo lateral direito', aim:'Mira', jump:'Salto', land:'Aterrissagem', fire:'Disparo',
  reload:'Recarga', heal:'Elo vital', ring:'Anel de fluxo', surge:'Maré vital', plant:'Instalar Núcleo',
  defuse:'Neutralizar Núcleo', interact:'Interagir', hit:'Impacto', death:'Eliminação', showcase:'Apresentação'
});
export function chooseOperatorAction({dead=false,airborne=false,land=false,cast='',reload=false,
  interact=false,fire=false,hit=false,equip=false,inspect=false,aim=false,speed=0,forward=0,side=0}={}){
  if(dead)return 'death';
  if(airborne)return 'jump';
  if(cast)return cast;
  if(reload)return 'reload';
  if(interact)return typeof interact==='string'?interact:'interact';
  if(fire)return 'fire';
  if(hit)return 'hit';
  if(land)return 'land';
  if(equip)return 'equip';
  if(inspect)return 'inspect';
  if(speed>.25){
    if(Math.abs(side)>Math.abs(forward)*1.1)return side>0?'right':'left';
    if(forward<-.28)return 'backpedal';
    return speed>4.05?'run':'walk';
  }
  return aim?'aim':'idle';
}

export const chooseIrisAction=chooseOperatorAction;

// Visual-only skeletal pose layer in character axes. Applied after the base clip,
// restored before the next mixer step so offsets cannot accumulate.
export function locomotionPose({dead=false,moveMode='normal',crouchAmount=0,sprintBlend=0,vaultLeft=0,side=0,speed=0,aim=false,airborne=false,stair=0,pitch=0,turn=0,kind='',phase=0,hero}={}){
  const crouch=dead?0:clamp(crouchAmount);
  const slide=dead?0:moveMode==='slide'?1:0;
  const vault=dead?0:moveMode==='vault'?Math.sin(Math.PI*clamp(vaultLeft/.68)):0;
  const run=dead||airborne?0:clamp(sprintBlend)*(1-crouch);
  const lean=dead||airborne?0:clamp(side/5.5,-1,1)*.075*(aim?.35:1);
  stair=dead||airborne?0:clamp(stair,-1,1)*clamp(speed/2);
  const lift=Math.max(0,stair), descent=Math.max(0,-stair);
  const inspect=!dead&&kind==='inspect'?Math.sin(Math.PI*clamp(phase)):0;
  const equip=!dead&&kind==='equip'?Math.sin(Math.PI*clamp(phase)):0;
  const look=dead?0:clamp(pitch,-1.05,1.05)*(kind==='inspect'?.38:.72);
  const aimLift=kind==='aim'||kind==='fire'?look*.25:0;
  const weight=gestureFor(hero).weight;
  return {
    hips:[-.065*crouch+.05*run,0,lean*.35],
    spine:[.16*crouch+.11*run-.12*slide+.15*vault+.11*lift-.07*descent,0,lean*.65],
    chest:[-.075*crouch+.045*run+.13*vault+.09*equip,inspect*.23,lean*.4+inspect*.06],
    neck:[look*.52-inspect*.16,dead?0:clamp(turn,-.38,.38)*.55+inspect*.11,0],
    head:[look*.48-inspect*.09,dead?0:clamp(turn,-.38,.38)*.45,0],
    thighL:[.22*crouch+.25*slide+.30*vault+.13*lift+.06*descent,0,0],
    thighR:[.22*crouch+.43*slide+.20*vault+.13*lift+.06*descent,0,0],
    shinL:[-.32*crouch-.16*slide-.30*vault-.18*lift-.11*descent,0,0],
    shinR:[-.32*crouch-.30*slide-.24*vault-.18*lift-.11*descent,0,0],
    footL:[.10*crouch+.08*slide,0,0],
    footR:[.10*crouch+.08*slide,0,0],
    upperArmL:[-.11*run-.14*slide+.22*vault-.34*equip*weight+aimLift,-inspect*.12,inspect*.18],
    upperArmR:[-.11*run-.14*slide+.22*vault-.42*equip*weight+aimLift,inspect*.23,-inspect*.27],
    forearmL:[inspect*.30,0,0],
    forearmR:[inspect*.39,0,-inspect*.08]
  };
}
export function locomotionAction(input){
  if(input.dead)return 'death';
  if(input.moveMode==='vault')return 'jump';
  if(input.moveMode==='slide'&&!input.cast&&!input.reload&&!input.fire)return 'aim';
  const action=chooseOperatorAction(input);
  return input.aim&&MOVEMENT.has(action)?'aim':action;
}
function clearLocomotion(v){
  if(!v.locomotion)return;
  for(const entry of v.locomotion.values())if(entry.applied){entry.bone.quaternion.copy(entry.base);entry.applied=false;}
}
function applyLocomotion(v,input){
  if(input.dead)return;
  const offsets=locomotionPose(input);
  const th=T();
  if(!v.locomotion){
    const parts=v.parts||resolvePose(v.model);
    v.locomotion=new Map(Object.entries(parts).filter(([name])=>Object.hasOwn(offsets,name)).map(([name,p])=>
      [name,{bone:p.bone,base:p.bone.quaternion.clone(),inverse:p.inverse.clone(),axis:p.inverse.clone().invert(),applied:false}]));
    v.locomotionDelta=new th.Quaternion();v.locomotionEuler=new th.Euler(0,0,0,'XYZ');
  }
  for(const [name,entry] of v.locomotion){
    const [x,y,z]=offsets[name];
    if(Math.abs(x)+Math.abs(y)+Math.abs(z)<.0001)continue;
    entry.base.copy(entry.bone.quaternion);
    v.locomotionEuler.set(x,y,z,'XYZ');
    v.locomotionDelta.setFromEuler(v.locomotionEuler).premultiply(entry.inverse).multiply(entry.axis);
    entry.bone.quaternion.multiply(v.locomotionDelta).normalize();entry.applied=true;
  }
}


export function clipKind(name){
  const s=String(name||'').toLowerCase().replace(/[^a-z0-9]+/g,' ');
  const rules=[['death',/death|dying|dead|defeat/],['surge',/ultimate|surge|super/],['heal',/heal|support/],
    ['ring',/ring|cast|spell|ability|skill/],['equip',/weapon swap|weapon switch|\bequip\b|holster/],['inspect',/inspect|weapon check/],['reload',/reload/],['fire',/shoot|fire|attack/],
    ['defuse',/defuse|disarm/],['plant',/plant/],['interact',/interact|pickup/],
    ['hit',/hitreact|hit react|^hit$|damage|hurt/],['jump',/jump|airborne|leap/],['land',/land/],
    ['backpedal',/backpedal|backward/],['left',/strafe ?left/],['right',/strafe ?right/],
    ['run',/run|sprint|jog/],['walk',/walk|strafe/],['aim',/aim|ads/],['showcase',/showcase/],['idle',/idle|breath|stand|rest/]];
  return rules.find(([,r])=>r.test(s))?.[0]||null;
}

export function skinWeights(point,segments){
    const [x,y,z]=point;
    const candidates=segments.map((s,i)=>{
      const [ax,ay,az]=s.a,[bx,by,bz]=s.b;
      const dx=bx-ax,dy=by-ay,dz=bz-az,l=dx*dx+dy*dy+dz*dz;
      const t=l?Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy+(z-az)*dz)/l)):0;
      const d=(x-ax-t*dx)**2+(y-ay-t*dy)**2+(z-az-t*dz)**2;
      let factor=1;
      if(s.side&&x*s.side<-.035)factor=.035;
      if(s.region==='leg'&&y>1.04)factor*=.04;
      if(s.region==='arm'&&y<.77)factor*=.025;
      if(s.region==='head'&&y<1.38)factor*=.035;
      if(s.region==='core'&&y<.69)factor*=.035;
      if(s.region==='arm'&&Math.abs(x)<.12)factor*=.08;
      return {i,w:factor/(d+.0016)**2};
    }).sort((a,b)=>b.w-a.w).slice(0,4);
    const total=candidates.reduce((s,c)=>s+c.w,0)||1;
    return {indices:candidates.map(c=>c.i),weights:candidates.map(c=>c.w/total)};
  }

const HEIGHT=1.78;
const MODEL='assets/iris-runtime/iris.gltf';
const ORIGINAL_MODEL='assets/iris.glb';
const NEXO='assets/nexo/nexo.gltf?v=nexo01';
const MOTION='assets/iris-motion.glb?v=iris-motion01';
const MOUNT='IrisWeaponMount';
const wristBone='Bone_024';
const T=()=>window.THREE;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
let motionAsset=null, motionLoading=null;
const templates=new Map(), loading=new Map();
const modelSources=new Map([
  ['iris',{url:MODEL,legacy:ORIGINAL_MODEL,shared:true}],
  ['nexo',{url:NEXO}]
]);
export const hasOperatorModel=id=>modelSources.has(id);
export function registerOperatorModel(id,url){
  if(typeof id!=='string'||!/^[-a-z0-9]+$/i.test(id)||typeof url!=='string'||!url.trim()||modelSources.has(id))return false;
  modelSources.set(id,{url});
  return true;
}
const warn=(e)=>console.warn('[Modelo de operador]',e);
const partNames={
  hips:['hips','hip','pelvis','rootpelvis'],spine:['spine','spine01','spine1','lowerback'],chest:['chest','upperchest','spine2','spine02','spine3','spine03','thorax'],
  neck:['neck','neck01','neck1'],head:['head','head01','head1'],
  upperArmL:['leftarm','leftupperarm','upperarml','arml','lupperarm','larm','leftshoulderarm'],
  upperArmR:['rightarm','rightupperarm','upperarmr','armr','rupperarm','rarm','rightshoulderarm'],
  forearmL:['leftforearm','leftlowerarm','forearml','lowerarml','lforearm','llowerarm'],
  forearmR:['rightforearm','rightlowerarm','forearmr','lowerarmr','rforearm','rlowerarm'],
  handL:['lefthand','handl','lhand','leftwrist','wristl'],handR:['righthand','handr','rhand','rightwrist','wristr'],
  thighL:['leftupleg','leftthigh','leftupperleg','thighl','upperlegl','lthigh','lupleg'],
  thighR:['rightupleg','rightthigh','rightupperleg','thighr','upperlegr','rthigh','rupleg'],
  shinL:['leftleg','leftlowerleg','leftcalf','calfl','shinl','lowerlegl','lcalf','lshin'],
  shinR:['rightleg','rightlowerleg','rightcalf','calfr','shinr','lowerlegr','rcalf','rshin'],
  footL:['leftfoot','footl','lfoot','leftankle','anklel'],footR:['rightfoot','footr','rfoot','rightankle','ankler']
};
const cleanName=name=>String(name).toLowerCase()
  .replace(/^(?:(?:mixamorig\d*|armature|bip001|bip01|ccbase|rigify|iris|rig|def|bone)[ ._:-]+)+/,'')
  .replace(/[^a-z0-9]/g,'').replace(/^(?:mixamorig\d*|bip001|bip01|ccbase)/,'');
function resolveBones(root){
  const all=[];root.traverse(o=>{if(o.isBone||/^Bone_\d{3}$/.test(o.name))all.push(o);});
  const result={};
  const named=Object.fromEntries(all.map(b=>[b.name,b]));
  if(named.Bone_024 && named.Bone_019 && named.Bone_013 && named.Bone_008){
    const meshRig={hips:1,spine:5,chest:3,neck:17,head:16,upperArmL:21,forearmL:20,handL:19,
      upperArmR:26,forearmR:25,handR:24,thighL:10,shinL:9,footL:8,thighR:15,shinR:14,footR:13};
    return Object.fromEntries(Object.entries(meshRig).flatMap(([part,index])=>{
      const bone=named['Bone_'+String(index).padStart(3,'0')];
      return bone?[[part,bone]]:[];
    }));
  }
  for(const [key,aliases] of Object.entries(partNames)){
    const direct=all.find(b=>cleanName(b.name)===cleanName(key));
    const exact=all.find(b=>aliases.includes(cleanName(b.name)));
    const suffix=all.find(b=>aliases.some(a=>a.length>5&&cleanName(b.name).endsWith(a)));
    if(direct||exact||suffix)result[key]=direct||exact||suffix;
  }
  return result;
}
function normalize(scene){
  const th=T(), root=new th.Group(), pivot=new th.Group();
  // glTF character assets generally face +Z; the game's forward direction is -Z.
  pivot.rotation.y=Math.PI;root.add(pivot);pivot.add(scene);root.updateMatrixWorld(true);
  const box=new th.Box3().setFromObject(pivot), size=box.getSize(new th.Vector3()),center=box.getCenter(new th.Vector3());
  if(!Number.isFinite(size.y)||size.y<.001)throw Error('Modelo sem dimensões válidas');
  const scale=HEIGHT/size.y;pivot.scale.setScalar(scale);
  pivot.position.set(-center.x*scale,-box.min.y*scale,-center.z*scale);
  root.updateMatrixWorld(true);return root;
}
function materialForSkin(material,cache){
  if(Array.isArray(material))return material.map(m=>materialForSkin(m,cache));
  if(!cache.has(material)){const m=material.clone();m.skinning=true;m.needsUpdate=true;cache.set(material,m);}
  return cache.get(material);
}
// The GLB may be a static humanoid. Generate a modest full-body skin from its
// normalized rest mesh, not from the old block avatar. Geometry/textures are kept.
// This automatic bind is a fallback; artist-authored skin/animation always wins.
function autoSkin(root){
  const th=T(), baked=[], min=new th.Vector3(Infinity,Infinity,Infinity), max=new th.Vector3(-Infinity,-Infinity,-Infinity);
  let upperReach=0, lowerReach=0, count=0;
  root.updateMatrixWorld(true);
  root.traverse(o=>{
    if(!o.isMesh||!o.geometry?.attributes?.position)return;
    const geometry=o.geometry.clone();geometry.applyMatrix4(o.matrixWorld);geometry.computeBoundingBox();
    min.min(geometry.boundingBox.min);max.max(geometry.boundingBox.max);
    const pos=geometry.attributes.position;
    for(let i=0;i<pos.count;i+=Math.max(1,Math.floor(pos.count/16000))){
      const y=pos.getY(i),x=Math.abs(pos.getX(i));count++;
      if(y>1.18&&y<1.45)upperReach=Math.max(upperReach,x);
      if(y>.86&&y<1.15)lowerReach=Math.max(lowerReach,x);
    }
    baked.push({geometry,material:o.material});
  });
  if(!baked.length||count<30||max.x-min.x>2.9||max.x-min.x<.24){
    for(const m of baked)m.geometry.dispose();return null;
  }
  const spread=upperReach>.46&&upperReach>lowerReach*1.12;
  const reach=clamp(Math.max(upperReach,lowerReach),.34,.81);
  const joints=[],segments=[],bones=[], rig=new th.Group();
  const add=(name,pos,parent,tip,region,side=0)=>{
    const b=new th.Bone();b.name='iris_'+name;
    const parentIndex=parent==null?-1:joints.findIndex(j=>j.name===parent);
    const v=new th.Vector3(...pos);
    if(parentIndex<0){b.position.copy(v);rig.add(b);}
    else{b.position.copy(v).sub(new th.Vector3(...joints[parentIndex].pos));bones[parentIndex].add(b);}
    joints.push({name,pos});bones.push(b);segments.push({a:pos,b:tip,region,side});return b;
  };
  add('hips',[0,.87,0],null,[0,1.03,0],'core');
  add('spine',[0,1.03,0],'hips',[0,1.24,0],'core');
  add('chest',[0,1.24,0],'spine',[0,1.45,0],'core');
  add('neck',[0,1.46,0],'chest',[0,1.56,0],'head');
  add('head',[0,1.56,0],'neck',[0,1.75,0],'head');
  for(const [suffix,side] of [['L',-1],['R',1]]){
    const shoulder=[side*.205,1.39,0],elbow=[side*(spread?reach*.64:Math.min(.34,reach*.76)),spread?1.34:1.14,0],wrist=[side*(spread?reach*.9:Math.min(.42,reach*.91)),spread?1.30:.94,0],finger=[side*(spread?reach:Math.min(.44,reach)),spread?1.28:.83,-.015];
    add('upperArm'+suffix,shoulder,'chest',elbow,'arm',side);
    add('forearm'+suffix,elbow,'upperArm'+suffix,wrist,'arm',side);
    add('hand'+suffix,wrist,'forearm'+suffix,finger,'arm',side);
    const hip=[side*.115,.87,0],knee=[side*.12,.46,-.015],ankle=[side*.125,.105,0];
    add('thigh'+suffix,hip,'hips',knee,'leg',side);
    add('shin'+suffix,knee,'thigh'+suffix,ankle,'leg',side);
    add('foot'+suffix,ankle,'shin'+suffix,[side*.125,.045,-.15],'leg',side);
  }
  rig.updateMatrixWorld(true);
  const skeleton=new th.Skeleton(bones),cache=new Map();
  for(const {geometry,material} of baked){
    const pos=geometry.attributes.position,indices=new Uint16Array(pos.count*4),weights=new Float32Array(pos.count*4);
    for(let i=0;i<pos.count;i++){
      const result=skinWeights([pos.getX(i),pos.getY(i),pos.getZ(i)],segments);
      for(let j=0;j<4;j++){indices[i*4+j]=result.indices[j]||0;weights[i*4+j]=result.weights[j]||0;}
    }
    geometry.setAttribute('skinIndex',new th.Uint16BufferAttribute(indices,4));
    geometry.setAttribute('skinWeight',new th.Float32BufferAttribute(weights,4));
    const mesh=new th.SkinnedMesh(geometry,materialForSkin(material,cache));
    mesh.frustumCulled=false;rig.add(mesh);rig.updateMatrixWorld(true);mesh.bind(skeleton,mesh.matrixWorld);
  }
  return rig;
}
function stripRootMotion(clip){
  const th=T();
  // The gameplay simulation owns position. Do not let embedded clips translate the avatar.
  const tracks=clip.tracks.filter(track=>{
    if(!/\.position$/.test(track.name))return true;
    const node=track.name.split('.position')[0];
    return !/hips|pelvis|root|armature|scene/i.test(node);
  });
  return new th.AnimationClip(clip.name,clip.duration,tracks);
}
function loadIrisMotion(){
  const th=T();
  if(!th?.GLTFLoader)return Promise.resolve(null);
  motionLoading ||= new th.GLTFLoader().loadAsync(window.__SPEC_IRIS_MOTION_GLTF__||new URL(MOTION,document.baseURI).href)
    .then(asset=>{motionAsset=asset;return asset;})
    .catch(error=>{warn(error);return null;});
  return motionLoading;
}

export function preloadIris(){return preloadOperatorModel('iris');}
export function preloadOperatorModel(id){
  if(!hasOperatorModel(id))return Promise.resolve(null);
  if(loading.has(id))return loading.get(id);
  const th=T();if(!th?.GLTFLoader||!th?.SkeletonUtils)return Promise.resolve(null);
  const loader=new th.GLTFLoader(), source=modelSources.get(id), iris=source.shared;
  const url=iris?window.__SPEC_IRIS_GLB__:id==='nexo'?window.__SPEC_NEXO_GLTF__:null;
  let resource=loader.loadAsync(url||new URL(source.url,document.baseURI).href);
  if(iris)resource=resource.then(asset=>{
    let maps=false;
    asset.scene.traverse(o=>{
      if(o.isSkinnedMesh&&o.material?.map&&o.material.normalMap&&o.material.metalnessMap)maps=true;
    });
    if(!maps)throw new Error('Texturas da Íris indisponíveis');
    return asset;
  }).catch(error=>{
    if(url)throw error;
    return loader.loadAsync(new URL(source.legacy,document.baseURI).href);
  });
  const request=Promise.all([resource,iris?loadIrisMotion():null]).then(([gltf,motion])=>{
    let root=normalize(gltf.scene),skinned=false;
    root.traverse(o=>{if(o.isSkinnedMesh)skinned=true;});
    const clips=(gltf.animations||[]).map(stripRootMotion);
    const wrist=root.getObjectByName(wristBone);
    if(skinned && motion && wrist && root.getObjectByName('SmartRigArmature')){
      if(!root.getObjectByName(MOUNT)){const mount=new th.Object3D();mount.name=MOUNT;wrist.add(mount);}
      clips.push(...motion.animations);
    }
    let binding=skinned?'original-rig':'model-motion';
    if(!skinned&&!clips.length){
      const rig=autoSkin(root);
      if(rig){root=rig;binding='automatic-rig';}
    }
    const bones=resolveBones(root);
    const playable=clips.some(clip=>['idle','aim','walk','showcase'].includes(clipKind(clip.name)));
    if(!playable&&(!bones.upperArmL||!bones.upperArmR||!bones.forearmL||!bones.forearmR))
      throw new Error('Modelo sem clipe de repouso ou rig de braços reconhecível.');
    root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;o.frustumCulled=!o.isSkinnedMesh;}});
    const template={root,clips,binding};
    templates.set(id,template);return template;
  }).catch(e=>{warn(e);return null;});
  loading.set(id,request);
  return request;
}

function resolvePose(root){
  const th=T(),found=resolveBones(root),parts={};
  root.updateMatrixWorld(true);
  const rootWorld=root.getWorldQuaternion(new th.Quaternion()).invert();
  for(const [key,bone] of Object.entries(found)){
    const world=bone.getWorldQuaternion(new th.Quaternion());
    // Convert a rotation in character axes into this bone's bind-pose axes.
    const inverse=rootWorld.clone().multiply(world).invert();
    const childKey=key==='upperArmL'?'forearmL':key==='upperArmR'?'forearmR':null;
    let lower=0,sideSign=0;
    if(childKey&&found[childKey]){
      const d=found[childKey].getWorldPosition(new th.Vector3()).sub(bone.getWorldPosition(new th.Vector3())).applyQuaternion(rootWorld).normalize();
      sideSign=Math.sign(d.x)||Math.sign(bone.getWorldPosition(new th.Vector3()).x)||1;
      lower=-sideSign*Math.max(0,Math.atan2(Math.abs(d.x),Math.max(.001,-d.y))-.19);
    }
    parts[key]={bone,rest:bone.quaternion.clone(),restPosition:bone.position.clone(),inverse,lower,sideSign};
  }
  return parts;
}
function makeWeapon(){
  const th=T(),g=new th.Group();
  const dark=new th.MeshStandardMaterial({color:0x29323e,metalness:.52,roughness:.38});
  const trim=new th.MeshStandardMaterial({color:0xa894cf,metalness:.35,roughness:.46});
  const add=(x,y,z,w,h,d,m)=>{const o=new th.Mesh(new th.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.castShadow=true;g.add(o);};
  add(0,0,-.19,.12,.14,.39,dark);add(0,.045,-.21,.115,.055,.34,trim);
  add(0,.015,-.48,.057,.065,.25,dark);add(0,-.09,-.10,.07,.14,.09,dark);
  add(0,.02,.07,.105,.095,.15,dark);add(0,.085,-.12,.075,.05,.095,trim);
  return g;
}
const separatedClips=new WeakMap();
function separateClip(clip,lowerNames,lower){
  let cache=separatedClips.get(clip);
  if(!cache){cache=new Map();separatedClips.set(clip,cache);}
  const key=(lower?'legs:':'arms:')+Array.from(lowerNames).sort().join('|');
  if(!cache.has(key)){
    const tracks=clip.tracks.filter(track=>lowerNames.has(T().PropertyBinding.parseTrackName(track.name).nodeName)===lower);
    cache.set(key,tracks.length?new (T().AnimationClip)(clip.name+key,clip.duration,tracks):null);
  }
  return cache.get(key);
}
function animationState(model,clips){
  const th=T(),mixer=new th.AnimationMixer(model), actions={}, upper={}, lower={},parts=resolvePose(model);
  const lowerNames=new Set(LOWER_JOINTS.flatMap(name=>parts[name]?[parts[name].bone.name]:[]));
  for(const name of ['footL','footR'])parts[name]?.bone.traverse(node=>lowerNames.add(node.name));
  for(const clip of clips){
    const kind=clipKind(clip.name);
    if(!kind||actions[kind])continue;
    actions[kind]=mixer.clipAction(clip);
    const layered=UPPER_ACTIONS.has(kind)?upper:MOVEMENT.has(kind)?lower:null;
    if(layered&&lowerNames.size){
      const split=separateClip(clip,lowerNames,layered===lower);
      if(split)layered[kind]=mixer.clipAction(split);
    }
  }
  // Missing actions inherit a known relaxed pose before procedural offsets are applied.
  const rest=actions.idle||actions.aim||actions.showcase||actions.walk;
  if(rest&&!actions.idle)actions.idle=mixer.clipAction(rest.getClip().clone());
  if(actions.jump)actions.dash=mixer.clipAction(actions.jump.getClip().clone());
  if(rest)for(const kind of ['equip','inspect']){
    if(actions[kind])continue;
    const clip=(actions.aim||rest).getClip();
    actions[kind]=mixer.clipAction(clip.clone());
    if(lowerNames.size){
      const split=separateClip(clip,lowerNames,false);
      if(split)upper[kind]=mixer.clipAction(split.clone());
    }
  }
  return {model,mixer,actions,upper,lower,parts,kind:null,action:null,stride:null,time:0,gait:0,speed:0,castLeft:0,cast:'',last:null};
}
function makeInstance(template,ally=true,preview=false){
  const th=T(),root=new th.Group(),model=th.SkeletonUtils.clone(template.root);root.add(model);
  const animation=animationState(model,template.clips);
  const weapon=makeWeapon();root.add(weapon);weapon.visible=false;
  let marker=null;
  if(!preview){
    marker=new th.Group();const mat=new th.MeshBasicMaterial({color:ally?0xc8f557:0xff8d68});
    for(const z of [-.205,.205]){const m=new th.Mesh(new th.BoxGeometry(.18,.045,.025),mat);m.position.set(0,1.38,z);marker.add(m);}root.add(marker);
  }
  const instance={...animation,root,weapon,marker,mount:model.getObjectByName(MOUNT),preview,binding:template.binding};
  if(!animation.actions.idle)procedural(instance,'idle',.55,0,0,{},true);
  return instance;
}
function poseBone(part,x,y,z,alpha){
  if(!part)return;
  const th=T(),delta=new th.Quaternion().setFromEuler(new th.Euler(x,y,z,'XYZ'));
  delta.premultiply(part.inverse).multiply(part.inverse.clone().invert());
  const target=part.rest.clone().multiply(delta);
  part.bone.quaternion.slerp(target,alpha);
  part.bone.position.lerp(part.restPosition,alpha);
}
function procedural(v,kind,dt,speed,clock,input,reduced){
  const alpha=1-Math.exp(-dt*14),walk=clamp(speed/4.7),phase=v.gait;
  const move=MOVEMENT.has(kind)||walk>.12;
  const stride=Math.sin(phase)*walk*(kind==='run'?.68:.53)*(input.forward<-.28?-1:1);
  const lateral=clamp(input.side/5.5||0,-1,1)*.23;
  const aim=['aim','fire','reload','equip','inspect','interact','plant','defuse'].includes(kind);
  const cast=['heal','ring','surge'].includes(kind);
  const bounce=reduced?0:Math.sin(clock*2.3*gestureFor(input.hero).idle)*.012+Math.abs(Math.sin(phase))*walk*.035;
  const posture=kind==='jump'?.14:move?.07:0;
  const pose=(key,x=0,y=0,z=0)=>poseBone(v.parts[key],x,y,z,alpha);
  pose('hips',posture,0,Math.sin(phase)*walk*.025);
  pose('spine',-posture*.5,Math.sin(phase)*walk*.055,0);
  pose('chest',aim?-.06:cast?-.10:0,-Math.sin(phase)*walk*.075,0);
  pose('neck');pose('head');
  for(const [side,defaultSign] of [['L',-1],['R',1]]){
    const arm=v.parts['upperArm'+side],sign=arm?.sideSign||defaultSign,wave=stride*sign,lower=arm?.lower||0;
    let upper=move?-wave*.7:.14,fore=.26+Math.max(0,wave)*.25,spread=lower;
    if(aim){upper=kind==='reload'?.64:1.03;fore=kind==='reload'?.98:.63;spread+=sign*.12;if(kind==='fire')upper-=.16*Math.max(0,1-v.time*7);}
    if(cast){
      const pulse=Math.sin(Math.min(1,v.time/.45)*Math.PI*.5);
      upper=(kind==='heal'?(side==='R'?1.26:.65):kind==='surge'?1.12:.75)*pulse;
      fore=(kind==='heal'?.42:.72)*pulse;
      spread+=sign*(kind==='surge'?.80:.36)*pulse;
    }
    if(kind==='hit'){upper+=.18*Math.exp(-v.time*7);spread+=sign*.18*Math.exp(-v.time*7);}
    pose('upperArm'+side,upper,0,spread);
    pose('forearm'+side,fore,0,0);pose('hand'+side,-fore*.16,0,0);
    pose('thigh'+side,kind==='jump'?(side==='L'?.35:.62):wave,0,lateral*(.5+Math.sin(phase)*sign*.5));
    pose('shin'+side,kind==='jump'?.55:-Math.max(0,-wave)*1.05,0,0);
    pose('foot'+side,kind==='jump'?-.18:Math.max(0,-wave)*.28,0,0);
  }
  const dead=kind==='death',tilt=dead?Math.PI*.5*Math.min(1,v.time/.52):0;
  // Static-model fallback still has grounded breathing, stride and skill anticipation.
  const rigid=Object.keys(v.parts).length===0;
  const modelY=dead?.22*Math.min(1,v.time/.5):bounce;
  v.model.position.y+=(modelY-v.model.position.y)*alpha;
  v.model.rotation.x+=(tilt+(rigid?(move?.045:cast?-.08:0):0)-v.model.rotation.x)*alpha;
  v.model.rotation.z+=((rigid&&!reduced?Math.sin(phase)*walk*.045:0)-v.model.rotation.z)*alpha;
}
function setStride(v,next,blend){
  if(next===v.stride)return;
  const previous=v.stride;
  if(next){
    next.reset().setLoop(T().LoopRepeat,Infinity).setEffectiveWeight(1);
    const source=previous||v.action;
    if(source)next.time=source.time/source.getClip().duration*next.getClip().duration;
    next.play();
    if(previous)previous.crossFadeTo(next,blend,false);
    else next.fadeIn(blend);
  }else previous?.fadeOut(blend);
  v.stride=next;
}
function groundModel(v,input,dt){
  if(v.cameraOnly)return;
  const {footL,footR}=v.parts;
  let shift=0;
  if(footL&&footR&&!input.airborne&&!input.dead&&input.moveMode!=='vault'){
    const min=Math.min(v.root.worldToLocal(footL.bone.getWorldPosition(v.floorPoint)).y,
      v.root.worldToLocal(footR.bone.getWorldPosition(v.floorPoint)).y);
    // Correct small sole penetrations without erasing lift or stepping up from the simulation.
    shift=clamp(.075-min,0,input.moveMode==='slide'?.045:.12);
  }
  v.floorShift+=(shift-v.floorShift)*(1-Math.exp(-dt*19));
  v.model.position.y+=v.floorShift;
}
function animate(v,input,dt,reduced=false){
  clearLocomotion(v);
  if(!v.cameraOnly){
    v.floorPoint ||= new (T().Vector3)();
    v.model.position.y-=(v.floorShift||0);
    v.floorShift ||= 0;
  }
  dt=clamp(dt||1/60,.001,.12);v.speed+=(clamp(input.speed||0,0,7)-v.speed)*(1-Math.exp(-dt*12));
  v.gait+=dt*(v.speed>4.05?10:7.8)*clamp(v.speed/2.8);v.clock=(v.clock||0)+dt;
  const kind=input.override||locomotionAction({...input,speed:v.speed});
  const travel=chooseOperatorAction({speed:v.speed,forward:input.forward,side:input.side});
  const walking=!input.airborne&&input.moveMode!=='slide'&&input.moveMode!=='vault'&&v.speed>.40;
  const lower=walking&&v.upper[kind]&&v.lower[travel];
  const fallback=v.cameraOnly||!Object.keys(v.parts).length?v.actions.idle:null;
  const next=(lower&&v.upper[kind])||v.actions[kind]||fallback||null;
  const blend=kind==='death'?.10:['fire','jump','land','hit'].includes(kind)?.085:.16;
  setStride(v,lower||null,blend);
  if(kind!==v.kind||next!==v.action){
    const old=v.action,changed=kind!==v.kind;
    const preserve=old&&(!changed||MOVEMENT.has(v.kind)&&MOVEMENT.has(kind));
    const phase=preserve?old.time/old.getClip().duration:0;
    v.kind=kind;
    if(changed)v.time=0;
    if(next&&next!==old){
      next.reset().setEffectiveWeight(1).setEffectiveTimeScale(1);
      next.time=phase*next.getClip().duration;
      const loop=LOOPS.has(kind)||kind==='interact'||!!lower&&kind==='aim';
      next.setLoop(loop?T().LoopRepeat:T().LoopOnce,loop?Infinity:1);
      next.clampWhenFinished=!loop;
      next.play();
      if(old)old.crossFadeTo(next,blend,false);
    }else if(!next)old?.fadeOut(blend);
    v.action=next;
  }
  if(input.retrigger&&kind==='fire'&&v.time>0){v.time=0;if(v.action)v.action.reset().setLoop(T().LoopOnce,1).play();}
  v.time+=dt;
  if(v.stride)v.stride.timeScale=clamp(v.speed/(travel==='run'?5:2.8),.55,1.55);
  if(v.action){
    if(kind==='idle')v.action.timeScale=gestureFor(input.hero).idle;
    if(kind==='dash')v.action.timeScale=2.2;
    if(MOVEMENT.has(kind))v.action.timeScale=clamp(v.speed/(kind==='run'?5:2.8),.65,1.45);
    if(kind==='reload' && input.reloadDuration>0){
      const length=v.action.getClip().duration;
      v.action.timeScale=length/input.reloadDuration;
      v.action.time=Math.max(0,length*(1-input.reloadLeft/input.reloadDuration)-dt*v.action.timeScale);
    }
    if((kind==='plant'||kind==='defuse') && Number.isFinite(input.progress)){
      v.action.paused=false;
      v.action.timeScale=0;
      v.action.time=input.progress*v.action.getClip().duration;
    }
    v.mixer.update(dt);
    v.model.position.y*=Math.exp(-dt*10);v.model.rotation.x*=Math.exp(-dt*10);v.model.rotation.z*=Math.exp(-dt*10);
  }else if(!v.cameraOnly){
    v.mixer.update(dt);
    procedural(v,kind,dt,v.speed,v.clock,input,reduced);
  }
  const phase=kind==='inspect'?(input.inspectPhase??v.time/1.4):v.time/.32;
  applyLocomotion(v,{...input,kind,phase});
  groundModel(v,input,dt);

  if(v.cameraOnly)return;
  // The separate prop follows the wrist; it never controls aim or collision.
  v.weapon.visible=!input.dead&&!UNARMED.has(kind)&&(!v.preview||['aim','fire','reload','equip','inspect'].includes(kind));
  if(v.marker)v.marker.visible=!input.dead;
  if(v.weapon.visible)v.weapon.scale.setScalar(input.longGun?.77:.54);
  if(v.weapon.visible && v.mount && v.action){
    // The keyed socket lives in model space. Convert back to the actor's local space after blending.
    v.root.updateMatrixWorld(true);
    v.root.worldToLocal(v.mount.getWorldPosition(v.weapon.position));
    v.root.getWorldQuaternion(v.weapon.quaternion).invert();
    v.mount.getWorldQuaternion(v.socketRotation ||= new (T().Quaternion)());
    v.weapon.quaternion.multiply(v.socketRotation);
    const pose=clamp(input.pitch||0,-1,1)*(UPPER_ACTIONS.has(kind)?.35:.15);
    v.weapon.rotateX(pose);
    if(kind==='inspect')v.weapon.rotateZ(.37*Math.sin(Math.PI*clamp(phase)));
  }else if(v.weapon.visible){
    const hand=v.parts.handR?.bone;
    v.root.updateMatrixWorld(true);
    const pos=hand?v.root.worldToLocal(hand.getWorldPosition(v.floorPoint)):v.floorPoint.set(.21,1.12,-.19);
    if(Number.isFinite(pos.y)){v.weapon.position.copy(pos);v.weapon.position.z-=.07;v.weapon.rotation.set(-(input.pitch||0)*.65,0,kind==='reload'?.22:0);}
  }
}
function disposeInstance(v){
  v.mixer.stopAllAction();v.mixer.uncacheRoot(v.model);
  const skeletons=new Set();v.model.traverse(o=>{if(o.skeleton)skeletons.add(o.skeleton);});
  for(const s of skeletons)s.boneTexture?.dispose();
  for(const group of [v.weapon,v.marker])group?.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
  if(v.root.parent)v.root.parent.remove(v.root);
}
export function attachOperatorModel(actor,ally,id){
  const template=templates.get(id);
  if(actor.userData.operatorModel)return actor.userData.operatorModel;
  if(!template){preloadOperatorModel(id);return null;}
  try{
    const v=makeInstance(template,ally);
    actor.add(v.root);
    for(const part of actor.userData.bodyParts)part.visible=false;
    actor.userData.operatorModel=v;return v;
  }catch(e){warn(e);actor.userData.operatorFailed=true;return null;}
}
export function tickOperatorModel(actor,p,state,dt,motion={},reduced=false,dead=false){
  if(actor.userData.operatorFailed)return false;
  const v=actor.userData.operatorModel;
  if(!v)return false;
  advanceOperator(v,p,state,dt,motion,reduced,dead);
  return true;
}
function advanceOperator(v,p,state,dt,motion,reduced,dead){
  const old=v.last,same=old?.round===state.round&&old.alive===p.alive;
  const airborne=isAirborne(p,.06)&&Math.abs(p.stair||0)<.1;
  if(!same){
    clearLocomotion(v);
    v.castLeft=0;v.cast='';v.landLeft=0;
    if(p.alive&&old){
      v.mixer.stopAllAction();v.action=null;v.stride=null;v.kind=null;v.speed=0;v.floorShift=0;
      v.model.position.set(0,0,0);v.model.rotation.set(0,v.cameraOnly?Math.PI:0,0);
    }
  }
  const profile=gestureFor(p.hero);
  if(same&&p.alive){
    for(const [index,field] of ['cd1','cd2'].entries()){
      if(p[field]>(old[field]||0)+.1){
        v.cast=profile.skills[index];v.castLeft={dash:.32,heal:.56,ring:.65}[v.cast];
      }
    }
    if(p.ultimateUsed&&!old.ultimateUsed){v.cast='surge';v.castLeft=.98;}
    if(old.airborne&&!airborne||p.landTick!==old.landTick&&state.tick-(p.landTick??-1000)<13)v.landLeft=.22;
  }
  const retrigger=!!same&&p.shotTick>=0&&p.shotTick!==old.shotTick;
  const yaw=p.yaw||0,delta=same?yaw-old.yaw:0;
  v.turn=(v.turn||0)+(clamp(Math.atan2(Math.sin(delta),Math.cos(delta))*2.2,-.38,.38)-(v.turn||0))*(1-Math.exp(-dt*15));
  v.last={round:state.round,alive:p.alive,airborne,cd1:p.cd1,cd2:p.cd2,ultimateUsed:p.ultimateUsed,shotTick:p.shotTick,landTick:p.landTick,yaw};
  v.castLeft=Math.max(0,v.castLeft-dt);
  v.landLeft=Math.max(0,(v.landLeft||0)-dt);
  const interaction=state.interact?.id===p.id?state.interact:null;
  const interact=interaction?.kind||(state.gate?.operator===p.id?'interact':'');
  const equipAge=state.tick-(p.equipTick??-1000),inspectAge=state.tick-(p.inspectTick??-1000);
  animate(v,{...motion,hero:p.hero,dead,retrigger,airborne,turn:reduced?0:v.turn,stair:reduced?0:p.stair,
    moveMode:p.moveMode,crouchAmount:p.crouchAmount||0,sprintBlend:p.sprintBlend||0,vaultLeft:p.vaultLeft||0,
    land:v.landLeft>0,cast:v.castLeft>0?v.cast:'',equip:equipAge>=0&&equipAge<18,
    inspect:inspectAge>=0&&inspectAge<84,inspectPhase:inspectAge/84,
    reload:p.reloadLeft>0,reloadLeft:p.reloadLeft,reloadDuration:weaponOf(p).reload,aim:motion.aim??!!p.aim,
    longGun:!['service','arc'].includes(p.weaponId),fire:state.tick-(p.shotTick??-1000)<11,hit:state.tick-(p.damageTick??-1000)<13,
    interact,progress:interaction?.progress,pitch:p.pitch||0},dt,reduced);
}
const samplerClips=new Map();
export function createOperatorSampler(joints){
  if(!motionAsset){loadIrisMotion();return null;}
  const th=T(),model=motionAsset.scene.clone(), nodes={};
  const names=new Set();
  for(const [key,name] of Object.entries(joints)){
    const joint=model.getObjectByName(name);
    if(!joint)return null;
    nodes[key]=joint;
    for(let current=joint;current;current=current.parent)names.add(current.name);
  }
  model.rotation.y=Math.PI;
  const cacheKey=[...names].sort().join('|');
  if(!samplerClips.has(cacheKey)){
    const clips=motionAsset.animations.map(clip=>new th.AnimationClip(clip.name,clip.duration,
      clip.tracks.filter(track=>names.has(track.name.split('.')[0]))));
    samplerClips.set(cacheKey,clips);
  }
  const rig={...animationState(model,samplerClips.get(cacheKey)),cameraOnly:true};
  return {model,nodes,rig,
    update(p,state,dt,motion,reduced,dead){
      advanceOperator(rig,p,state,dt,motion,reduced,dead);
      model.updateMatrixWorld(true);
    },
    dispose(){rig.mixer.stopAllAction();rig.mixer.uncacheRoot(model);}
  };
}

export const hidesOperatorWeapon=kind=>UNARMED.has(kind);
// First person samples the authored wrist socket on the animation-only rig. No body mesh is drawn.
export class OperatorViewMotion {
  constructor(){
    this.mode={speed:0,forward:0,side:0};
    this.pose={x:0,y:0,z:0,rx:0,ry:0,rz:0};
    loadIrisMotion();
  }
  build(){
    const sampler=createOperatorSampler({grip:MOUNT});
    if(!sampler)return;
    const th=T();
    this.rig=sampler.rig;
    this.socket=sampler.nodes.grip;
    this.position=new th.Vector3();
    this.rotation=new th.Quaternion();
    this.neutral=new th.Vector3();
    this.inverseNeutral=new th.Quaternion();
    this.euler=new th.Euler(0,0,0,'YXZ');
    this.rig.actions.idle?.play();
    this.rig.mixer.update(.2);
    this.socket.getWorldPosition(this.neutral);
    this.socket.getWorldQuaternion(this.inverseNeutral).invert();
    this.reset();
  }
  update(p,state,dt,ads=0,reduced=false){
    if(!p.alive){
      if(this.player!==null)this.reset();
      return null;
    }
    if(!this.rig)this.build();
    if(!this.rig)return null;
    if(this.player!==p.id || this.hero!==p.hero || this.round!==state.round){
      this.reset();this.player=p.id;this.hero=p.hero;this.round=state.round;
      this.x=p.x;this.z=p.z;
    }
    const dx=p.x-this.x,dz=p.z-this.z,travel=Math.hypot(dx,dz),seconds=Math.max(dt,.001);
    this.x=p.x;this.z=p.z;
    const cosine=Math.cos(p.yaw||0),sine=Math.sin(p.yaw||0);
    this.mode.speed=travel>2?0:Math.min(7,travel/seconds);
    this.mode.forward=(-dx*sine-dz*cosine)/seconds;
    this.mode.side=(dx*cosine-dz*sine)/seconds;
    this.mode.aim=ads>.65;
    advanceOperator(this.rig,p,state,dt,this.mode,reduced,false);
    const move=(reduced?.28:1)*(1-ads);
    this.socket.getWorldPosition(this.position).sub(this.neutral);
    this.socket.getWorldQuaternion(this.rotation).multiply(this.inverseNeutral);
    this.euler.setFromQuaternion(this.rotation,'YXZ');
    const gesture=UNARMED.has(this.rig.kind);
    const envelope=gesture?Math.sin(Math.PI*clamp(this.rig.time/.55)):0;
    this.pose.x=clamp(this.position.x,-.14,.14)*.55*move;
    this.pose.y=(clamp(this.position.y,-.42,.12)*.55-.085*envelope)*move;
    this.pose.z=clamp(this.position.z,-.20,.20)*.5*move;
    this.pose.rx=clamp(this.euler.x,-.55,.55)*.62*move;
    this.pose.ry=clamp(this.euler.y,-.5,.5)*.58*move;
    this.pose.rz=clamp(this.euler.z,-.55,.55)*.64*move;
    return this.pose;
  }
  reset(){
    if(this.rig){
      clearLocomotion(this.rig);
      this.rig.mixer.stopAllAction();
      Object.assign(this.rig,{action:null,stride:null,kind:null,last:null,time:0,speed:0,cast:'',castLeft:0,landLeft:0,turn:0});
    }
    this.player=null;
  }
  dispose(){
    this.reset();
    this.rig?.mixer.uncacheRoot(this.rig.model);
  }
}
export function releaseOperatorModel(actor){
  const v=actor.userData.operatorModel;if(!v)return;
  disposeInstance(v);delete actor.userData.operatorModel;
}
const PREVIEW_CYCLE={jump:1.1,dash:.68,land:.9,fire:.55,reload:1.65,heal:1.2,ring:1.4,surge:1.7,
  plant:1.8,defuse:1.8,interact:1.6,hit:1.1,death:2,equip:.8,inspect:1.6,slide:1.4,vault:1.25};
function previewState(hero,kind,time,tick){
  const moveMode=['crouch','slide','vault'].includes(kind)?kind:'normal';
  const override={crouch:'idle',slide:'aim',vault:'jump'}[kind]||kind;
  const speed=kind==='run'?5:MOVEMENT.has(kind)?2.8:0;
  const crouchAmount=moveMode==='crouch'||moveMode==='slide'?1:0;
  const vaultLeft=moveMode==='vault'?Math.max(0,.68-time):0;
  const reloadLeft=kind==='reload'?Math.max(0,1.65-time):0;
  const player={hero,id:'preview',x:0,y:0,z:0,alive:kind!=='death',moveMode,crouchAmount,vaultLeft,reloadLeft,
    sprintBlend:kind==='run'?1:0,weaponId:'fragment',inspectTick:kind==='inspect'?tick-Math.floor(time*60):-1000};
  const input={override,hero,dead:!player.alive,speed,forward:kind==='backpedal'?-speed:speed,side:kind==='left'?-speed:kind==='right'?speed:0,
    moveMode,crouchAmount,vaultLeft,reloadLeft,reloadDuration:1.65,sprintBlend:player.sprintBlend,inspectPhase:time/1.4,pitch:0};
  return {player,input};
}
export function mountOperatorPreview(host,{id='iris',reduced=false,makeFallback}={}){
  const th=T();let stopped=false,frame=0,renderer=null,instance=null,fallback=null,stage=null;
  const status=host.querySelector('[data-model-status]'), canvas=host.querySelector('canvas'), select=host.querySelector('select');
  const stop=()=>{if(stopped)return;stopped=true;cancelAnimationFrame(frame);if(instance)disposeInstance(instance);fallback?.dispose();stage?.geometry.dispose();stage?.material.dispose();renderer?.dispose();renderer?.forceContextLoss?.();};
  preloadOperatorModel(id).then(model=>{
    if(stopped||!host.isConnected)return;
    if(!model&&!makeFallback){status.textContent='Modelo 3D indisponível.';return;}
    try{
      renderer=new th.WebGLRenderer({canvas,alpha:true,antialias:true});renderer.outputEncoding=th.sRGBEncoding;renderer.toneMapping=th.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
      const scene=new th.Scene(),camera=new th.PerspectiveCamera(36,1,.05,20);
      scene.add(new th.HemisphereLight(0xe9f5ff,0x48516b,1.35));
      const key=new th.DirectionalLight(0xffe1d4,2.2);key.position.set(-3,5,-4);scene.add(key);
      const rim=new th.DirectionalLight(0xc7adff,1.6);rim.position.set(3,2,3);scene.add(rim);
      stage=new th.Mesh(new th.CircleGeometry(.68,48),new th.MeshStandardMaterial({color:0x344052,roughness:.55}));stage.rotation.x=-Math.PI/2;stage.position.y=-.015;scene.add(stage);
      camera.position.set(1.15,1.18,-3.55);camera.lookAt(0,.91,0);
      if(model)instance=makeInstance(model,true,true);
      else fallback=makeFallback(id);
      const actor=instance||fallback;
      scene.add(actor.root);
      status.textContent=model?.clips.length?'Rig com animações integradas':model?'Rig procedural':'Rig compartilhado';
      let prev=performance.now(),lastW=0,lastH=0,selected=null,time=0,tick=0;
      const draw=now=>{
        if(stopped||!host.isConnected){stop();return;}
        const dt=Math.min(.05,Math.max(.001,(now-prev)/1000));prev=now;
        const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);
        if(w!==lastW||h!==lastH){lastW=w;lastH=h;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
        const kind=select.value;
        time+=dt;tick+=dt*60;
        if(kind!==selected||time>(PREVIEW_CYCLE[kind]||Infinity)){
          if(kind!==selected)actor.root.rotation.y=0;
          selected=kind;time=0;
          const rig=instance||fallback.rig?.sampler?.rig;
          if(rig){
            clearLocomotion(rig);rig.mixer.stopAllAction();
            Object.assign(rig,{kind:null,stride:null,action:null,last:null,time:0});
            if(instance)rig.model.rotation.set(0,0,0);
          }
        }
        const {player,input}=previewState(id,kind,time,tick);
        if(instance)animate(instance,input,dt,reduced);
        else fallback.update(player,{round:1,tick},dt,input,reduced,!player.alive);
        actor.root.position.y=kind==='jump'||kind==='vault'?Math.sin(Math.PI*clamp(time/.7))*.28:0;
        if(!reduced&&kind==='idle')actor.root.rotation.y+=dt*.34;
        renderer.render(scene,camera);frame=requestAnimationFrame(draw);
      };
      frame=requestAnimationFrame(draw);
    }catch(e){warn(e);status.textContent='Prévia 3D indisponível neste dispositivo.';stop();}
  });
  return stop;
}
