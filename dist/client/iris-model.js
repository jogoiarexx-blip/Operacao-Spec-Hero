// Iris: original Meshy GLB, loaded once. Visual-only animation; simulation stays authoritative.
export function chooseIrisAction({dead=false,airborne=false,cast='',reload=false,interact=false,fire=false,hit=false,speed=0}={}){
    if(dead)return 'death';if(airborne)return 'jump';if(cast)return cast;
    if(reload)return 'reload';if(interact)return 'interact';if(fire)return 'fire';if(hit)return 'hit';
    return speed>4.05?'run':speed>.25?'walk':'idle';
  }

export function clipKind(name){
    const s=String(name||'').toLowerCase().replace(/[^a-z0-9]+/g,' ');
    const rules=[['death',/death|dying|dead|defeat/],['surge',/ultimate|surge|super/],['heal',/heal|support/],['ring',/cast|spell|ability|skill/],['reload',/reload/],['fire',/shoot|fire|attack/],['interact',/interact|pickup|plant/],['hit',/hitreact|hit react|damage|hurt/],['jump',/jump|airborne|leap/],['run',/run|sprint|jog/],['walk',/walk|strafe/],['idle',/idle|breath|stand|rest/]];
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
const MODEL='assets/iris.glb';
const T=()=>window.THREE;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
let template=null, loading=null;
const warn=(e)=>console.warn('[Íris GLB]',e);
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
const cleanName=name=>String(name).toLowerCase().replace(/[^a-z0-9]/g,'').replace(/^(?:(?:mixamorig\d*|armature|bip001|bip01|ccbase|rigify|iris|rig|def|bone))+/,'');
function resolveBones(root){
  const all=[];root.traverse(o=>{if(o.isBone)all.push(o);});
  const result={};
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
export function preloadIris(){
  if(loading)return loading;
  const th=T();if(!th?.GLTFLoader||!th?.SkeletonUtils)return Promise.resolve(null);
  loading=new Promise((resolve,reject)=>{
    const url=window.__SPEC_IRIS_GLB__||new URL(MODEL,document.baseURI).href;
    new th.GLTFLoader().load(url,resolve,undefined,reject);
  }).then(gltf=>{
    let root=normalize(gltf.scene),skinned=false;
    root.traverse(o=>{if(o.isSkinnedMesh)skinned=true;});
    const clips=(gltf.animations||[]).map(stripRootMotion);
    let binding=skinned?'original-rig':'model-motion';
    if(!skinned&&!clips.length){
      const rig=autoSkin(root);
      if(rig){root=rig;binding='automatic-rig';}
    }
    root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;o.frustumCulled=!o.isSkinnedMesh;o.userData.irisShared=true;}});
    template={root,clips,binding};return template;
  }).catch(e=>{warn(e);return null;});
  return loading;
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
function makeInstance(ally=true,preview=false){
  if(!template)return null;
  const th=T(),root=new th.Group(),model=th.SkeletonUtils.clone(template.root);root.add(model);
  const mixer=new th.AnimationMixer(model),actions={};
  for(const clip of template.clips){
    const kind=clipKind(clip.name);
    if(kind&&!actions[kind])actions[kind]=mixer.clipAction(clip);
  }
  const parts=resolvePose(model);
  const weapon=makeWeapon();root.add(weapon);weapon.visible=false;
  let marker=null;
  if(!preview){
    marker=new th.Group();const mat=new th.MeshBasicMaterial({color:ally?0xc8f557:0xff8d68});
    for(const z of [-.205,.205]){const m=new th.Mesh(new th.BoxGeometry(.18,.045,.025),mat);m.position.set(0,1.38,z);marker.add(m);}root.add(marker);
  }
  return {root,model,mixer,actions,parts,weapon,marker,preview,binding:template.binding,kind:null,action:null,time:0,gait:0,speed:0,castLeft:0,cast:'',last:null};
}
function poseBone(part,x,y,z,alpha){
  if(!part)return;
  const th=T(),delta=new th.Quaternion().setFromEuler(new th.Euler(x,y,z,'XYZ'));
  delta.premultiply(part.inverse).multiply(part.inverse.clone().invert());
  const target=part.rest.clone().multiply(delta);
  part.bone.quaternion.slerp(target,alpha);
  part.bone.position.lerp(part.restPosition,alpha);
}
function procedural(v,kind,dt,speed,clock,pitch,reduced){
  const th=T(),alpha=1-Math.exp(-dt*14),walk=clamp(speed/4.7),phase=v.gait;
  const move=kind==='walk'||kind==='run'||walk>.12;
  const stride=Math.sin(phase)*walk*(kind==='run'?.68:.53);
  const aim=['fire','reload','interact'].includes(kind);
  const cast=['heal','ring','surge'].includes(kind);
  const bounce=reduced?0:Math.sin(clock*2.3)*.012+Math.abs(Math.sin(phase))*walk*.035;
  const posture=kind==='jump'?.14:move?.07:0;
  const pose=(key,x=0,y=0,z=0)=>poseBone(v.parts[key],x,y,z,alpha);
  pose('hips',posture,0,Math.sin(phase)*walk*.025);
  pose('spine',-posture*.5,Math.sin(phase)*walk*.055,0);
  pose('chest',aim?-.06:cast?-.10:0,-Math.sin(phase)*walk*.075,0);
  pose('neck',-pitch*.25,0,0);pose('head',-pitch*.45,0,0);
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
    pose('thigh'+side,kind==='jump'?(side==='L'?.35:.62):wave,0,0);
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
function animate(v,input,dt,reduced=false){
  dt=clamp(dt||1/60,.001,.1);v.speed+=(clamp(input.speed||0,0,7)-v.speed)*(1-Math.exp(-dt*12));
  v.gait+=dt*(v.speed>4.05?10:7.8)*clamp(v.speed/2.8);v.clock=(v.clock||0)+dt;
  const kind=input.override||chooseIrisAction({...input,speed:v.speed});
  if(kind!==v.kind){
    const old=v.action,next=v.actions[kind]||null;
    v.kind=kind;v.time=0;
    if(next){
      next.reset().setEffectiveWeight(1).setEffectiveTimeScale(1);
      const once=['death','jump','reload','hit','fire','ring','surge','interact'].includes(kind);
      next.setLoop(once?T().LoopOnce:T().LoopRepeat,once?1:Infinity);next.clampWhenFinished=once;next.play();
      if(old&&old!==next)old.crossFadeTo(next,.16,false);else next.fadeIn(.12);
      v.action=next;
    }else{v.mixer.stopAllAction();v.action=null;}
  }
  if(input.retrigger&&kind==='fire'&&v.time>0){v.time=0;if(v.action)v.action.reset().play();}
  v.time+=dt;
  if(v.action){
    if(kind==='walk'||kind==='run')v.action.timeScale=clamp(v.speed/(kind==='run'?5:2.8),.65,1.45);
    v.mixer.update(dt);
    v.model.position.y*=Math.exp(-dt*10);v.model.rotation.x*=Math.exp(-dt*10);v.model.rotation.z*=Math.exp(-dt*10);
  }else procedural(v,kind,dt,v.speed,v.clock,input.pitch||0,reduced);
  // The separate prop follows the wrist; it never controls aim or collision.
  v.weapon.visible=!input.dead&&!['heal','ring','surge','interact'].includes(kind)&&(!v.preview||['fire','reload'].includes(kind));
  if(v.marker)v.marker.visible=!input.dead;
  if(v.weapon.visible){
    const th=T(),hand=v.parts.handR?.bone;
    v.root.updateMatrixWorld(true);
    const pos=hand?v.root.worldToLocal(hand.getWorldPosition(new th.Vector3())):new th.Vector3(.21,1.12,-.19);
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
export function attachIris(actor,ally){
  if(actor.userData.irisModel)return actor.userData.irisModel;
  if(!template){preloadIris();return null;}
  try{
    const v=makeInstance(ally);
    actor.add(v.root);
    actor.userData.torso.visible=false;for(const leg of actor.userData.legs)leg.visible=false;
    actor.userData.irisModel=v;return v;
  }catch(e){warn(e);actor.userData.irisFailed=true;return null;}
}
export function tickIris(actor,p,state,dt,speed,reduced=false,dead=false){
  if(actor.userData.irisFailed)return false;
  const v=actor.userData.irisModel||attachIris(actor,p.team===state.players.find(x=>x.id===p.id)?.team);
  if(!v)return false;
  const old=v.last, same=old?.round===state.round&&old?.alive===p.alive;
  if(!same){v.castLeft=0;v.cast='';if(p.alive&&old&&!old.alive){v.model.position.set(0,0,0);v.model.rotation.set(0,0,0);}}
  if(same&&p.alive){
    if(p.cd1>(old.cd1||0)+.1){v.cast='heal';v.castLeft=.75;}
    if(p.cd2>(old.cd2||0)+.1){v.cast='ring';v.castLeft=.85;}
    if(p.ultimateUsed&&!old.ultimateUsed){v.cast='surge';v.castLeft=1.2;}
  }
  const retrigger=!!same&&p.shotTick>=0&&p.shotTick!==old.shotTick;
  v.last={round:state.round,alive:p.alive,cd1:p.cd1,cd2:p.cd2,ultimateUsed:p.ultimateUsed,shotTick:p.shotTick};
  v.castLeft=Math.max(0,v.castLeft-dt);
  const heal=state.effects?.some(e=>e.kind==='heal'&&e.owner===p.id);
  const surge=state.effects?.some(e=>e.kind==='surge'&&e.owner===p.id);
  const cast=surge?'surge':heal?'heal':v.castLeft>0?v.cast:'';
  animate(v,{dead,retrigger,speed:dead?0:speed,airborne:(p.y||0)>.07,cast,reload:p.reloadLeft>0,fire:state.tick-(p.shotTick??-1000)<9,hit:state.tick-(p.damageTick??-1000)<9,interact:state.interact?.id===p.id||state.gate?.operator===p.id,pitch:p.pitch||0},dt,reduced);
  return true;
}
export function releaseIris(actor){
  const v=actor.userData.irisModel;if(!v)return;
  disposeInstance(v);delete actor.userData.irisModel;
}
export function mountIrisPreview(host,{reduced=false}={}){
  const th=T();let stopped=false,frame=0,renderer=null,instance=null,stage=null;
  const status=host.querySelector('[data-iris-status]'), canvas=host.querySelector('canvas'), select=host.querySelector('select');
  const stop=()=>{if(stopped)return;stopped=true;cancelAnimationFrame(frame);if(instance)disposeInstance(instance);stage?.geometry.dispose();stage?.material.dispose();renderer?.dispose();renderer?.forceContextLoss?.();};
  preloadIris().then(model=>{
    if(stopped||!host.isConnected)return;
    if(!model){status.textContent='Não foi possível carregar o modelo 3D. O retrato e o avatar alternativo continuam disponíveis.';return;}
    try{
      renderer=new th.WebGLRenderer({canvas,alpha:true,antialias:true});renderer.outputEncoding=th.sRGBEncoding;renderer.toneMapping=th.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
      const scene=new th.Scene(),camera=new th.PerspectiveCamera(36,1,.05,20);
      scene.add(new th.HemisphereLight(0xe9f5ff,0x48516b,1.35));
      const key=new th.DirectionalLight(0xffe1d4,2.2);key.position.set(-3,5,-4);scene.add(key);
      const rim=new th.DirectionalLight(0xc7adff,1.6);rim.position.set(3,2,3);scene.add(rim);
      stage=new th.Mesh(new th.CircleGeometry(.68,48),new th.MeshStandardMaterial({color:0x344052,roughness:.55}));stage.rotation.x=-Math.PI/2;stage.position.y=-.015;scene.add(stage);
      camera.position.set(1.15,1.18,-3.55);camera.lookAt(0,.91,0);
      instance=makeInstance(true,true);scene.add(instance.root);
      status.textContent=model.binding==='original-rig'?'Modelo 3D · rig original':model.binding==='automatic-rig'?'Modelo 3D · rig automático (prévia)':'Modelo 3D · animação de corpo';
      let prev=performance.now(),lastW=0,lastH=0;
      const draw=now=>{
        if(stopped||!host.isConnected){stop();return;}
        const dt=Math.min(.05,Math.max(.001,(now-prev)/1000));prev=now;
        const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);
        if(w!==lastW||h!==lastH){lastW=w;lastH=h;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
        const kind=select.value;
        const cycle={jump:1.1,fire:.55,reload:2.4,ring:1.65,surge:2.2,hit:1.1,death:2};
        if(instance.kind===kind&&cycle[kind]&&instance.time>cycle[kind]){instance.kind=null;instance.action?.stop();instance.action=null;instance.model.position.set(0,0,0);instance.model.rotation.set(0,0,0);}
        animate(instance,{override:kind,dead:kind==='death',speed:kind==='run'?5:kind==='walk'?2.8:0,pitch:0},dt,reduced);
        if(kind==='jump')instance.root.position.y=Math.max(0,Math.sin(instance.time*5))*.26;else instance.root.position.y=0;
        if(!reduced&&kind==='idle')instance.root.rotation.y+=dt*.34;
        renderer.render(scene,camera);frame=requestAnimationFrame(draw);
      };
      frame=requestAnimationFrame(draw);
    }catch(e){warn(e);status.textContent='Prévia 3D indisponível neste dispositivo.';stop();}
  });
  return stop;
}
