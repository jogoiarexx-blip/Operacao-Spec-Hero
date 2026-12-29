import { guideMarks, buildMill, hordeRenderer, millParts, millBlast } from './mill.js?v=cp14';
import { MILL, SUPPLY_INK, PULSE_RADIUS, IMPACT_RADIUS } from './outbreak.js?v=cp14';
import { OperatorRetarget } from './operator-rig.js?v=cp09';
import { blastAge, blastFeedback, WebGLBlast, CanvasBlast, CORE_MODEL, CAPSULE_MODEL, objectiveVisual } from './rupture-fx.js?v=cp12';
import { BLOCKS, RANGE_TARGET_BODY, RANGE_TARGET_HEAD, GATE, TERMINAL, BOUNDS, REACTOR_DIVIDER, SITES, HEROES, weaponOf, combatOf, stanceScale, eyeHeight, SECTOR_MARKS, INTERIORS, INTERIOR_OVERHEAD, CATWALK, CATWALK_SOLIDS, CONTROL_TOWER } from './world.js?v=cp09';
import { QUALITY, qualityOf, weathered, heroic, PostFX, water, Sparks, deckNormals, detailTexture } from './look.js?v=cp11';

import { updateWorldFX, clearWorldFX, vectorVisualState, vectorFade } from './specfx.js?v=nexo01';
import { WEAPON_ART, WEAPON_MOTION, weaponPose } from './weapon-art.js?v=cp09';
import { hasOperatorModel, attachOperatorModel, tickOperatorModel, releaseOperatorModel, OperatorViewMotion } from './iris-model.js?v=cp09';

const T = window.THREE;
// Objective geometry and palettes are shared with the software renderer.
// Roughness, metalness, wear scale and wear strength for each paint.
const SURFACE = {
  concrete:[.88,0,.9,1], side:[.6,.25,1,.85], trim:[.42,.6,1.3,.7], steel:[.36,.75,1.5,.8], dark:[.5,.45,1,.75],
  blue:[.4,.35,1,.7], deep:[.48,.3,1,.7], glass:[.06,.7,1,0], orange:[.5,.35,1,.9], white:[.45,.1,1,.6], black:[.55,.25,1,.5]
};
const GLOW = ['aqua','lime','coral'];
const PALETTE = {
  deck: '#8b9da8', concrete: '#d6d9cb', side: '#a2b8b8', trim: '#627e88',
  steel: '#334c60', dark: '#1d3446', blue: '#29659b', deep: '#154878',
  glass: '#316477', aqua: '#8dfff1', lime: '#c8f557', coral: '#ff8d68',
  orange: '#ce754c', white: '#e7ede4', black: '#122a3b'
};
const HERO = { risco: '#8af7cf', duna: '#f1a465', iris: '#c5a7f6' };
const TAU = Math.PI * 2;
const eye = 1.55;
const placedCore = core => !!core && !core.carrier && Number.isFinite(core.x) && Number.isFinite(core.z);
const RANGE_TARGET_PARTS=[
  {y:.18,w:.65,h:.32,d:.36,ink:'steel'},
  {y:.54,w:.15,h:.65,d:.29,ink:'dark'},
  {...RANGE_TARGET_BODY,ink:'steel'},
  {...RANGE_TARGET_HEAD,ink:'steel'},
  {y:1.14,w:.22,h:.28,d:.79,ink:'aqua'},
  {y:1.64,w:.18,h:.12,d:.79,ink:'aqua'}
];
function objectiveMarkers(state, viewer) {
  if(state.outbreak)return state.objective?[state.objective]:[];
  if(state.range)return [];
  if(state.mode==='ruptura' && !state.gate?.open)return [{...TERMINAL,label:'TERMINAL',color:'aqua',radius:1.85}];
  if (state.mode === 'controle') {
    if (!state.objective) return [];
    const owner=state.control.occupancy;
    const color=owner===viewer.team?'lime':owner===1-viewer.team?'coral':'aqua';
    return [{...state.objective,label:'SETOR '+state.control.zone.toUpperCase(),color}];
  }
  if (state.mode !== 'extracao') return [];
  const markers=[];
  if (state.base) markers.push({...state.base,label:'BASE ALIADA',color:'lime'});
  const capsule=state.capsule;
  if (!capsule) return markers;
  if (capsule.status==='free' || capsule.status==='dropped') markers.push({...capsule,label:'CÁPSULA',color:'aqua',radius:2});
  else if (capsule.carrier && capsule.carrier!==viewer.id) {
    const ally=state.players.find(p=>p.id===capsule.carrier && p.team===viewer.team);
    if (ally) markers.push({x:ally.x,z:ally.z,label:'PORTADOR',color:'aqua',radius:0});
  }
  return markers;
}
const signAngle = Math.PI;
const clamp = (n,l,h) => Math.min(h,Math.max(l,n));
function rng(seed) {
  return () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };
}
// Unit box with softened edges for operator armour; no add-on geometry needed in r128.
function roundedBox(radius) {
  const geo=new T.BoxGeometry(1,1,1,4,4,4), p=geo.attributes.position, v=new T.Vector3(), inner=.5-radius;
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i);
    const c=new T.Vector3(clamp(v.x,-inner,inner),clamp(v.y,-inner,inner),clamp(v.z,-inner,inner));
    const d=v.clone().sub(c);
    if(d.lengthSq()>1e-8)v.copy(c).addScaledVector(d.normalize(),radius);
    p.setXYZ(i,v.x,v.y,v.z);
  }
  geo.computeVertexNormals();
  return geo;
}
function surface(width,height,paint) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  paint(c.getContext('2d'),width,height);
  const tx = new T.CanvasTexture(c);
  tx.encoding = T.sRGBEncoding;
  return tx;
}
// Keep only weak references to static source canvases between matches.
// Each renderer owns (and disposes) its GPU textures, even on a cache hit.
const bakedSources=new Map();
function bakedSurface(key,make){
  const image=bakedSources.get(key)?.deref();
  if(image){
    const map=new T.CanvasTexture(image);
    map.encoding=key==='normals'?T.LinearEncoding:T.sRGBEncoding;
    return map;
  }
  const map=make();
  if(typeof WeakRef==='function')bakedSources.set(key,new WeakRef(map.image));
  return map;
}

function deckTexture() {
  // Match the seam and fastener centres in the 512px normal map.
  return surface(512,512,(g,w,h) => {
    const r=rng(407);
    g.fillStyle='#7a9099';g.fillRect(0,0,w,h);
    for(let i=0;i<17500;i++){
      g.fillStyle=r()>.46?'rgba(24,44,55,.12)':'rgba(250,245,214,.13)';
      g.fillRect(r()*w,r()*h,1+r()*3,1+r()*1.5);
    }
    for(let i=0;i<100;i++){
      const x=r()*w,y=r()*h;
      g.strokeStyle=i%4?'rgba(222,230,224,.23)':'rgba(16,35,45,.18)';
      g.lineWidth=.5+r();g.beginPath();g.moveTo(x,y);g.lineTo(x+r()*30,y-r()*9);g.stroke();
    }
    for(let edge=0;edge<4;edge++){
      g.fillStyle='#405761';g.fillRect(0,0,w,2);
      g.fillStyle='rgba(27,46,59,.18)';g.fillRect(0,2,w,5);
      g.fillStyle='#b6c5c4';g.fillRect(0,3,w,1);
      for(let i=0;i<6;i++){
        const x=38+i*80;
        g.fillStyle='#415665';g.fillRect(x,3,24,3);
        g.fillStyle='#adbdbe';g.fillRect(x,6,24,1);
      }
      g.translate(w,0);g.rotate(Math.PI/2);
    }
    for(const x of [10,w-10])for(const y of [10,h-10]){
      g.fillStyle='#314753';g.beginPath();g.arc(x,y,4.6,0,TAU);g.fill();
      g.fillStyle='#adb9b8';g.beginPath();g.arc(x,y,3,0,TAU);g.fill();
      g.fillStyle='#394f5b';g.fillRect(x-2,y-.7,4,1.4);
    }
  });
}

// Four columns of padded signs. One UV rectangle per design, one mesh per Z sector.
function mountSigns(a) {
  const designs=new Map(), sectors=new Map();
  for(const sign of a.signs){
    const key=JSON.stringify(sign.copy);
    if(!designs.has(key))designs.set(key,designs.size);
    sign.slot=designs.get(key);
    const sector=Math.floor((sign.z+16)/32);
    if(!sectors.has(sector))sectors.set(sector,[]);
    sectors.get(sector).push(sign);
  }
  const columns=4,rows=Math.ceil(designs.size/columns),pad=8;
  const max=a.renderer.capabilities.maxTextureSize;
  const width=Math.min(2048,max);
  const height=Math.min(max,a.renderer.capabilities.isWebGL2?rows*224:T.MathUtils.ceilPowerOfTwo(rows*224));
  const cw=width/columns,ch=Math.floor(height/rows);
  const map=bakedSurface('signs:'+a.mill+':'+width+'x'+height,()=>surface(width,height,g=>{
    for(const [key,slot] of designs){
      const x=slot%columns*cw,y=Math.floor(slot/columns)*ch;
      g.save();
      g.beginPath();g.rect(x,y,cw,ch);g.clip();
      g.translate(x+pad,y+pad);g.scale((cw-2*pad)/768,(ch-2*pad)/336);
      paintNotice(g,...JSON.parse(key));
      g.restore();
    }
  }));
  map.name='Maré Alta / placas';
  map.anisotropy=Math.min(8,a.renderer.capabilities.getMaxAnisotropy());
  const material=new T.MeshStandardMaterial({map,roughness:.6,metalness:.08});
  for(const signs of sectors.values()){
    const vertices=[],uv=[],index=[];
    for(const {slot,x,y,z,w,h,yaw,flat} of signs){
      const base=vertices.length/3;
      const left=slot%columns*cw+pad,top=Math.floor(slot/columns)*ch+pad;
      for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
        const dx=(u-.5)*w,dy=(v-.5)*h;
        if(flat)vertices.push(x+dx,y,z-dy);
        else vertices.push(x+dx*Math.cos(yaw),y+dy,z-dx*Math.sin(yaw));
        uv.push((left+u*(cw-2*pad))/width,1-(top+(1-v)*(ch-2*pad))/height);
      }
      index.push(base,base+1,base+2,base,base+2,base+3);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setIndex(index);geo.computeVertexNormals();
    const mesh=new T.Mesh(geo,material);
    mesh.receiveShadow=true;
    a.scene.add(mesh);
  }
  a.signs.length=0;
}

function paintNotice(g,title,sub,theme,number){
  if(theme==='hazard'){
    g.fillStyle='#192f3f';g.fillRect(-64,-64,896,464);
    g.fillStyle='#ffc24b';
    for(let x=16;x<720;x+=74){
      g.beginPath();g.moveTo(x,288);g.lineTo(x+36,288);
      g.lineTo(x+82,48);g.lineTo(x+46,48);g.fill();
    }
    const r=rng(170);
    g.fillStyle='rgba(23,39,48,.44)';
    for(let j=0;j<1300;j++)g.fillRect(r()*768,r()*336,1+r()*4,2+r()*7);
    return;
  }
  const light=theme==='pale',ink=light?'#163344':'#f7f4df';
  const base=light?'#e4e4d2':'#123045';
  const accent=light?'#e3a238':PALETTE[theme]||PALETTE.aqua;
  // Extend the paint into the padding to keep lower mip levels opaque at the edges.
  g.fillStyle=base;g.fillRect(-64,-64,896,464);
  g.fillStyle=accent;g.fillRect(0,0,20,336);g.fillRect(20,0,748,12);
  g.fillStyle=ink;g.font='bold 30px monospace';g.fillText('INFRAESTRUTURA   /   OPERAÇÕES',48,62);
  g.fillRect(48,83,680,3);
  g.font='900 124px Arial,sans-serif';g.fillText(title,40,206,685);
  g.font='bold 40px Arial,sans-serif';g.fillText(sub,48,290,520);
  g.fillStyle=accent;g.fillRect(597,239,131,70);
  g.fillStyle='#10283a';g.textAlign='center';g.font='bold 49px monospace';g.fillText(number,662,292,120);
  for(const x of [33,751])for(const y of [26,318]){
    g.fillStyle='#819097';g.beginPath();g.arc(x,y,6,0,TAU);g.fill();
    g.fillStyle='#19364b';g.fillRect(x-4,y-1,8,2);
  }
}

// Static fittings share unit geometry and are batched by material for the entire station.
class Yard {
  constructor(arena) {
    this.a=arena;
    this.queue=new Map();
    this.dummy=new T.Object3D();
  }
  part(geo,color,x,y,z,w,h,d,rx=0,ry=0,rz=0) {
    const mat = this.a.mat(color);
    const key=geo.uuid+mat.uuid;
    let rec=this.queue.get(key);
    if (!rec) { rec={geo,mat,list:[]}; this.queue.set(key,rec); }
    const obj=this.dummy;
    obj.position.set(x,y,z); obj.rotation.set(rx,ry,rz); obj.scale.set(w,h,d); obj.updateMatrix();
    rec.list.push(obj.matrix.clone());
  }
  box(...args) { this.part(this.a.cube,...args); }
  cylinder(...args) { this.part(this.a.cylinder,...args); }
  beam(a,b,color,width,depth=width) {
    const p=new T.Vector3(...a), q=new T.Vector3(...b), v=q.clone().sub(p);
    const quat=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),v.clone().normalize());
    const rot=new T.Euler().setFromQuaternion(quat);
    this.box(color,(p.x+q.x)/2,(p.y+q.y)/2,(p.z+q.z)/2,width,v.length(),depth,rot.x,rot.y,rot.z);
  }
  finish() {
    const box=new T.Box3(), bounds=new T.Box3();
    for (const {geo,mat,list} of this.queue.values()) {
      const sectors=new Map();
      for(const matrix of list){
        const gridZ=list.length>=48?Math.floor((matrix.elements[14]+16)/32):0;
        if(!sectors.has(gridZ))sectors.set(gridZ,[]);
        sectors.get(gridZ).push(matrix);
      }
      if(!geo.boundingBox)geo.computeBoundingBox();
      for(const instances of sectors.values()){
        const batchGeo=geo.clone();
        bounds.makeEmpty();
        for(const matrix of instances)bounds.union(box.copy(geo.boundingBox).applyMatrix4(matrix));
        // This Three.js revision frustum-tests the geometry sphere for InstancedMesh.
        batchGeo.boundingSphere=bounds.getBoundingSphere(new T.Sphere());
        const mesh=new T.InstancedMesh(batchGeo,mat,instances.length);
        instances.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));
        mesh.frustumCulled=true;mesh.castShadow=!mat.isMeshBasicMaterial;mesh.receiveShadow=true;
        this.a.scene.add(mesh);
      }
    }
    this.queue.clear();
  }
}
const skyVS = 'varying vec3 vDir; void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w;}';
const skyFS = `varying vec3 vDir;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p);vec2 f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
void main(){
 vec3 d=normalize(vDir);float h=max(d.y,0.);
 vec3 c=mix(vec3(.86,.89,.81),vec3(.41,.69,.78),smoothstep(-.035,.24,h));c=mix(c,vec3(.13,.40,.59),smoothstep(.16,.92,h));
 vec2 u=d.xz/max(.09,d.y+.08)*vec2(1.1,2.45);
 float f=n(u*1.4)*.52+n(u*3.0)*.28+n(u*6.3)*.14+n(u*12.)*.06;
 float clouds=smoothstep(.44,.66,f)*smoothstep(.015,.16,h)*(1.-.68*smoothstep(.5,1.,h));
 c=mix(c,vec3(.96,.91,.79),clouds*.69);
 float sun=max(0.,dot(d,normalize(vec3(-.57,.49,.78)))); c+=vec3(.21,.14,.075)*pow(sun,20.);c=mix(c,vec3(1.,.96,.78),smoothstep(.99925,.9997,sun));
 c=pow(c,vec3(2.2));c+=vec3(2.4,2.,1.4)*smoothstep(.9994,.99985,sun);
 gl_FragColor=vec4(c,1.);
 #include <encodings_fragment>
}`;
function crane(yard,x,z,s,flip) {
  const X=n=>x+s*n*flip, Y=n=>n*s, Z=n=>z+n*s;
  const box=(k,dx,dy,dz,w,h,d)=>yard.box(k,X(dx),Y(dy),Z(dz),w*s,h*s,d*s);
  const beam=(a,b,c,t)=>yard.beam([X(a[0]),Y(a[1]),Z(a[2])],[X(b[0]),Y(b[1]),Z(b[2])],c,t*s);
  for (const dx of [-2.9,2.9]) for (const dz of [-1.65,1.65]) {
    beam([dx,0,dz],[dx*.43,13,dz*.54],'blue',.32);
    box('steel',dx,.75,dz,1.05,1.5,1.1);
  }
  for(const dz of [-1.5,1.5]) {
    beam([-2.5,2,dz],[1.65,8,dz],'trim',.2);beam([2.5,2,dz],[-1.65,8,dz],'trim',.2);
  }
  box('steel',0,11.8,0,4.6,.6,3.7);box('concrete',-1.5,12.8,0,2.5,1.7,2.5);box('glass',-1.6,13.05,1.27,1.9,.55,.08);
  for(const dz of [-.64,.64]){
    beam([-5,14,dz],[13,14,dz],'blue',.22);beam([-4.5,15.45,dz],[13,14.6,dz],'side',.16);
    for(let j=-4;j<13;j+=2){
      beam([j,14,dz],[j+1,15.4-(j+4)*.047,dz],'blue',.11);
      beam([j+1,15.4-(j+4)*.047,dz],[j+2,14,dz],'blue',.11);
    }
  }
  beam([0,13,0],[.3,17.2,0],'side',.21);beam([.3,17.2,0],[11,14.5,0],'steel',.085);
  for(const dx of [10.8,11.2])beam([dx,14,0],[dx,7.7,0],'steel',.06);
  box('orange',11,7.45,0,1.2,.38,.75);
}
function buildBlock(a,yard,b,idx) {
  const {x,z,w,d,h,kind}=b;
  const box=(c,dx,dy,dz,bw,bh,bd,rx=0,ry=0,rz=0)=>yard.box(c,x+dx,dy,z+dz,bw,bh,bd,rx,ry,rz);
  a.shadow(x,z,w,d,h);
  if(kind==='interior-wall'){box('concrete',0,h/2,0,w,h,d);return;}
  if(kind==='machine'){
    box('steel',0,h/2,0,w,h,d);box('blue',0,h*.55,0,w*.96,h*.50,d*.96);
    const side=x>0?-1:1;
    for(const z of [-d*.28,0,d*.28])box('trim',side*(w/2-.018),h*.48,z,.035,h*.60,.12);
    box('aqua',side*(w/2-.012),h*.79,0,.025,.09,.26);return;
  }
  if(kind==='reactor'||kind==='tower')return;
  const aw=w/2, ad=d/2;
  if(kind==='building'){
    box('concrete',0,h/2,0,w,h,d);
    // Sector-specific fascia: western logistics, eastern machinery and neutral central infrastructure.
    const sectorInk=x<-5?'lime':x>5?'coral':'aqua';
    for(const side of [-1,1]){
      box('deep',side*(aw+.025),h*.36,0,.035,.34,d-.20);
      box(sectorInk,side*(aw+.048),h*.36,0,.025,.09,d-.28);
    }
    box('side',0,.29,0,w+.07,.58,d+.07);
    box('steel',0,.12,0,w+.11,.12,d+.11);
    box('trim',0,h-.42,0,w+.08,.11,d+.08);
    box('white',0,h-.14,0,w+.18,.24,d+.18);
    const bay=Math.ceil(d/2.1);
    for(const s of [-1,1]){
      for(let j=0;j<bay;j++){
        const dz=-ad+(j+.5)*d/bay;
        box('trim',s*(aw+.013),h/2,dz-d/bay/2,.025,h-.35,.04);
        box('blue',s*(aw+.018),h*.65,dz,.03,.72,d/bay-.15);
        box('glass',s*(aw+.04),h*.67,dz,.04,.37,d/bay-.28);
        box('steel',s*(aw+.066),h*.67+.23,dz,.14,.066,d/bay-.17);
        box('white',s*(aw+.062),h*.67-.21,dz,.11,.046,d/bay-.2);
        if(j%3===1){
          box('trim',s*(aw+.03),.97,dz,.075,.46,.79);
          for(let k=0;k<4;k++)box('dark',s*(aw+.072),.82+k*.1,dz,.02,.056,.66);
        }
        box('side',s*(aw+.055),h*.66,dz,.04,.42,.044);
      }
      const f=s*(ad+.023);
      box('blue',0,h*.39,f,w-.43,h*.58,.08);
      box('trim',0,1.0,f+s*.045,w*.52,1.9,.04);
      for(let j=0;j<9;j++)box('steel',0,.18+j*.19,f+s*.075,w*.49,.025,.03);
      for(const p of [-1,1]){
        box('steel',p*(aw-.2),h*.47,f,.15,h*.81,.17);
        box('aqua',p*(aw-.2),h*.68,f+s*.104,.047,.60,.024);
      }
      const titles=[['CAIS','ROTA A  /  LOGÍSTICA','A1'],['TURBINAS','ROTA B  /  ENERGIA','B2'],['REATOR A','NÚCLEO  /  SETOR 01','A1'],['REATOR B','NÚCLEO  /  SETOR 02','B2']];
      const l=b.label||titles[idx%4], tone=b.label?(x<0?'lime':'coral'):idx%2?'coral':'lime';
      a.sign(x,h*.765,z+f+s*.075,Math.min(w*.78,4.2),Math.min(1.18,h*.26),s>0?0:Math.PI,l[0],l[1],tone,l[2]);
    }
    // Vent housings sit behind the roof fascia.
    for(let j=0;j<2;j++){
      box('trim',-.68,h+.2,-d*.24+j*d*.48,1.35,.4,1.2);
      box('steel',-.68,h+.413,-d*.24+j*d*.48,1.22,.065,1.08);
      for(let k=0;k<5;k++)box('side',-1.16+k*.24,h+.46,-d*.24+j*d*.48,.06,.04,.98);
    }
  }else if(kind==='crate'){
    const central=b.id==='terminal', ink=central?'blue':'deep';
    box(ink,0,h*.5,0,w,h,d);
    for(const s of [-1,1]){
      for(let j=0;j<Math.floor(w/.29);j++)box('blue',-aw+.16+j*.29,h*.49,s*(ad+.015),.115,h*.81,.03);
      for(let j=0;j<Math.floor(d/.29);j++)box('blue',s*(aw+.015),h*.49,-ad+.16+j*.29,.03,h*.81,.115);
      for(const p of [-1,1]){
        box('steel',s*(aw-.09),h/2,p*(ad-.07),.16,h,.16);
        for(const level of [.16,.84]){
          box('orange',s*(aw-.12),h*level,p*(ad+.034),.18,.13,.04);
          box('trim',s*(aw+.022),h*level,p*(ad-.13),.05,.14,.24);
        }
        box('side',s*(aw-.18),h-.17,p*ad,.28,.17,.07);
      }
      a.sign(x,h*.59,z+s*(ad+.045),w*.63,h*.37,s>0?0:Math.PI,central?'T•07':'MA / 05',central?'TERMINAL':'CARGA  /  LEVE',central?'lime':'pale',central?'07':'L5');
    }
    for(const y of [.10,h-.10])box('steel',0,y,0,w+.13,.18,d+.13);
  }else if(kind==='tank'){
    // The square maintenance casing matches the playable collision volume.
    box('concrete',0,h*.42,0,w,h*.84,d);
    box('steel',0,.17,0,w+.1,.32,d+.1);
    for(const s of [-1,1]){
      box('deep',0,h*.46,s*ad,w-.35,h*.55,.10);
      yard.cylinder('trim',x,h*.46,z+s*(ad+.07),w*.59,.09,w*.59,Math.PI/2,0,0);
      yard.cylinder('dark',x,h*.46,z+s*(ad+.13),w*.49,.09,w*.49,Math.PI/2,0,0);
      for(let k=0;k<5;k++)box('trim',0,h*.46,s*(ad+.21),w*.44,.055,.055,0,0,k*Math.PI/5);
      box('orange',s*(aw+.02),h*.40,0,.04,.2,d);
    }
    yard.cylinder('trim',x,h*.89,z,w*.91,h*.24,d*.91);
    yard.cylinder('steel',x,h*.985,z,w*.76,.12,d*.76);
  }else{
    box('side',0,h/2,0,w,h,d);
    box('steel',0,h*.13,0,w+.06,h*.22,d+.06);
    box('white',0,h-.06,0,w+.10,.12,d+.10);
    for(const s of [-1,1]){
      box('deep',0,h*.64,s*(ad+.016),w-.17,.18,.045);
      for(const p of [-1,1])box('coral',p*(aw-.28),h*.64,s*(ad+.052),.26,.18,.025);
      box('trim',s*(aw-.23),h*.42,0,.095,h*.8,d+.06);
    }
  }
}
// The broad cooling vessel marks A. B has two narrower exhaust stacks.
function reactorLandmarks(part) {
  for(const [x,z,height,width,accent] of [[-21.9,-14,12,3.4,'lime'],[22,-14,9.8,2,'coral'],[23,-18,12.2,2,'coral']]){
    part('cylinder','steel',x,height/2-1,z,width,height,width);
    part('cylinder','trim',x,.25,z,width*1.18,.5,width*1.18);
    part('cylinder',accent,x,.49,z,width*1.19,.066,width*1.19);
    part('cylinder','dark',x,.62,z,width*1.12,.2,width*1.12);
    part('cylinder','deep',x,height*.50,z,width*1.13,height*.48,width*1.13);
    for(const level of [.27,.34,.65,.71,.9]){
      part('cylinder','trim',x,height*level,z,width*1.2,.32,width*1.2);
      part('cylinder',accent,x,height*level+.18,z,width*1.18,.09,width*1.18);
    }
    for(let n=0;n<6;n++){
      const angle=n*TAU/6;
      part('box','white',x+Math.sin(angle)*width*.54,height*.48,z+Math.cos(angle)*width*.54,.17,height*.72,.17);
    }
    part('cylinder','dark',x,height-.78,z,width*1.26,.52,width*1.26);
  }
}
// Three readable approach routes. The overlay is baked once, not rendered as individual props.
const ROUTE_MARKS = [
  {x:-11.8,z:15.0,w:.15,d:9.8,color:'lime'},
  {x:-11.8,z:-18.8,w:.15,d:5.8,color:'lime'},
  {x:11.8,z:15.0,w:.15,d:9.8,color:'coral'},
  {x:11.8,z:-18.8,w:.15,d:5.8,color:'coral'},
  {x:-1.95,z:10,w:.12,d:10,color:'aqua'},
  {x:1.95,z:10,w:.12,d:10,color:'aqua'},
  {x:-1.95,z:-9,w:.12,d:8,color:'aqua'},
  {x:1.95,z:-9,w:.12,d:8,color:'aqua'},
  ...[-38.7,-15.96].flatMap(z=>[-1,1].map(side=>({
    x:side*3.1,z,w:5.8,d:.10,color:side<0?'lime':'coral'
  })))
];
// Bake contact shadows and paint into the existing route sheet once, in map metres.
function paintYard(g){
  const rand=rng(167);
  g.save();
  function contact(x,z,w,d,opacity){
    g.fillStyle='#092238';
    for(const [spread,weight] of [[.85,.06],[.48,.08],[.25,.12],[.12,.18]]){
      g.globalAlpha=weight*opacity;
      g.fillRect(x-w/2-spread,z-d/2-spread,w+2*spread,d+2*spread);
    }
  }
  for(const b of BLOCKS){
    if(b.kind==='reactor')continue;
    contact(b.x,b.z,b.w,b.d,b.kind==='interior-wall'?.58:1);
  }
  contact(CATWALK.x,CATWALK.z,CATWALK.w,14.4,.82);
  for(const side of [-1,1]){
    const accent=side<0?PALETTE.lime:PALETTE.coral;
    // Forklift lanes: dashed paint and intermittent tyre wear.
    const x=side*10.65;
    for(const z of [-8,7,25]){
      g.fillStyle='#183344';g.globalAlpha=.17;g.fillRect(x-1.45,z-5,2.9,10);
      g.fillStyle=accent;g.globalAlpha=.83;
      for(let j=0;j<8;j++)g.fillRect(x+side*1.3-.075,z-5+j*1.25,.15,.74);
      g.fillStyle='#122937';g.globalAlpha=.14;
      for(let j=0;j<36;j++)g.fillRect(x+(j%2?1:-1)*(.66+rand()*.2),z-5+rand()*9,.06+rand()*.13,.2+rand());
    }
  }
  for(const b of BLOCKS.filter(b=>b.kind==='reactor')){
    g.save();g.translate(b.x,b.z);
    const r=b.w*.5;
    g.globalAlpha=.82;g.fillStyle='#243d4c';g.beginPath();g.arc(0,0,r+.62,0,TAU);g.fill();
    g.fillStyle=b.x<0?PALETTE.lime:PALETTE.coral;
    for(let i=0;i<32;i++){g.rotate(TAU/32);g.fillRect(-.075,r+.18,.15,.32);}
    g.restore();
  }
  for(const b of BLOCKS.filter(b=>b.kind==='crate'||b.kind==='tank')){
    g.globalAlpha=.8;g.fillStyle='#f6bb54';
    for(const dx of [-1,1])for(const dz of [-1,1]){
      const x=b.x+dx*(b.w/2+.36),z=b.z+dz*(b.d/2+.36);
      g.fillRect(x,z,-dx*.54,-dz*.12);g.fillRect(x,z,-dx*.12,-dz*.54);
    }
  }
  g.restore();
}

function routeOverlay(a){
  const w=BOUNDS.x*2+1,d=BOUNDS.z*2+1;
  const map=bakedSurface('routes',()=>surface(1024,1360,(g,cw,ch)=>{
    g.translate(cw/2,ch/2);g.scale(cw/w,ch/d);
    paintYard(g);
    for(const r of ROUTE_MARKS){
      g.fillStyle=PALETTE[r.color];g.globalAlpha=.85;
      g.fillRect(r.x-r.w/2,r.z-r.d/2,r.w,r.d);
    }
    g.globalAlpha=1;
    for(const hall of INTERIORS.filter(b=>b.theme)){
      g.fillStyle='#34535d';g.fillRect(hall.x-1.4,hall.z-hall.d/2,2.8,hall.d);
      g.fillStyle=PALETTE[hall.ink];for(const side of [-1,1])g.fillRect(hall.x+side*1.37-.045,hall.z-hall.d/2,.09,hall.d);
    }
    for(const mark of SECTOR_MARKS){
      g.save();g.translate(mark.x,mark.z);g.fillStyle=PALETTE[mark.ink];g.fillRect(-mark.w/2,-.07,mark.w,.14);
      g.font='bold .36px Arial';g.textAlign='center';g.textBaseline='middle';g.fillText(mark.label,0,.43,mark.w);g.restore();
    }
    for(const [x,z,label,color] of [[-11.8,21.7,'A / CAIS','lime'],[11.8,21.7,'B / ENERGIA','coral'],[0,18.1,'CENTRAL','aqua'],[-11.8,-21.8,'A / CAIS','lime'],[11.8,-21.8,'B / ENERGIA','coral']]){
      g.save();g.translate(x,z);if(z<0)g.rotate(Math.PI);
      g.fillStyle='#203945';g.fillRect(-2.05,-.48,4.1,.96);
      g.fillStyle=PALETTE[color];g.fillRect(-2.05,-.48,.12,.96);
      g.font='bold .43px Arial';g.textAlign='center';g.textBaseline='middle';g.fillText(label,0,0,3.75);
      g.beginPath();g.moveTo(0,-1.22);g.lineTo(-.48,-.65);g.lineTo(-.17,-.65);g.lineTo(-.17,-.29);g.lineTo(.17,-.29);g.lineTo(.17,-.65);g.lineTo(.48,-.65);g.closePath();g.fill();g.restore();
    }
  }));
  map.anisotropy=Math.min(4,a.renderer.capabilities.getMaxAnisotropy());
  const mesh=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));
  mesh.rotation.x=-Math.PI/2;mesh.position.y=.006;a.scene.add(mesh);
}
// Workboat and mooring hardware beyond the playable perimeter. Reused by both renderers.
function harborFittings(box){
  for(const [x,z] of [[-45,-10],[46,24]]){
    box('dark',x,-1.16,z,4.8,1.75,14.2);
    box('orange',x,-.52,z,4.86,.22,14.25);
    box('steel',x,.02,z,4.5,.75,13.8);
    box('side',x,.59,z,4.38,.39,13.4);
    box('white',x,1.76,z-3.7,3.25,2.1,3.55);
    box('glass',x,2.06,z-1.89,2.92,.68,.08);
    box('deep',x,2.9,z-3.7,3.55,.24,3.85);
    box('steel',x+.65,3.9,z-4.6,.24,2,.24);
    box('coral',x+.65,4.95,z-4.6,.24,.18,.24);
    for(const side of [-1,1]){
      box('trim',x+side*2.12,1.16,z+1.7,.09,.09,7.1);
      for(let j=0;j<4;j++)box('steel',x+side*2.12,.93,z-1.1+j*2.05,.09,.63,.09);
    }
    for(let j=0;j<3;j++)box('blue',x,1.02,z+1.05+j*1.43,2.65,.53,1.12);
  }
}
// Shared visual-only hall fittings. All ground-level obstacles are in BLOCKS;
// decorative beams and fixtures sit above the maximum normal jump height.
function interiorFittings(box){
 for(const b of INTERIORS){
   for(const roof of INTERIOR_OVERHEAD.filter(r=>r.id.startsWith(b.id+'-')))
     box('steel',roof.x,roof.y+roof.h/2,roof.z,roof.w,roof.h,roof.d);
   for(const side of [-1,1]){
     box(b.ink,b.x,b.h-.35,b.z+side*(b.d/2+.016),b.w,.10,.032);
     box('trim',b.x,3.15,b.z+side*(b.d/2-.14),b.door,.12,.30);
   }
   const bays=Math.max(3,Math.floor(b.d/2.6));
   for(let j=0;j<bays;j++){
     const z=b.z-b.d/2+(j+.5)*b.d/bays;
     box('trim',b.x,b.h-.39,z,b.w-.55,.18,.12);
     box('white',b.x,b.h-.55,z,2.4,.14,.26);
     box('aqua',b.x,b.h-.63,z,2.2,.025,.19);
   }
   for(const side of [-1,1]){
     box('deep',b.x+side*(b.w/2-.30),b.h-.47,b.z,.12,.14,b.d-.45);
     if(b.theme){
       const guide=b.theme==='pump'?'orange':'lime';
       const x=b.x+side*(b.door/2-.22);
       box(guide,x,.019,b.z,.072,.028,b.d-.26);
       box('steel',b.x+side*(b.w/2-.30),b.h-1.27,b.z,.22,.13,b.d-.65);
       for(const end of [-1,1]){
         const z=b.z+end*(b.d/2-.14);
         box('trim',b.x+side*(b.door/2+.08),2.85,z,.15,.64,.31);
         box(guide,b.x+side*(b.door/2+.08),3.04,z,.17,.065,.32);
       }
     }
     if(b.theme){
       // Pipes and cable tray are entirely above walkable headroom.
       box('orange',b.x+side*(b.w/2-.23),b.h-.82,b.z,.13,.13,b.d-.50);
       box('steel',b.x+side*(b.w/2-.23),b.h-1.05,b.z,.12,.10,b.d-.55);
       for(let j=0;j<bays;j++)box('trim',b.x+side*(b.w/2-.23),b.h-.82,b.z-b.d/2+(j+.5)*b.d/bays,.22,.24,.12);
     }
   }
 }
}
const CATWALK_FACES = [-1,1].map(side=>({
  x:CATWALK.x,y:CATWALK.y-.48,z:CATWALK.z+side*(CATWALK.d/2-1.35),w:2,h:.46,side,
  title:'PASSARELA',sub:'PÁTIO DE CARGA / NÍVEL 02',color:PALETTE.orange
}));
function catwalkFittings(box) {
  for(const b of CATWALK_SOLIDS){
    const paint=b.kind==='screen'?'blue':b.kind==='rail'?'dark':b.kind==='step'?'steel':'trim';
    box(paint,b.x,b.y+b.h/2,b.z,b.w,b.h,b.d);
    if(b.kind==='screen')box('trim',b.x,b.y+b.h-.035,b.z,b.w+.026,.07,b.d);
    if(b.kind==='rail'){
      box('orange',b.x,b.y+b.h-.04,b.z,b.w+.018,.08,b.d);
    }else if(b.kind==='step'){
      const edge=b.z+Math.sign(b.z-CATWALK.z)*(b.d/2-.034);
      box('trim',b.x,b.h-.017,edge,b.w-.19,.036,.076);
      for(const side of [-1,1])box('orange',b.x+side*(b.w/2-.34),b.h-.033,edge,.32,.07,.084);
    }
  }
  const {x,y,z,w,d}=CATWALK;
  for(const side of [-1,1]){
    box('blue',x+side*(w/2-.05),y-.29,z,.14,.25,d);
    box('orange',x+side*(w/2-.20),y+.012,z,.11,.024,d);
    box('trim',x+side*(w/2-.52),y-.32,z,.17,.17,d-.3);
    box('white',x,y-.24,z+side*1.85,1.6,.075,.16);
    box('aqua',x,y-.28,z+side*1.85,1.42,.016,.095);
  }
}
function mountCatwalk(a) {
  const pieces=[];
  catwalkFittings((...part)=>pieces.push(part));
  const geometry=a.cube.clone();
  geometry.boundingSphere=new T.Sphere(new T.Vector3(CATWALK.x,1.75,CATWALK.z),8.5);
  const material=weathered(new T.MeshStandardMaterial({roughness:.63,metalness:.26}),{detail:a.detail,scale:1.6});
  const mesh=new T.InstancedMesh(geometry,material,pieces.length);
  const dummy=new T.Object3D(), color=new T.Color();
  for(const [i,[ink,x,y,z,w,h,d]] of pieces.entries()){
    dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.updateMatrix();
    mesh.setMatrixAt(i,dummy.matrix);
    mesh.setColorAt(i,color.set(PALETTE[ink]).convertSRGBToLinear());
  }
  mesh.frustumCulled=true;mesh.castShadow=true;mesh.receiveShadow=true;
  a.scene.add(mesh);
  for(const b of CATWALK_FACES)a.sign(b.x,b.y,b.z,b.w,b.h,b.side>0?0:Math.PI,b.title,b.sub,'orange','P7');
}
function towerFittings(part){
  const {x,z,w,d}=CONTROL_TOWER;
  part('box','trim',x,3,z,w,6.4,d);
  part('box','concrete',x,8.1,z,3,5.3,3.15);
  part('box','deep',x,10.6,z,6.6,1.25,4.9);
  part('box','glass',x,11.58,z,6.2,1.2,4.4);
  part('box','white',x,12.33,z,7.15,.36,5.32);
  part('box','coral',x-2.74,10.64,z+2.47,.58,.23,.09);
  for(let k=0;k<6;k++)part('box','steel',x-2.55+k*1.01,11.57,z+2.23,.09,1.14,.12);
  part('cylinder','trim',x-.7,14.8,z,.12,4.9,.12);
  part('cylinder','steel',x-.7,14.1,z,1.07,.13,1.07);
  part('cylinder','coral',x-.7,17.32,z,.18,.20,.18);
}
function environment(a) {
  const y=new Yard(a), bx=BOUNDS.x,bz=BOUNDS.z, r=rng(788);

  const deck=bakedSurface('deck',deckTexture); deck.wrapS=deck.wrapT=T.RepeatWrapping; deck.repeat.set(bx/3,bz/3);
  deck.anisotropy=Math.min(8,a.renderer.capabilities.getMaxAnisotropy());
  const bumps=bakedSurface('normals',deckNormals); bumps.wrapS=bumps.wrapT=T.RepeatWrapping; bumps.repeat.copy(deck.repeat); bumps.anisotropy=deck.anisotropy;
  const floor=new T.Mesh(new T.PlaneGeometry(bx*2+1,bz*2+1),weathered(new T.MeshStandardMaterial({
    map:deck,normalMap:bumps,normalScale:new T.Vector2(.64,.64),roughness:.74,metalness:.09,envMapIntensity:.38}),{scale:.7,wear:1,detail:a.detail}));
  floor.rotation.x=-Math.PI/2; floor.receiveShadow=true; a.scene.add(floor);
  if(a.mill){
    floor.material.color.setHex(0x8c7770);
    buildMill(a,y);
    const first=a.scene.children.length;
    y.finish();mountSigns(a);
    a.structures=a.scene.children.slice(first);
    a.drawHorde=hordeRenderer(a);a.drawChain=millBlast(a);
    return;
  }
  reactorLandmarks((shape,...args)=>y[shape](...args));
  const sky=new T.Mesh(new T.SphereGeometry(330,32,16),new T.ShaderMaterial({vertexShader:skyVS,fragmentShader:skyFS,side:T.BackSide,depthWrite:false}));
  sky.renderOrder=-5; a.scene.add(sky); a.sky=sky;
  a.reflections(sky.material);
  a.water=water(a.scene.fog,a.sun.position,a.detail); a.scene.add(a.water);
  void r;
  // Jagged islands form a continuous horizon in every direction.
  const ridge=[],colors=[];
  for(let j=0;j<112;j++){
    const angle=TAU*j/112, next=TAU*(j+1)/112;
    const peak=t=>1.5+2.8*Math.pow(.5+.5*Math.sin(t*5.2+.1),2)+1.6*Math.sin(13*t)+1.05*Math.sin(32*t);
    const rad=178, p=[rad*Math.cos(angle),peak(angle)*1.7,rad*Math.sin(angle)], q=[rad*Math.cos(next),peak(next)*1.7,rad*Math.sin(next)];
    ridge.push(...p,...q,q[0],-2.3,q[2], ...p,q[0],-2.3,q[2],p[0],-2.3,p[2]);
    for(let n=0;n<6;n++)colors.push(.29,.46,.48);
  }
  const ridgeGeo=new T.BufferGeometry();ridgeGeo.setAttribute('position',new T.Float32BufferAttribute(ridge,3));ridgeGeo.setAttribute('color',new T.Float32BufferAttribute(colors.map((c,i)=>c*[.62,.66,.58][i%3]),3));
  ridgeGeo.computeVertexNormals();
  a.scene.add(new T.Mesh(ridgeGeo,weathered(new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.95,metalness:0}),{scale:.35,wear:1,detail:a.detail})));
  // The elevated port-control cabin is visible over the workshops from the approach.
  towerFittings((shape,...args)=>y[shape](...args));
  a.sign(CONTROL_TOWER.x,8.15,CONTROL_TOWER.z+1.61,2.15,1.12,0,'07','CONTROLE','pale','MA');
  // A nearby research pier, coastal control tower and container cranes frame the dock.
  crane(y,-46,-62,1.30,1);crane(y,50,-68,.96,-1);crane(y,-47,40,.83,-1);crane(y,48,58,1.05,1);
  for(const [x,z,s] of [[-30,-66,1],[52,12,.8],[2,-70,1.2],[-50,6,.68],[22,66,.82],[-24,68,.9]]){
    y.box('trim',x,-.05,z,11*s,2.6,9*s);
    y.box('side',x,2.1*s,z,8.4*s,3.6*s,6.8*s);
    y.box('deep',x,3.9*s,z,8.8*s,.4*s,7.05*s);
    for(let j=0;j<6;j++)y.box('glass',x+(j-2.5)*1.2*s,2.85*s,z+3.42*s,.99*s,.7*s,.08);
    y.box('steel',x+2.5*s,4.9*s,z,1.2*s,2.1*s,1.1*s);
    y.cylinder('trim',x+2.5*s,6.8*s,z,.16*s,2.1*s,.16*s);
  }
  for(const [x,z,h] of [[24,-76,11],[64,-46,13],[-66,-14,12],[62,38,10],[-62,52,12]]){
    y.cylinder('side',x,h*.5-1.8,z,.44,h,.44);
    y.cylinder('white',x,h-1.8,z,.62,.65,.62,Math.PI/2,0,0);
    for(let k=0;k<3;k++){
      const ang=k*TAU/3+.2;
      y.beam([x,h-1.8,z+.24],[x+Math.sin(ang)*4.3,h-1.8+Math.cos(ang)*4.3,z+.45],'white',.17);
    }
  }
  // Perimeter rails lie outside the gameplay boundary.
  for(const side of [-1,1]){
    for(const sx of [-1,1])y.box('trim',sx*bx*.51,-1.0,side*(bz+.34),bx*1.03,1.9,.5);
    y.box('trim',side*(bx+.34),-1,0,.5,1.9,bz*2.02);
    for(const h of [.42,.94]) {
      y.box('trim',side*(bx+.35),h,0,.07,.07,bz*2+.69);
      y.box('trim',0,h,side*(bz+.35),bx*2+.69,.07,.07);
    }
    for(let z=-bz;z<=bz;z+=3)y.box('steel',side*(bx+.35),.47,z,.09,.98,.09);
    for(let x=-bx;x<=bx;x+=3)y.box('steel',x,.47,side*(bz+.35),.09,.98,.09);
    y.box('white',side*(bx-.45),.007,0,.11,.013,bz*2);
    for(let j=-bz+1;j<bz;j+=1.12)y.box('orange',side*(bx-.22),.011,j,.22,.015,.48);
    for(let x=-bx+.6;x<bx;x+=1.18)y.box('orange',x,.012,side*(bz-.24),.50,.018,.26);
    // Offset access lanes and inset linear drains.
    for(const x of [-9,9])y.box('white',x,.007,side*11,.095,.014,20);
    for(const x of [-3.25,3.25]){
      y.box('trim',x,.011,side*11,.22,.014,20);
      for(let j=1;j<21;j+=.63)y.box('dark',x,.021,side*j,.18,.014,.115);
    }
  }
  for(const [x,z,sgn] of [[-11,15,-1],[10.7,15,1],[-11,-18,-1],[10.7,-18,1]]){
    const col=sgn<0?'lime':'coral';
    for(const k of [0,1])for(const side of [-1,1])y.box(col,x+side*.34,.018,z+k*.58,.20,.014,1.06,0,-side*.76,0);
  }
  routeOverlay(a);
  interiorFittings((...args)=>y.box(...args));
  mountCatwalk(a);
  for(const b of INTERIORS)for(const side of [-1,1])a.sign(b.x,3.8,b.z+side*(b.d/2+.02),3.2,.72,side>0?0:Math.PI,b.code,b.theme==='pump'?'BOMBAS / ENERGIA':b.theme==='warehouse'?'ARMAZÉM / CAIS':'GALPÃO / PASSAGEM',b.ink,b.code);
  harborFittings((...args)=>y.box(...args));
  // Service conduits and cable trays remain inside the existing roof footprints.
  for(const b of BLOCKS.filter(b=>b.kind==='building')){
    const col=b.x<0?'lime':'coral';
    for(const side of [-1,1]){
      y.box('steel',b.x+side*(b.w/2-.22),b.h+.18,b.z,.11,.14,b.d-.38);
      for(let z=b.z-b.d/2+.45;z<b.z+b.d/2-.25;z+=1.4)
        y.box('trim',b.x+side*(b.w/2-.22),b.h+.10,z,.19,.24,.12);
      y.box(col,b.x+side*(b.w/2-.16),b.h+.03,b.z,.12,.08,b.d-.36);
    }
    y.box('dark',b.x,b.h+.34,b.z+b.d*.20,1.55,.65,1.1);
    for(let j=0;j<5;j++)y.box('trim',b.x-.55+j*.27,b.h+.68,b.z+b.d*.20,.10,.06,.93);
  }
  // Each beacon sits flat so that players can walk through the capture point.
  for(const site of SITES){
    const col=site.id==='A'?'lime':'coral';
    y.cylinder('dark',site.x,.017,site.z,3.35,.028,3.35);
    y.cylinder('trim',site.x,.035,site.z,2.76,.02,2.76);
    y.cylinder('steel',site.x,.052,site.z,2.39,.02,2.39);
    for(let j=0;j<16;j++){
      const t=j*TAU/16;
      y.box(col,site.x+Math.sin(t)*1.55,.047,site.z+Math.cos(t)*1.55,.38,.024,.1,0,t,0);
    }
    a.groundText(site.x,site.z,site.id,1.95,1.95,col==='lime'?PALETTE.lime:PALETTE.coral);
  }
  for (const [i,b] of BLOCKS.entries())buildBlock(a,y,b,i);
  const divider=REACTOR_DIVIDER;
  for(const side of [-1,1]){
    const x=divider.x+side*(divider.w/2+.10), face=side*Math.PI/2;
    a.sign(x,2.7,divider.z,4.1,1.08,face,'ROTA DE RETOMADA',
      side<0?'NORTE ←  /  PASSARELA →':'PASSARELA ←  /  NORTE →','pale','M1');
  }
  // Each reactor carries its own letter, facing the attackers' approach and the centre lane.
  a.sign(-21.9,3.2,-11.6,3.6,1.05,0,'REATOR A','NÚCLEO  /  SETOR 01','lime','A');
  a.sign(-19.55,3.2,-14,3.6,1.05,Math.PI/2,'REATOR A','NÚCLEO  /  SETOR 01','lime','A');
  a.sign(22,3.2,-12.5,2.4,.8,0,'REATOR B','NÚCLEO  /  SETOR 02','coral','B');
  a.sign(20.6,3.2,-14,2.4,.8,-Math.PI/2,'REATOR B','NÚCLEO  /  SETOR 02','coral','B');
  const fasciaX=2;
  y.box('concrete',fasciaX,5.30,-69.25,10,.87,2.8);
  a.sign(fasciaX,4.55,-65.80,8.9,2.45,0,'MARÉ ALTA','ESTAÇÃO COSTEIRA','lime','07');
  // Long low hangar behind the south spawn holds the squad identification board.
  y.box('concrete',-4,2.55,bz+10,15,5.1,5.4);
  y.box('deep',-4,4.95,bz+10,15.4,.72,5.7);
  a.sign(-4,3.1,bz+7.23,7.1,1.9,signAngle,'DOCA 07','OPERAÇÃO SPEC HERO','pale','S7');
  for(const side of [-1,1]){
    const x=side*(bx+2.3);
    for(const z of [-40,-16,15,40]) {
      y.box('steel',x,3.4,z,.25,6.8,.23);
      y.box('white',x-side*.57,6.8,z,1.35,.20,.38);
      y.box('aqua',x-side*.57,6.68,z,1.0,.06,.26);
    }
  }
  y.finish();
  // Both approaches reuse the same hazard decal in the sign atlas.
  for(const side of [-1,1])a.signs.push({flat:true,x:CATWALK.x,y:.012,z:CATWALK.z+side*7.75,
    w:3.72,h:.62,copy:['','','hazard','']});
  mountSigns(a);
}
function gunProfile(points,width,material,bevel=.017) {
  // Profile coordinates run along the bore and upward. Extrusion spans left to right.
  const shape=new T.Shape();
  points.forEach(([forward,up],i)=>i?shape.lineTo(forward,up):shape.moveTo(forward,up));shape.closePath();
  const geo=new T.ExtrudeGeometry(shape,{depth:width,bevelEnabled:bevel>0,bevelThickness:bevel,bevelSize:bevel,bevelSegments:1,steps:1});
  geo.translate(0,0,-width/2); geo.rotateY(Math.PI/2);
  return new T.Mesh(geo,material);
}
// Each weapon uses an independent silhouette, volumes and finish. Only the hands and basic geometry are shared.
function weapon(a,id) {
  const root=new T.Group(), art=WEAPON_ART[id]||WEAPON_ART.service;
  const accent=art.accent, profile=WEAPON_MOTION[id], pistol=id==='service'||id==='arc';
  const magazine=new T.Group(),bolt=new T.Group();root.add(magazine,bolt);
  const all=art.parts.flatMap(part=>part[1]);
  const min=Math.min(...all.map(p=>p[0])),max=Math.max(...all.map(p=>p[0]));
  const origin=pistol?96:94, unit=art.length/(max-min);
  const vert=art.sight/(66-22);
  const forward=x=>(x-origin)*unit, up=y=>(66-y)*vert;
  const box=(c,x,y,z,w,h,d,rx=0,ry=0,rz=0)=>{
    const m=new T.Mesh(a.cube,a.gear(c));m.position.set(x,y,z);m.scale.set(w,h,d);m.rotation.set(rx,ry,rz);root.add(m);return m;
  };
  const metal=(color)=>{
    if(!a.gears.has('weapon-'+color)){
      const mat=new T.MeshStandardMaterial({color:new T.Color(color).convertSRGBToLinear(),roughness:.45,metalness:.42,envMapIntensity:.6});
      a.gears.set('weapon-'+color,mat);
    }
    return a.gears.get('weapon-'+color);
  };
  const widths={service:[.115,.126,.104,.108,.096,.024],arc:[.164,.176,.181,.114,.12,.10,.027],fragment:[.14,.235,.246,.25,.17,.13,.19,.13,.026],carbine:[.11,.115,.17,.15,.091,.11,.12,.125,.183,.125,.026],smg:[.10,.16,.12,.08,.11,.13,.17,.07,.02],assault:[.11,.17,.14,.08,.09,.11,.13,.17,.07,.02],marksman:[.11,.14,.085,.10,.11,.10,.10,.105,.07,.02],heavy:[.16,.25,.21,.17,.12,.23,.26,.22,.09,.025]};
  art.parts.forEach(([color,pts],i)=>{
    // Sight markers are built separately as an open notch, not as a solid plate.
    if(i>=art.parts.length-2)return;
    const width=widths[id]?.[i]||.12;
    const emissive=color===accent||['#72dcea','#8dfff1','#b9f279','#ffd08c'].includes(color);
    const mesh=gunProfile(pts.map(([x,y])=>[forward(x),up(y)]),width,emissive?a.gear(color):metal(color),.006);
    (i===profile.mag?magazine:i===profile.bolt?bolt:root).add(mesh);
  });
  // Fine surface details make the service pistol, energy pistol, heavy converter and carbine readable at a glance.
  const detail=(color,x,y,w,h,depth)=>{for(const side of [-1,1])box(color,side*depth,up(y),-forward(x),.008,h,w);};
  if(id==='service'){
    for(let i=0;i<5;i++)detail('dark',68+i*3,39,.007,.038,.069);
    detail('trim',142,51,.047,.023,.062);
  }else if(id==='arc'){
    for(let i=0;i<4;i++)detail('aqua',101+i*12,48,.02,.027,.10);
    detail('white',166,68,.058,.018,.09);
  }else if(id==='fragment'){
    for(let i=0;i<4;i++)detail('dark',150+i*13,35,.028,.028,.126);
    for(const side of [-1,1])box('orange',side*.127,up(55),-forward(148),.02,.10,.24);
  }else if(id==='carbine'){
    for(let i=0;i<5;i++)detail('trim',165+i*12,50,.025,.022,.084);
    for(const side of [-1,1])box('lime',side*.095,up(50),-forward(113),.012,.055,.085,0,0,.15);
  }
  if(['smg','assault','marksman','heavy'].includes(id))for(let i=0;i<4;i++)detail('trim',160+i*13,48,.022,.022,id==='heavy'?.13:.085);
  // The sight has an open center, aligned to the existing ADS camera.
  const rear=forward(pistol?73:112),sight=art.sight;
  for(const side of [-1,1])box('steel',side*.052,sight-.018,-rear,.023,.05,.038);
  box('steel',0,sight-.048,-rear,.125,.021,.04);
  const tip=forward(max-10);
  box(accent,0,sight-.009,-tip,.019,.025,.028);
  if(profile.optic==='Reflexo'||profile.optic==='Holográfica'){
    const holo=profile.optic==='Holográfica',base=forward(pistol?100:128),width=holo?.15:.12;
    for(const side of [-1,1])box('dark',side*width/2,sight,-base,.016,.085,.05);
    if(holo)box('dark',0,sight+.045,-base,width,.014,.05);
    box(accent,0,sight-.006,-base,.011,.011,.008);
  }
  if(profile.optic==='Luneta'){
    const tube=new T.Mesh(new T.CylinderGeometry(.062,.052,.27,10,1,true),metal('#303b4c'));
    tube.rotation.x=Math.PI/2;
    tube.position.set(0,sight+.012,-forward(115));
    root.add(tube);
  }
  box('black',.02,-.12,.035,.15,.20,.19,-.25,0,-.10);
  box('deep',.07,-.31,.22,.18,.22,.43,-.30,0,-.12);
  if(!pistol){
    box('black',-.045,-.12,-forward(165),.15,.16,.19,-.1,0,.16);
    box('deep',-.12,-.31,-forward(110),.16,.22,.42,-.35,0,.23);
  }else{
    box('black',-.04,-.15,.10,.13,.16,.20,-.15,0,.20);
    box('deep',-.09,-.31,.25,.15,.21,.36,-.35,0,.18);
  }
  const flash=new T.Mesh(new T.OctahedronGeometry(1,0),new T.MeshBasicMaterial({color:new T.Color(art.accent).multiplyScalar(2.6),toneMapped:false}));
  flash.position.set(0,up(id==='service'?45:52),-forward(max)-.045);flash.scale.set(.086,.068,.19);flash.visible=false;root.add(flash);
  Object.assign(root.userData,{flash,magazine,bolt});return root;
}
// Every operator owns its materials so that a hit flash or a hologram fade never leaks onto others.
function avatar(a,hero,ally,holo=false) {
  const parent=new T.Group(), torso=new T.Group();parent.add(torso);
  const accent=holo?'aqua':(HERO[hero]||HERO.risco), team=holo?'aqua':ally?'lime':'coral', base=holo?'glass':'dark';
  const mats=new Map(), rim=ally||holo?null:'#ff4a2e';
  const material=color=>{
    if(!mats.has(color)){
      const tint=new T.Color(PALETTE[color]||color).convertSRGBToLinear();
      let m;
      if(holo)m=new T.MeshBasicMaterial({color:new T.Color(PALETTE.aqua).convertSRGBToLinear(),transparent:true,opacity:.34,
        blending:T.AdditiveBlending,depthWrite:false,toneMapped:false});
      else if(GLOW.includes(color))m=new T.MeshBasicMaterial({color:tint.multiplyScalar(ally?.8:1.35),toneMapped:false});
      else{
        const [rough,metal]=SURFACE[color]||[.38,.15];
        m=heroic(new T.MeshStandardMaterial({color:tint,roughness:rough*.85,metalness:metal}),rim);
      }
      mats.set(color,m);
    }
    return mats.get(color);
  };
  const box=(group,color,x,y,z,w,h,d,rx=0,ry=0,rz=0,geo=a.cube)=>{
    const mesh=new T.Mesh(geo,material(color)); mesh.position.set(x,y,z);mesh.scale.set(w,h,d);mesh.rotation.set(rx,ry,rz);
    mesh.castShadow=!holo;group.add(mesh);return mesh;
  };
  const heavy=hero==='duna',support=hero==='iris',body=heavy?.53:.40;
  box(torso,base,0,1.10,0,body,.49,.27,0,0,0,a.rounded);
  box(torso,accent,0,1.27,-.04,body*1.07,.24,.29,-.08,0,0,a.rounded);
  box(torso,'steel',0,.87,0,body*.94,.15,.24);
  const head=new T.Group();head.position.set(0,1.46,0);torso.add(head);
  box(head,base,0,.11,0,.27,.33,.27,0,0,0,a.sphere);
  box(head,accent,0,.23,.01,.29,.17,.28,-.11,0,0,a.sphere);
  box(head,team,0,.12,-.134,.232,.082,.036);
  box(torso,'trim',0,1.17,.18,.28,.36,.15);
  const articulate=!holo, arms=[];
  const pivot=(x,y,z)=>{const group=new T.Group();group.position.set(x,y,z);parent.add(group);return group;};
  for(const s of [-1,1]){
    if(articulate){
      const x=s*(body/2+.055),upper=pivot(x,1.32,0),lower=pivot(x,1.08,-.045),hand=pivot(x,.89,-.18);
      box(upper,accent,0,-.04,0,heavy?.26:.17,.245,.22,0,0,0,a.sphere);
      box(upper,team,0,-.043,-.104,heavy?.16:.103,.066,.026);
      box(upper,base,0,-.16,0,.125,.23,.14);
      box(lower,'steel',0,-.117,0,.128,.22,.135,0,0,0,a.rounded);
      box(hand,'dark',0,0,0,.12,.11,.145,0,0,0,a.rounded);
      arms.push({anchor:upper.position.clone(),groups:[upper,lower,hand],lengths:heavy?[.27,.255]:[.258,.24]});
      continue;
    }
    box(torso,accent,s*(body/2+.045),1.30,0,heavy?.26:.16,heavy?.24:.19,.29,0,0,s*.18,a.sphere);
    box(torso,team,s*(body/2+.07),1.31,-.143,heavy?.17:.10,.073,.023);
    box(torso,base,s*(body/2+.05),1.115,-.03,.13,.27,.14,-.32,0,s*.09);
    box(torso,base,s*(body/2+.025),1.04,-.17,.13,.14,.31,-.22,0,s*.22);
    if(support)box(torso,accent,s*.21,1.34,.19,.07,.49,.10,0,0,-s*.28);
  }
  const gun=articulate?pivot(.14,1.1,-.25):torso;
  const weaponY=articulate?0:1.1, weaponX=articulate?0:.14;
  box(gun,'steel',weaponX,weaponY,articulate?-.14:-.35,.12,.15,heavy?.52:.45);
  box(gun,accent,weaponX,weaponY+.01,articulate?-.36:-.56,.089,.075,.19);
  // Preserve each operator's silhouette from behind as well as from the front.
  if(heavy){
    for(const side of [-1,1])box(torso,'steel',side*.32,1.31,.08,.16,.32,.32,0,0,side*.17);
    box(torso,team,0,1.29,.28,.34,.06,.035);
  }else if(support){
    for(const side of [-1,1]){
      box(torso,'white',side*.23,1.42,.20,.08,.55,.11,0,0,-side*.34);
      box(torso,team,side*.31,1.63,.20,.10,.12,.12);
    }
  }else{
    box(torso,'deep',0,1.18,.23,.34,.34,.18);
    for(const side of [-1,1])box(torso,team,side*.084,1.23,.333,.055,.19,.024,0,0,-side*.44);
  }
  const legs=[], legChains=[];
  for(const sign of [-1,1]){
    const x=sign*body*.26,leg=pivot(x,.86,.01);
    legs.push(leg);
    box(leg,base,0,-.19,0,heavy?.20:.17,.36,.21);
    if(articulate){
      const shin=pivot(x,.47,.01),ankle=pivot(x,.09,.01);
      box(shin,'steel',0,-.025,-.025,.17,.15,.22);
      box(shin,base,0,-.19,0,.14,.30,.17);
      box(ankle,'dark',0,-.02,-.044,.17,.14,.29);
      legChains.push({anchor:leg.position.clone(),groups:[leg,shin,ankle],lengths:[.39,.38]});
    }else{
      box(leg,'steel',0,-.40,-.02,.17,.15,.22);
      box(leg,base,0,-.59,0,.14,.27,.17);
      box(leg,'dark',0,-.78,-.044,.17,.14,.29);
    }
  }
  parent.userData={torso,legs,bodyParts:[...parent.children],mats:[...mats.values()],
    motionTarget:articulate?{hip:torso,head,arms,legs:legChains,gun,gunLength:heavy?1.12:1}:null};
  return parent;
}
export function makeOperatorPreviewActor(hero){
  const geometry={cube:new T.BoxGeometry(1,1,1),rounded:roundedBox(.18),sphere:new T.SphereGeometry(.5,18,12)};
  const actor=avatar(geometry,hero,true);
  const rig=new OperatorRetarget(T,actor.userData.motionTarget);
  return {
    root:actor,rig,
    update(player,state,dt,motion,reduced,dead){rig.update(player,state,dt,motion,reduced,dead);},
    dispose(){rig.dispose();Object.values(geometry).forEach(g=>g.dispose());actor.userData.mats.forEach(m=>m.dispose());}
  };
}
// Name and health above each operator: always for allies, briefly after damage for rivals.
function nameplate(){
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=56;
  const map=new T.CanvasTexture(canvas);map.encoding=T.sRGBEncoding;
  const sprite=new T.Sprite(new T.SpriteMaterial({map,depthWrite:false,depthTest:false,toneMapped:false,transparent:true,sizeAttenuation:false}));
  sprite.scale.set(.27,.06,1);sprite.position.y=2.2;sprite.renderOrder=4;sprite.userData={canvas,map,key:''};
  return sprite;
}
function paintPlate(plate,p,ally,max){
  const hp=Math.max(0,Math.ceil(p.hp)),key=hp+'|'+p.name+'|'+ally;
  if(plate.userData.key===key)return;
  plate.userData.key=key;
  const g=plate.userData.canvas.getContext('2d'),w=256,ink=ally?PALETTE.lime:PALETTE.coral;
  g.clearRect(0,0,w,56);
  g.font='bold 20px Arial';g.textAlign='center';g.fillStyle='#0b1622';g.fillText(String(p.name).toUpperCase(),w/2+1,21,240);
  g.fillStyle=ally?'#eaffd0':'#ffe2da';g.fillText(String(p.name).toUpperCase(),w/2,20,240);
  const x=28,width=200,segments=Math.max(1,Math.round(max/25)),gap=2,seg=(width-gap*(segments-1))/segments,full=hp/max*segments;
  for(let i=0;i<segments;i++){
    const fill=clamp(full-i,0,1);
    g.fillStyle='rgba(8,18,28,.75)';g.fillRect(x+i*(seg+gap),30,seg,14);
    if(fill>0){g.fillStyle=ink;g.fillRect(x+i*(seg+gap),30,seg*fill,14);}
  }
  plate.userData.map.needsUpdate=true;
}
export class Arena {
  constructor(canvas,{quality='alto',mill=false}={}) {
    this.mill=mill;
    this.qualityKey=qualityOf(quality);this.canvas=canvas;this.clock=0;this.defaults=new Map();this.gears=new Map();this.signs=[];this.players=new Map();this.fx=new Map();this.weapons=new Map();this.actorCache=new Map();
    this.siteSigns=[];this.objectiveSigns=new Map();this.dynamic=1;this.frames=[];this.lastAdjust=0;this.seen=new Map();this.drawSize=new T.Vector2();
    const antialias=QUALITY[this.qualityKey].msaa>0;
    let context;
    try { context=T && (canvas.getContext('webgl2',{antialias,alpha:false,powerPreference:'high-performance'}) || canvas.getContext('webgl',{antialias,alpha:false})); } catch {}
    if(!context){this.software=new DeckView(canvas,mill);return;}
    try { this.renderer=new T.WebGLRenderer({canvas,context,antialias,alpha:false}); }
    catch { this.software=new DeckView(canvas,mill);return; }
    const gl=this.renderer;
    gl.outputEncoding=T.sRGBEncoding;gl.autoClear=false;
    gl.toneMapping=T.ACESFilmicToneMapping;gl.toneMappingExposure=.82;
    gl.shadowMap.type=T.PCFSoftShadowMap;
    this.detail={enabled:{value:false},tile:{value:detailTexture()}};
    this.scene=new T.Scene();this.scene.fog=new T.FogExp2(0xc5d5d2,.0056);
    this.camera=new T.PerspectiveCamera(71,1,.055,420);
    this.weaponScene=new T.Scene();this.weaponCamera=new T.PerspectiveCamera(53,1,.035,6);
    this.cube=new T.BoxGeometry(1,1,1);this.rounded=roundedBox(.18);
    this.sphere=new T.SphereGeometry(.5,18,12);
    this.gate=new T.Mesh(this.cube,weathered(new T.MeshStandardMaterial({color:new T.Color(0xeb9859).convertSRGBToLinear(),metalness:.45,roughness:.5}),{detail:this.detail}));
    this.gate.scale.set(GATE.w,GATE.h,GATE.d);this.gate.castShadow=this.gate.receiveShadow=true;
    this.scene.add(this.gate);
    this.cylinder=new T.CylinderGeometry(.5,.5,1,20);
    this.dot=new T.OctahedronGeometry(1,0);this.ring=new T.RingGeometry(.95,1,48);
    for(const scene of [this.scene,this.weaponScene]){
      scene.add(new T.HemisphereLight(0xe4f8ff,0x8f9a96,.42));
      const sun=new T.DirectionalLight(0xffe8c4,1.75);sun.position.set(-64,84,56);scene.add(sun);
      if(scene===this.scene)this.sun=sun;
    }
    const shadow=this.sun.shadow.camera;
    Object.assign(shadow,{left:-44,right:44,top:60,bottom:-60,near:20,far:220});shadow.updateProjectionMatrix();
    this.sun.shadow.bias=-.00035;this.sun.shadow.normalBias=.025;
    const rim=new T.DirectionalLight(0x8acbeb,.7);
    rim.position.set(26,16,-35);this.scene.add(rim);
    this.fakeShadows=new T.Group();this.shadowVertices=[];this.scene.add(this.fakeShadows);
    this.setQuality(quality);
    this.sparks=new Sparks(QUALITY[this.qualityKey].sparks);this.scene.add(this.sparks.points);
    environment(this);
    this.mountFloorShadows();
    this.core=new T.Group();
    this.objectiveEnergy=new T.MeshBasicMaterial({color:0xc8f557,toneMapped:false});
    const makeObjective=recipe=>{
      const group=new T.Group();
      for(const p of recipe){
        const geo=p.shape==='crystal'?this.dot:p.shape==='cylinder'?this.cylinder:p.shape==='rounded'?this.rounded:this.cube;
        const mesh=new T.Mesh(geo,p.ink==='energy'?this.objectiveEnergy:this.mat(p.ink));
        mesh.position.set(p.x,p.y,p.z);mesh.scale.set(p.w,p.h,p.d);
        group.add(mesh);
      }
      return group;
    };
    this.coreBody=makeObjective(CORE_MODEL);
    this.capsuleBody=makeObjective(CAPSULE_MODEL);
    this.core.add(this.coreBody,this.capsuleBody);
    this.scene.add(this.core);
    this.blast=new WebGLBlast(T,this);
  }
  // Applies a preset. Shadow and bloom changes recompile only what they affect.
  setQuality(key){
    if(this.software){this.qualityKey=qualityOf(key);return;}
    key=qualityOf(key);const q=QUALITY[key],gl=this.renderer;
    const shadowsChanged=gl.shadowMap.enabled!==!!q.shadows || this.sun.shadow.mapSize.x!==q.shadows;
    this.qualityKey=key;this.dynamic=1;this.frames.length=0;
    this.detail.enabled.value=key==='baixo'||key==='medio';
    gl.shadowMap.enabled=!!q.shadows;this.sun.castShadow=!!q.shadows;
    if(!q.shadows || this.sun.shadow.mapSize.x!==q.shadows){
      this.sun.shadow.map?.dispose();this.sun.shadow.map=null;
      if(q.shadows)this.sun.shadow.mapSize.set(q.shadows,q.shadows);
    }
    this.fakeShadows.visible=!q.shadows;
    if(!q.bloom && this.post){this.post.dispose();this.post=null;}
    if(q.bloom && !this.post)this.post=new PostFX(gl);
    this.post?.setSamples(q.msaa);
    if(shadowsChanged)this.scene.traverse(o=>{for(const m of [].concat(o.material||[]))m.needsUpdate=true;});
    this.applyRatio();
  }
  applyRatio(){
    const q=QUALITY[this.qualityKey];
    this.renderer.setPixelRatio(Math.max(.5,Math.min(window.devicePixelRatio||1,q.ratio)*this.dynamic));
    this.width=this.height=0;
  }
  // Image-based reflections come from the same sky the player sees, filtered once at load.
  reflections(skyMaterial){
    const pm=new T.PMREMGenerator(this.renderer),stage=new T.Scene();
    stage.add(new T.Mesh(new T.SphereGeometry(50,32,16),skyMaterial));
    const ground=new T.Mesh(new T.CircleGeometry(48,24),new T.MeshBasicMaterial({color:new T.Color(0x3d6670).convertSRGBToLinear(),toneMapped:false}));
    ground.rotation.x=-Math.PI/2;ground.position.y=-3;stage.add(ground);
    this.environmentTarget=pm.fromScene(stage,0,.1,100);
    this.envMap=this.environmentTarget.texture;pm.dispose();ground.geometry.dispose();ground.material.dispose();
    this.scene.environment=this.weaponScene.environment=this.envMap;
  }
  mat(key) {
    if(!this.defaults.has(key)){
      const color=new T.Color(PALETTE[key]||key).convertSRGBToLinear();
      if(GLOW.includes(key))this.defaults.set(key,new T.MeshBasicMaterial({color:color.multiplyScalar(1.2),toneMapped:false}));
      else{
        const [roughness,metalness,scale,wear]=SURFACE[key]||[.7,.1,1,1];
        this.defaults.set(key,weathered(new T.MeshStandardMaterial({color,roughness,metalness,envMapIntensity:key==='glass'?1.2:.6}),{scale,wear,detail:this.detail,panel:key==='concrete'||key==='blue'||key==='deep'}));
      }
    }
    return this.defaults.get(key);
  }
  // First-person gear sits near the origin of its own scene, so it skips the world-space wear.
  gear(key){
    if(!this.gears.has(key)){
      const color=new T.Color(PALETTE[key]||key).convertSRGBToLinear();
      const [roughness,metalness]=SURFACE[key]||[.4,.2];
      this.gears.set(key,GLOW.includes(key)||key.startsWith('#')?new T.MeshBasicMaterial({color:color.multiplyScalar(1.3),toneMapped:false}):
        new T.MeshStandardMaterial({color:key==="white"?color.multiplyScalar(.5):color,roughness:roughness*.8+.1,metalness,envMapIntensity:.7}));
    }
    return this.gears.get(key);
  }
  sign(x,y,z,w,h,yaw,title,sub,theme,number){
    this.signs.push({x,y,z,w,h,yaw,copy:[title,sub,theme,number]});
  }
  groundText(x,z,label,w,h,col){
    const map=surface(256,256,(g)=>{g.fillStyle=col;g.textAlign='center';g.textBaseline='middle';g.font='900 201px Arial';g.fillText(label,128,134);});
    const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
    m.rotation.x=-Math.PI/2;m.position.set(x,.071,z);this.scene.add(m);
    const icon=surface(128,128,g=>{
      g.translate(64,64);g.fillStyle='rgba(21,47,61,.92)';g.strokeStyle=col;g.lineWidth=4;
      g.beginPath();g.moveTo(0,-56);g.lineTo(56,0);g.lineTo(0,56);g.lineTo(-56,0);g.closePath();g.fill();g.stroke();
      g.fillStyle=col;g.textAlign='center';g.textBaseline='middle';g.font='bold 62px Arial';g.fillText(label,0,4);
    });
    const sprite=new T.Sprite(new T.SpriteMaterial({map:icon,depthWrite:false}));sprite.scale.set(1.03,1.03,1);sprite.position.set(x,2.65,z);this.scene.add(sprite);this.siteSigns.push(sprite);
  }
  updateObjectives(state,viewer) {
    for (const sign of this.siteSigns) sign.visible=!state.mode || state.mode==='ruptura';
    for (const sign of this.objectiveSigns.values()) sign.visible=false;
    for (const marker of objectiveMarkers(state,viewer)) {
      const key=marker.label+'|'+marker.color;
      let sign=this.objectiveSigns.get(key);
      if (!sign) {
        sign=new T.Group();
        const ring=new T.Mesh(this.ring,this.mat(marker.color));
        ring.rotation.x=-Math.PI/2;ring.position.y=.11;sign.add(ring);
        const texture=surface(384,96,(g,w,h)=>{
          g.fillStyle='#162d3f';g.fillRect(0,0,w,h);
          g.fillStyle=PALETTE[marker.color];g.fillRect(0,0,w,6);
          g.font='bold 46px Arial';g.textAlign='center';g.textBaseline='middle';g.fillText(marker.label,w/2,h/2+3,w-24);
        });
        const tag=new T.Sprite(new T.SpriteMaterial({map:texture,depthTest:false,depthWrite:false}));
        tag.scale.set(3,.75,1);tag.position.y=3.3;tag.renderOrder=3;sign.add(tag);
        this.scene.add(sign);this.objectiveSigns.set(key,sign);
      }
      if(state.outbreak){
        const size=Math.max(1,Math.hypot(viewer.x-marker.x,viewer.z-marker.z)/16);
        sign.children[1].scale.set(3*size,.75*size,1);
        sign.children[1].position.y=2.8+size;
        sign.children[1].material.fog=false;
      }
      sign.visible=true;sign.position.set(marker.x,marker.y||0,marker.z);
      sign.children[0].scale.setScalar(marker.radius || 0);
    }
  }
  shadow(x,z,w,d,h) {
    const L=x-w/2,R=x+w/2,F=z+d/2,B=z-d/2,dx=h*.65,dz=-h*.58;
    const outline=[[L,F],[R,F],[R+dx,F+dz],[R+dx,B+dz],[L+dx,B+dz],[L,B]];
    for(let j=1;j<outline.length-1;j++){
      for(const k of [0,j,j+1])this.shadowVertices.push(outline[k][0],.024,outline[k][1]);
    }
  }
  mountFloorShadows(){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(this.shadowVertices,3));
    this.shadowVertices.length=0;
    const mat=new T.MeshBasicMaterial({color:0x1c394c,transparent:true,opacity:.21,side:T.DoubleSide,depthWrite:false});
    const mesh=new T.Mesh(geo,mat);mesh.renderOrder=1;this.fakeShadows.add(mesh);
  }
  resize(){
    const w=this.canvas.clientWidth||window.innerWidth,h=this.canvas.clientHeight||window.innerHeight;
    if(w===this.width&&h===this.height)return;
    this.width=w;this.height=h;this.renderer.setSize(w,h,false);
    for(const c of [this.camera,this.weaponCamera]){c.aspect=w/Math.max(1,h);c.updateProjectionMatrix();}
  }
  actor(p,ally){
    const key=p.id+'|'+p.hero+'|'+ally;
    if(!this.actorCache.has(key)){
      const o=avatar(this,p.hero,ally);o.userData.plate=nameplate();o.add(o.userData.plate);
      this.actorCache.set(key,o);
    }
    return this.actorCache.get(key);
  }
  updatePlayers(state,local,dt,reduced=false){
    const shown=new Set(), t=1-Math.exp(-24*dt);
    for(const p of state.players){
      if(p.id===local.id || p.connected===false)continue;
      const ally=p.team===local.team, o=this.actor(p,ally), was=this.seen.get(p.id);
      if(was?.alive && !p.alive && state.detonation?.tick!==p.damageTick)this.sparks.burst(was.x,1.1,was.z,ally?PALETTE.lime:PALETTE.coral,28,4.6);
      this.seen.set(p.id,{alive:p.alive,x:o.position.x,z:o.position.z});
      if(!p.alive){
        if((o.userData.operatorModel||o.userData.retarget?.sampler)&&this.players.has(o)){
          if(was?.alive)o.userData.deathLeft=.92;
          o.userData.deathLeft=Math.max(0,(o.userData.deathLeft||0)-dt);
          if(o.userData.deathLeft>0){
            o.userData.plate.visible=false;
            o.position.set(p.x,p.y||0,p.z);
            if(o.userData.operatorModel)tickOperatorModel(o,p,state,dt,{},reduced,true);
            else o.userData.retarget.update(p,state,dt,{},reduced,true);
            shown.add(o);
          }
        }
        if(!o.userData.operatorModel&&!o.userData.retarget?.sampler&&p.damageTick>=0&&
            this.players.has(o)&&state.tick-p.damageTick<48){
          o.userData.plate.visible=false;
          o.position.set(p.x,p.y||0,p.z);
          o.rotation.x=-(reduced?1:Math.min(1,(state.tick-p.damageTick)/18))*1.36;
          shown.add(o);
        }
        continue;
      }
      o.rotation.x=0;
      o.userData.deathLeft=0;
      shown.add(o);
      const flash=Math.max(0,1-(state.tick-(p.damageTick??-1e9))/9)*.55;
      if(o.userData.flash!==flash){o.userData.flash=flash;for(const m of o.userData.mats)if(m.userData.flash)m.userData.flash.value=flash;}
      const plate=o.userData.plate,max=HEROES[p.hero]?.hp||200;
      plate.visible=ally || state.tick-(p.damageTick??-1e9)<180;
      if(plate.visible)paintPlate(plate,p,ally,max);
      if(!this.players.has(o)){
        this.scene.add(o);this.players.set(o,{pace:0,poseWait:0,motion:{}});o.position.set(p.x,p.y||0,p.z);o.rotation.y=p.yaw||0;
      }
      o.scale.y=stanceScale(p);
      const tilt=(p.stair||0)*.045+(p.moveMode==='slide'?.16:p.moveMode==='vault'?-.09:p.moveMode==='sprint'?-.055:0);
      o.rotation.x=reduced?0:tilt;
      const walk=this.players.get(o), prevX=o.position.x,prevY=o.position.y,prevZ=o.position.z;
      const x=p.x-prevX,y=(p.y||0)-prevY,z=p.z-prevZ;
      const snap=x*x+y*y+z*z>13, blend=snap?1:t;
      o.position.set(prevX+x*blend,prevY+y*blend,prevZ+z*blend);
      const delta=Math.atan2(Math.sin((p.yaw||0)-o.rotation.y),Math.cos((p.yaw||0)-o.rotation.y));
      o.rotation.y+=delta*t;
      const dx=x*blend,dz=z*blend,dy=y*blend,travel=Math.hypot(dx,dy,dz);
      const yaw=p.yaw||0,sine=Math.sin(yaw),cosine=Math.cos(yaw),seconds=Math.max(dt,.001);
      const motion=walk.motion;
      motion.speed=snap?0:Math.min(7,Math.hypot(dx,dz)/seconds);
      motion.side=snap?0:(dx*cosine-dz*sine)/seconds;motion.forward=snap?0:(-dx*sine-dz*cosine)/seconds;
      const dist2=(p.x-local.x)**2+(p.z-local.z)**2;
      const interval=dist2>38**2?1/15:dist2>22**2&&this.detail.enabled.value?1/25:0;
      walk.poseWait=Math.min(.12,walk.poseWait+dt);
      if(!snap&&walk.poseWait+1e-6<interval)continue;
      const poseDt=walk.poseWait;walk.poseWait=0;
      if(hasOperatorModel(p.hero)&&!o.userData.operatorFailed){
        if(!o.userData.operatorModel)attachOperatorModel(o,ally,p.hero);
        if(tickOperatorModel(o,p,state,poseDt,motion,reduced))continue;
      }
      if(o.userData.motionTarget){
        o.userData.retarget ||= new OperatorRetarget(T,o.userData.motionTarget);
        if(o.userData.retarget.update(p,state,poseDt,motion,reduced,false))continue;
        const {head,arms,gun}=o.userData.motionTarget;
        head.rotation.x=(p.pitch||0)*.7;
        const ready=p.aim||state.tick-(p.shotTick??-1000)<11;
        for(const chain of arms){
          const [upper,lower,hand]=chain.groups;
          const angle=p.reloadLeft>0?.33:ready?.83:.47;
          upper.rotation.x=angle;lower.rotation.x=angle+.43;
          lower.position.set(chain.anchor.x,chain.anchor.y-Math.cos(angle)*chain.lengths[0],-Math.sin(angle)*chain.lengths[0]);
          hand.position.set(lower.position.x,lower.position.y-Math.cos(angle+.43)*chain.lengths[1],lower.position.z-Math.sin(angle+.43)*chain.lengths[1]);
        }
        gun.position.copy(arms[1].groups[2].position);
        gun.rotation.x=(p.pitch||0)*.55;
        walk.pace+=Math.min(.28,motion.speed*poseDt)*3.8;
        for(const [i,chain] of o.userData.motionTarget.legs.entries()){
          const [upper,lower,foot]=chain.groups, [thigh,shin]=chain.lengths;
          const angle=Math.sin(walk.pace+i*Math.PI)*Math.min(1,motion.speed/4)*.42;
          upper.rotation.x=lower.rotation.x=angle;
          lower.position.set(chain.anchor.x,chain.anchor.y-Math.cos(angle)*thigh,chain.anchor.z-Math.sin(angle)*thigh);
          foot.position.set(lower.position.x,lower.position.y-Math.cos(angle)*shin,lower.position.z-Math.sin(angle)*shin);
        }
        continue;
      }
      walk.pace+=Math.min(.3,travel)*3.8;
      const amplitude=Math.min(1,travel/seconds/3);
      o.userData.legs.forEach((leg,i)=>{leg.rotation.x=Math.sin(walk.pace+i*Math.PI)*amplitude*.48;});
      o.userData.torso.position.y=Math.sin(walk.pace*2)*amplitude*.022;
    }
    for(const o of this.players.keys())if(!shown.has(o)){this.scene.remove(o);this.players.delete(o);}
  }
  tracer(color){
    const key='tracer'+color;
    if(!this.defaults.has(key))this.defaults.set(key,new T.MeshBasicMaterial({color:new T.Color(color).convertSRGBToLinear().multiplyScalar(2.2),
      transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));
    return this.defaults.get(key);
  }
  effectObject(e,ally){
    const mat=this.mat(ally?'aqua':'coral'), kind=e.kind;
    if(kind==='hologram')return avatar(this,'risco',ally,true);
    const g=new T.Group();
    const add=(geo,material,w,h,d,x=0,y=0,z=0)=>{
      const o=new T.Mesh(geo,material);o.scale.set(w,h,d);o.position.set(x,y,z);g.add(o);return o;
    };
    if(kind==='weapon-drop'){
      const art=WEAPON_ART[e.weaponId]||WEAPON_ART.service;
      const length=Math.min(1.25,art.length);
      add(this.cube,this.mat('steel'),length,.13,.20,0,.16);
      add(this.cube,this.mat('dark'),length*.45,.10,.16,-length*.18,.24);
      add(this.cube,this.mat('dark'),.16,.14,.17,-length*.16,.09);
      const ring=add(this.ring,this.tracer(art.accent),.72,.72,1,0,.035);ring.rotation.x=-Math.PI/2;
    }else if(kind==='shield'){
      const w=e.w,d=e.d,h=e.h;
      add(this.cube,this.mat('steel'),w,h,d,0,h/2).castShadow=true;
      add(this.cube,this.mat('blue'),w*1.004,h*.78,d*1.004,0,h*.5);
      for(const y of [.22,.81])add(this.cube,mat,w*1.014,.057,d*1.014,0,h*y);
      add(this.cube,this.tracer(ally?PALETTE.aqua:PALETTE.coral),w*1.05,h*1.02,d*1.05,0,h/2).material.opacity=.14;
    }else if(kind==='surge'){
      const o=add(this.ring,this.tracer(PALETTE.lime),e.radius,e.radius,1,0,.09);o.rotation.x=-Math.PI/2;
      const wave=add(this.ring,this.tracer(PALETTE.lime),1,1,1,0,.12);wave.rotation.x=-Math.PI/2;
      add(this.cylinder,this.tracer(PALETTE.lime),.9,2.4,.9,0,1.2).material.opacity=.22;
    }else if(kind==='shot'){
      const color=e.echo?PALETTE.aqua:ally?(WEAPON_ART[e.weaponId]||WEAPON_ART.service).accent:PALETTE.coral;
      add(this.cylinder,this.tracer(color),.024,1,.024);
      add(this.dot,this.tracer('#ffffff'),.06,.06,.06);
    }else if(kind==='ring'){
      const o=add(this.ring,mat,e.radius,e.radius,1,0,.086);o.rotation.x=-Math.PI/2;
    }else if(kind==='ping'){
      add(this.dot,mat,.14,.23,.14,0,.65);
      const o=add(this.ring,mat,.52,.52,1,0,.074);o.rotation.x=-Math.PI/2;
    }else{
      add(this.cylinder,this.tracer(ally?PALETTE.aqua:PALETTE.coral),.024,1,.024);
    }
    return g;
  }
  // Small reusable local-only marks: no extra network entities or textures.
  impactMark(e,round){
    if(!['metal','crate','concrete'].includes(e.surface)||![e.nx,e.ny,e.nz].every(Number.isFinite))return;
    const cap={baixo:0,medio:16,alto:32,ultra:48}[this.qualityKey]??16;
    if(!cap)return;
    this.impactMarks ||= [];
    let mark=this.impactMarks.find(m=>!m.visible);
    if(!mark&&this.impactMarks.length<cap){
      mark=new T.Mesh(this.cube,this.mat('dark'));this.scene.add(mark);this.impactMarks.push(mark);
    }
    if(!mark)mark=this.impactMarks.reduce((a,b)=>a.userData.until<b.userData.until?a:b);
    const r=e.surface==='concrete'?.082:.052;
    mark.scale.set(e.nx?.012:r,e.ny?.012:r,e.nz?.012:r);
    mark.position.set(e.toX+e.nx*.012,e.toY+e.ny*.012,e.toZ+e.nz*.012);
    mark.userData.until=this.clock+7;mark.userData.round=round;mark.visible=true;
  }
  updateEffects(state,local,reduced=false){
    const ids=new Set(), up=new T.Vector3(0,1,0);
    const cap={baixo:0,medio:16,alto:32,ultra:48}[this.qualityKey]??16;
    for(const [i,mark] of (this.impactMarks||[]).entries()){
      if(i>=cap||mark.userData.round!==state.round||mark.userData.until<=this.clock)mark.visible=false;
    }
    for(const e of state.effects||[]){
      if(e.vector||(e.kind==='ping'&&e.team!==local.team))continue;
      ids.add(e.id);let o=this.fx.get(e.id);
      const ally=e.team===local.team;
      if(!o){
        o=this.effectObject(e,ally);this.fx.set(e.id,o);this.scene.add(o);
        if(e.kind==='shot'){
          const own=e.owner===local.id;
          const rich=['alto','ultra'].includes(this.qualityKey),scale=reduced?.4:rich?1:.5;
          const palette={operator:own?'#fff4d6':ally?PALETTE.lime:PALETTE.coral,metal:'#ffc46a',crate:'#b89362',concrete:'#c3c8c7',shield:'#73dbe9'};
          if(e.entry&&!reduced&&Math.hypot(e.entry.toX-local.x,e.entry.toZ-local.z)<60){
            this.sparks.burst(e.entry.toX,e.entry.toY,e.entry.toZ,palette.crate,rich?7:3,2.4);
            this.impactMark(e.entry,state.round);
          }
          if(e.surface&&e.surface!=='none'&&Math.hypot(e.toX-local.x,e.toZ-local.z)<60){
            this.sparks.burst(e.toX,e.toY,e.toZ,palette[e.surface]||'#ffd9a0',Math.max(1,Math.round((e.surface==='metal'?12:e.surface==='operator'?9:6)*scale)),e.surface==='metal'?4.2:2.4);
            if(!reduced)this.impactMark(e,state.round);
          }
        }
        if(e.kind==='dash')this.sparks.burst(e.fromX,.6,e.fromZ,ally?PALETTE.aqua:PALETTE.coral,12,2.6);
      }
      o.position.set(e.x,e.y||0,e.z);
      if(e.kind==='surge'){
        if(e.pulse!==o.userData.pulse){
          o.userData.pulse=e.pulse;o.userData.wave=0;
          for(const p of state.players)if(p.alive&&p.team===e.team&&Math.hypot(p.x-e.x,p.z-e.z)<=e.radius)this.sparks.burst(p.x,1,p.z,PALETTE.lime,14,2.2);
        }
        o.userData.wave=Math.min(1,(o.userData.wave??1)+1/50);
        const wave=o.children[1];wave.scale.setScalar(.3+o.userData.wave*e.radius);wave.material.opacity=1-o.userData.wave;
        o.children[0].rotation.z=this.clock*.6;o.children[2].scale.y=2.4*(1+Math.sin(this.clock*6)*.08);
      }
      if(e.kind==='shot'||e.kind==='heal'||e.kind==='dash'){
        const start=new T.Vector3(e.x,e.y||0,e.z),end=new T.Vector3();let thickness=.022;
        if(e.kind==='shot'){
          end.set(e.toX,e.toY,e.toZ);
          thickness=.03*Math.max(.25,Math.min(1,(e.ttl??.16)/.16));
          if(e.owner===local.id && !e.echo){
            const muzzle=this.weaponCamera && this.gun?.userData.flash;
            if(muzzle){
              const p=muzzle.getWorldPosition(new T.Vector3()).project(this.weaponCamera);
              p.z=.84;p.unproject(this.camera);start.copy(p);
            }
          }else start.y-=.26;
          o.children[1].position.copy(end).sub(o.position);
        }else if(e.kind==='heal'){
          const p=state.players.find(a=>a.id===e.owner),q=state.players.find(a=>a.id===e.target);
          if(!p||!q){o.visible=false;continue;}start.set(p.x,p.y+1.2,p.z);end.set(q.x,q.y+1.13,q.z);thickness=.047;
        }else{
          start.set(e.fromX,.57,e.fromZ);end.set(e.x,.57,e.z);thickness=.075;
        }
        const delta=end.clone().sub(start),beam=o.children[0];
        beam.position.copy(start).addScaledVector(delta,.5).sub(o.position);
        beam.scale.set(thickness,delta.length(),thickness);
        if(delta.lengthSq()>.00001)beam.quaternion.setFromUnitVectors(up,delta.normalize());
      }else if(e.kind==='hologram'){
        o.rotation.y=e.yaw||0;
        // The echo warning is visible to everyone: a fast strobe and a swelling silhouette.
        const warning=e.echo>0||e.echoShots>0;
        o.visible=true;
        o.scale.setScalar(warning && !reduced ? 1.035+Math.sin(this.clock*6)*.015 : 1);
      }else if(e.kind==='ping'){o.position.y+=Math.sin(this.clock*3)*.06;}
    }
    for(const [id,o] of this.fx)if(!ids.has(id)){
      this.scene.remove(o);this.fx.delete(id);
      for(const m of o.userData.mats||[])m.dispose();
    }
  }
  updateRangeTargets(range,tick){
    if(!range)return;
    if(!this.rangeTargets){
      this.rangeTargets=range.targets.map(()=>{
        const group=new T.Group();
        for(const part of RANGE_TARGET_PARTS){
          const mesh=new T.Mesh(this.cube,this.gear(part.ink));
          mesh.position.y=part.y;
          mesh.scale.set(part.w,part.h,part.d);
          group.add(mesh);
        }
        this.scene.add(group);
        return group;
      });
    }
    range.targets.forEach((target,i)=>{
      const model=this.rangeTargets[i],ink=tick-target.hitTick<10?'lime':'aqua';
      model.position.set(target.x,target.y,target.z);
      for(const mesh of model.children.slice(-2))mesh.material=this.gear(ink);
    });
  }
  render(state,localId,view={},dt=1/60) {
    if(!state?.players?.length)return;
    const own=state.players.find(p=>p.id===localId)||state.players[0];
    const age=blastAge(state), focusBlast=age<1.35;
    const local=own.alive||focusBlast?own:(state.players.find(p=>p.team===own.team&&p.alive)||own);
    let yaw=local===own?(view.yaw??own.yaw??0):(local.yaw||0),pitch=local===own?(view.pitch??own.pitch??0):(local.pitch||0);
    pitch=clamp(pitch+(local.recoilPitch||0),-1.48,1.48);
    const impact=blastFeedback(state,local,view.reduceMotion);
    const shake=impact.shake;
    if(shake){
      yaw+=Math.sin(age*62)*shake*.042;
      pitch+=Math.cos(age*47)*shake*.057;
    }
    if(!local.alive && focusBlast && !view.reduceMotion) pitch-=.17*Math.min(1,age*3);
    const frameTime=clamp(dt||1/60,.001,.25);
    dt=Math.min(frameTime,.1);this.clock+=dt;
    const visuals=vectorVisualState(state,this.vectorTrails,dt);this.vectorTrails=visuals.memory;state=visuals.state;
    const ads=own===local&&own.alive&&!own.reloadLeft?clamp(view.ads||0,0,1):0;
    const equipped=weaponOf(local),model=Object.hasOwn(WEAPON_ART,local.weaponId)?local.weaponId:'service',art=WEAPON_ART[model];
    const fov=69-art.zoom*ads+(view.reduceMotion?0:5*(local.sprintBlend||0)*(1-ads));
    this.operatorView ||= new OperatorViewMotion();
    const operatorPose=this.operatorView?.update(local,state,dt,ads,!!view.reduceMotion);
    const pose=weaponPose(model,local,state.tick,equipped.reload,local===own?view.inspection:0,!!view.reduceMotion);
    const stepY=local.y||0, stepping=Math.abs(local.stair||0)>.08&&!view.reduceMotion;
    if(stepping&&this.viewId===local.id&&this.round===state.round&&Math.abs((this.viewY??stepY)-stepY)<.45){
      this.viewY+=(stepY-this.viewY)*(1-Math.exp(-dt*18));
    }else this.viewY=stepY;
    if(this.software){
      this.viewId=local.id;this.round=state.round;
      const cameraPlayer=this.viewY===stepY?local:{...local,y:this.viewY};
      this.software.render(state,cameraPlayer,yaw,pitch,this.clock,!!view.reduceMotion,ads,fov,this.qualityKey,operatorPose,pose);
      return;
    }
    this.resize();
    if(Math.abs(this.camera.fov-fov)>.001){this.camera.fov=fov;this.camera.updateProjectionMatrix();}
    this.gate.visible=!state.gate?.open;
    this.gate.position.set(GATE.x,GATE.h/2+(state.gate?.remaining ? (1-state.gate.remaining/2)*GATE.h : 0),GATE.z);
    const fresh=this.viewId!==local.id||this.round!==state.round;
    const dx=fresh||!this.lastPos?0:local.x-this.lastPos.x,dz=fresh||!this.lastPos?0:local.z-this.lastPos.z;
    const distance=Math.hypot(dx,dz);
    this.stride=(this.stride||0)+Math.min(.28,distance)*2.1;
    this.walk=(this.walk||0)+(Math.min(1,distance/dt/5.5)-(this.walk||0))*(1-Math.exp(-dt*12));
    this.lastPos={x:local.x,z:local.z};this.viewId=local.id;this.round=state.round;
    const motion=(view.reduceMotion?0:1)*(1-.8*ads);
    const lateral=distance>1.5?0:clamp((dx*Math.cos(yaw)-dz*Math.sin(yaw))/dt/5.5,-1,1);
    const targetLean=view.reduceMotion?0:lateral*.026*(1-.9*ads);
    this.moveLean=fresh?0:(this.moveLean||0)+(targetLean-(this.moveLean||0))*(1-Math.exp(-dt*11));
    // View recoil climbs per shot and settles; damage taken adds a short decaying shake.
    if(fresh){this.lastHarm=local.damageTick;this.recoil=0;this.shake=0;this.prevYaw=yaw;}
    if(local.damageTick!==this.lastHarm && local.damageTick>=0)this.shake=Math.min(1,(this.shake||0)+.7);
    this.lastHarm=local.damageTick;
    this.recoil=Math.max(0,(this.recoil||0)-dt*(this.recoil>.02?5.5:2));
    this.shake=Math.max(0,(this.shake||0)-dt*3.2);
    const turn=Math.atan2(Math.sin(yaw-(this.prevYaw??yaw)),Math.cos(yaw-(this.prevYaw??yaw)));this.prevYaw=yaw;
    this.sway=((this.sway||0)+clamp(turn/dt,-6,6)*.004*motion)*Math.exp(-dt*10);
    const jitter=this.shake*this.shake*.022*motion;
    this.camera.rotation.order='YXZ';
    this.camera.rotation.set(pitch+(Math.random()-.5)*jitter,yaw+(Math.random()-.5)*jitter,(Math.random()-.5)*jitter*.6-this.moveLean,'YXZ');
    const landDip=Math.max(0,1-(state.tick-(local.landTick??-1000))/12)*.045*motion;
    this.camera.position.set(local.x,this.viewY+eyeHeight(local)+Math.cos((this.stride||0)*2)*.012*this.walk*motion-landDip,local.z);this.camera.updateMatrixWorld();this.sky.position.copy(this.camera.position);
    if(state.outbreak&&state.detonation){
      this.camera.position.set(6,15,-9);
      this.camera.lookAt(0,4,-34);this.camera.updateMatrixWorld();
    }
    if(!this.gun||this.gunHero!==model){
      if(this.gun)this.weaponScene.remove(this.gun);
      if(!this.weapons.has(model))this.weapons.set(model,weapon(this,model));
      this.gun=this.weapons.get(model);this.weaponScene.add(this.gun);this.gunHero=model;
    }
    if(fresh)this.lastShot=local.shotTick;
    this.kick=Math.max(0,(this.kick||0)-dt*7.2);
    if(local.shotTick!==this.lastShot&&local.shotTick>=0){this.kick=Math.min(1.5,.65+combatOf(local).recoil*25);this.recoil=0;}
    this.lastShot=local.shotTick;
    const hip=1-ads;
    this.gun.position.set((.315*hip+Math.sin(this.stride)*.012*this.walk*motion-this.sway*.6*hip)*Math.min(1,this.camera.aspect/1.25),
      -.245*hip-art.sight*ads+(Math.cos(this.stride*2)*.007*this.walk+.003*Math.sin(this.clock*1.6))*motion,
      -.54-.10*ads+this.kick*.067*motion);
    this.gun.rotation.set(.018*hip+this.kick*.073*motion,.14*hip+this.sway*hip,-.055*hip+this.sway*1.4*hip);
    if(operatorPose){
      this.gun.position.x+=operatorPose.x;
      this.gun.position.y+=operatorPose.y;
      this.gun.position.z+=operatorPose.z;
      this.gun.rotation.x+=operatorPose.rx;
      this.gun.rotation.y+=operatorPose.ry;
      this.gun.rotation.z+=operatorPose.rz;
    }
    this.gun.position.y-=.16*(local.sprintBlend||0)*(1-ads)*motion;
    this.gun.rotation.x-=.22*(local.sprintBlend||0)*(1-ads)*motion;
    const slidePose=local.moveMode==='slide'?1:0;
    this.gun.position.y-=.12*slidePose*motion;
    this.gun.rotation.z-=.16*slidePose*motion;
    this.gun.position.y-=landDip*1.6;
    this.gun.position.x-=this.moveLean*.32;this.gun.rotation.z+=this.moveLean*1.4;
    const vaultPose=local.moveMode==='vault'?Math.sin(Math.PI*clamp((local.vaultLeft||0)/.68,0,1)):0;
    this.gun.position.y-=.3*vaultPose*motion;this.gun.rotation.x-=.35*vaultPose*motion;
    this.gun.position.x-=pose.inspect*.18;
    this.gun.position.y+=pose.inspect*.10-pose.drop;
    this.gun.rotation.x-=pose.drop*.9;
    this.gun.rotation.y+=pose.inspect*.79;
    this.gun.rotation.z+=pose.roll+pose.inspect*.68;
    if(state.outbreak&&model==='assault'){
      this.gun.scale.setScalar(.73);
      this.gun.position.y+=ads*art.sight*.27-.065*hip;
      this.gun.position.x-=.055*hip;
    }
    this.gun.visible=!!local.alive;
    const {flash,magazine,bolt}=this.gun.userData;
    magazine.position.y=-pose.magazine;
    bolt.position.z=pose.bolt;
    flash.visible=pose.flash;
    if(flash.visible){
      const scale=WEAPON_MOTION[model].flash;
      flash.rotation.z=view.reduceMotion?0:state.tick*.7;
      flash.scale.set(.09*scale,.075*scale,.20*scale);
    }
    this.gun.updateMatrixWorld(true);this.weaponCamera.updateMatrixWorld();
    this.updatePlayers(state,local,dt,!!view.reduceMotion);this.updateEffects(state,local,!!view.reduceMotion);
    this.updateObjectives(state,local);
    this.updateRangeTargets(state.range,state.tick);
    updateWorldFX(this,state,own,dt,!!view.reduceMotion);
    const core=state.mode==='extracao' ? state.capsule : state.mode==='controle' ? null : state.core;
    this.core.visible=placedCore(core) && !state.detonation;
    if(this.core.visible){
      const visual=objectiveVisual(state,!!view.reduceMotion);
      this.coreBody.visible=!visual.extraction;this.capsuleBody.visible=visual.extraction;
      const bob=visual.extraction&&!view.reduceMotion?.035*(1+Math.sin(this.clock*2.9)):0;
      this.core.position.set(core.x,(core.y||0)+.015+bob,core.z);
      this.core.rotation.set(0,visual.extraction&&!view.reduceMotion?this.clock*.65:0,0);
      this.core.scale.setScalar(visual.scale);
      this.objectiveEnergy.color.set(visual.ink).convertSRGBToLinear().multiplyScalar(visual.brightness);
    }
    this.blast.update(state,local,this.qualityKey,this.camera);
    this.sparks.update(dt);
    if(this.water)this.water.material.uniforms.time.value=this.clock;
    if(state.outbreak){
      this.drawHorde(state,view.reduceMotion);
      if(state.detonation){
        this.drawChain(age,view.reduceMotion);
        const collapse=clamp((age-.14)/1.58,0,1);
        for(const mesh of this.structures)mesh.scale.y=1-.96*collapse*collapse;
        this.scene.fog.color.setHex(0x976357).lerp(new T.Color(0xffb26c),Math.max(0,1-age*.53));
        this.scene.fog.density=.019+.026*collapse;
      }
    }
    const gl=this.renderer,post=QUALITY[this.qualityKey].bloom&&this.post;
    if(post){const size=gl.getDrawingBufferSize(this.drawSize);post.setSize(size.x,size.y);}
    gl.setRenderTarget(post?post.scene:null);
    gl.clear();gl.render(this.scene,this.camera);gl.clearDepth();if(!(state.outbreak&&state.detonation)&&(model!=='marksman'||ads<.85))gl.render(this.weaponScene,this.weaponCamera);
    if(post){
      const max=HEROES[local.hero]?.hp||200, low=local.alive?clamp(1-local.hp/max/.35,0,1):0;
      const heat=!view.reduceMotion&&age<1.65?Math.exp(-age*2.7)*
        clamp(1-Math.hypot(local.x-state.detonation.x,local.z-state.detonation.z)/32,0,1):0;
      post.finish(Math.max(low*.55,this.shake*.6),heat*(this.qualityKey==='ultra'?.013:.007));
    }
    this.adapt(frameTime);
  }
  // Dynamic resolution keeps frame pacing near the display rate on slower GPUs.
  adapt(dt){
    const frames=this.frames;frames.push(dt);if(frames.length>30)frames.shift();
    const low=this.qualityKey==='baixo';
    if(frames.length<12 || this.clock-this.lastAdjust<.9)return;
    const avg=frames.reduce((a,b)=>a+b,0)/frames.length;
    let next=this.dynamic;
    if(avg>1/(low?32:48))next=Math.max(.6,this.dynamic-(avg>.06?.15:.1));
    else if(frames.length>=24&&avg<1/(low?45:57))next=Math.min(1,this.dynamic+.05);
    if(next!==this.dynamic){this.dynamic=next;this.lastAdjust=this.clock;frames.length=0;this.applyRatio();}
  }
  dispose() {
    clearWorldFX(this);
    this.operatorView?.dispose();
    if(this.software){this.software.dispose();return;}
    const gs=new Set([this.cube,this.cylinder,this.dot,this.ring,this.sphere,this.rounded]),ms=new Set([...this.defaults.values(),...this.gears.values()]),tx=new Set([this.detail.tile.value]);
    this.blast.dispose();
    this.post?.dispose();
    this.environmentTarget?.dispose();
    this.sun.shadow.map?.dispose();
    for(const actor of this.actorCache.values()){
      releaseOperatorModel(actor);
      actor.userData.retarget?.dispose();
    }
    const collect=o=>{if(o.isInstancedMesh)o.dispose?.();if(o.geometry)gs.add(o.geometry);if(o.material)for(const m of [].concat(o.material))ms.add(m);};
    for(const o of [this.scene,this.weaponScene,...this.actorCache.values(),...this.weapons.values()])o.traverse(collect);
    for(const m of ms){if(m.map)tx.add(m.map);if(m.normalMap)tx.add(m.normalMap);m.dispose();}for(const g of gs)g.dispose();for(const t of tx)t.dispose();
    this.renderer.dispose();
  }
}

// The Canvas path uses the same camera, collision boxes and snapshots as WebGL.
class DeckView {
  constructor(canvas,mill){
    this.canvas=canvas;this.ctx=canvas.getContext('2d',{alpha:false});this.fixed=[];this.faces=[];this.inks=new Map();
    if(!this.ctx){
      // A driver may allocate the original context and then fail during initialization.
      // Keep the input canvas in place and display software pixels above it.
      this.overlay=document.createElement('canvas');
      this.overlay.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
      canvas.insertAdjacentElement('afterend',this.overlay);
      this.canvas=this.overlay;this.ctx=this.canvas.getContext('2d',{alpha:false});
    }
    const put=(x,y,z,w,h,d,col)=>this.fixed.push({x,y,z,w,h,d,col});
    if(mill){
      millParts((color,x,y,z,w,h,d)=>put(x,y,z,w,h,d,PALETTE[color]||color));
      this.clouds=[];this.catwalk=[];return;
    }
    harborFittings((color,x,y,z,w,h,d)=>put(x,y,z,w,h,d,PALETTE[color]));
    interiorFittings((color,x,y,z,w,h,d)=>put(x,y,z,w,h,d,PALETTE[color]));
    this.catwalk=[];
    catwalkFittings((ink,x,y,z,w,h,d)=>this.catwalk.push({x,y,z,w,h,d,col:PALETTE[ink]}));
    for(const b of INTERIORS)for(const side of [-1,1])this.faces.push({x:b.x,y:3.8,z:b.z+side*(b.d/2+.025),w:3.2,h:.72,side,title:b.code,sub:b.theme==='pump'?'BOMBAS / ENERGIA':b.theme==='warehouse'?'ARMAZÉM / CAIS':'GALPÃO / PASSAGEM',color:PALETTE[b.ink]});
    reactorLandmarks((shape,color,x,y,z,w,h,d)=>put(x,y,z,w,h,d,PALETTE[color]));
    for(const [bi,b] of BLOCKS.entries()){
      if(b.kind==='tower')continue;
      const {x,z,w,h,d}=b,col=b.kind==='machine'?PALETTE.steel:b.kind==='interior-wall'?PALETTE.concrete:b.kind==='building'?PALETTE.concrete:b.kind==='crate'?PALETTE.blue:b.kind==='barrier'?PALETTE.side:PALETTE.white;
      put(x,h/2,z,w,h,d,col);
      if(b.kind==='interior-wall'||b.kind==='machine')continue;
      put(x,.16,z,w+.08,.27,d+.08,PALETTE.steel);
      if(b.kind==='building'){
        put(x,h*.68,z,w+.08,.64,d+.08,PALETTE.deep);
        put(x,h*.36,z,w+.10,.11,d+.10,PALETTE[x<-5?'lime':x>5?'coral':'aqua']);
        put(x,h*.69,z,w+.10,.32,d+.10,PALETTE.glass);
        put(x,h-.14,z,w+.18,.24,d+.18,PALETTE.white);
        for(const s of [-1,1]){
          put(x,1.1,z+s*d/2,w*.67,2.15,.08,PALETTE.steel);
          put(x-w*.23,1.65,z+s*(d/2+.07),.07,.65,.04,PALETTE.aqua);
          const titles=['CAIS','TURBINAS','REATOR A','REATOR B'], west=b.label?x<0:!(bi%2);
          this.faces.push({x,y:h*.765,z:z+s*(d/2+.12),w:Math.min(w*.78,4.2),h:1.18,side:s,title:b.label?.[0]||titles[bi%4],sub:b.label?.[1]||(bi%2?'B2   /   ENERGIA':'A1   /   LOGÍSTICA'),color:west?PALETTE.lime:PALETTE.coral});
        }
        put(x,h+.2,z,1.5,.4,2.3,PALETTE.trim);
      }else if(b.kind==='crate'){
        put(x,h-.12,z,w+.1,.19,d+.1,PALETTE.steel);
        for(const s of [-1,1])this.faces.push({x,y:h*.59,z:z+s*(d/2+.08),w:w*.63,h:h*.39,side:s,title:b.id==='terminal'?'T•07':'MA / 05',sub:b.id==='terminal'?'TERMINAL':'CARGA / LEVE',color:PALETTE.aqua});
        for(const s of [-1,1])for(let n=-w/2+.18;n<w/2;n+=.53)put(x+n,h/2,z+s*d/2,.085,h*.84,.08,PALETTE.deep);
      }else if(b.kind==='tank'){
        put(x,h*.87,z,w*.92,h*.26,d*.92,PALETTE.trim);
        put(x,h*.5,z,w+.04,.36,d+.04,PALETTE.orange);
      }else{put(x,h*.67,z,w+.06,.18,d+.04,PALETTE.deep);}
    }
    for(const s of [-1,1]){
      for(const hh of [.43,.89]){
        put(s*(BOUNDS.x+.28),hh,0,.08,.07,BOUNDS.z*2,PALETTE.trim);
        put(0,hh,s*(BOUNDS.z+.28),BOUNDS.x*2,.07,.08,PALETTE.trim);
      }
      for(let z=-BOUNDS.z;z<=BOUNDS.z;z+=4)put(s*(BOUNDS.x+.28),.45,z,.10,.9,.10,PALETTE.steel);
      for(let x=-BOUNDS.x;x<=BOUNDS.x;x+=4)put(x,.45,s*(BOUNDS.z+.28),.10,.9,.10,PALETTE.steel);
    }
    for(const [x,z,s] of [[-46,-62,1.57],[50,-68,1.38],[-47,40,1.13]]){
      put(x,4.5*s,z,1.1*s,9*s,1.4*s,PALETTE.blue);
      for(const d of [-1,1])put(x+d*2*s,3.1*s,z,.55*s,6.2*s,.65*s,PALETTE.deep);
      put(x,8.7*s,z,4.8*s,2.1*s,3.3*s,PALETTE.side);
      put(x+2*s,10.6*s,z,18*s,.55*s,1.1*s,PALETTE.blue);
      put(x+2*s,11.7*s,z,18*s,.22*s,1.1*s,PALETTE.steel);
      for(let k=-6;k<11;k+=2)put(x+k*s,11.3*s,z,.16*s,1.1*s,.9*s,PALETTE.blue);
      put(x+9*s,8.15*s,z,.09*s,4.8*s,.1*s,PALETTE.dark);
    }
    for(const [x,z] of [[2,-70],[52,12],[-50,6],[22,66]]){
      put(x,2,z,11,4.8,7,PALETTE.side);put(x,4.5,z,11.4,.6,7.3,PALETTE.blue);
      for(let k=0;k<7;k++)put(x-4.55+k*1.5,3.2,z+3.52,1.14,.78,.10,PALETTE.glass);
    }
    towerFittings((shape,color,x,y,z,w,h,d)=>put(x,y,z,w,h,d,PALETTE[color]));
    this.clouds=[];const rand=rng(19);
    for(let i=0;i<44;i++)this.clouds.push([rand()*TAU, .04+rand()*.48,.03+rand()*.14,.008+rand()*.026]);
  }
  cameraPoint(x,y,z){
    const dx=x-this.p.x,dz=z-this.p.z,dy=y-this.height, forward=-dx*this.sy-dz*this.cy;
    return [dx*this.cy-dz*this.sy,dy*this.cp-forward*this.sp,forward*this.cp+dy*this.sp];
  }
  screen(p){return [this.w*.5+p[0]*this.f/p[2],this.h*.5-p[1]*this.f/p[2]];}
  poly(pts,col,stage=1,stroke=null){
    const input=pts.map(p=>this.cameraPoint(...p)),out=[];
    let prev=input[input.length-1];
    for(const cur of input){
      if((prev[2]>.12)!==(cur[2]>.12)){
        const t=(.12-prev[2])/(cur[2]-prev[2]);
        out.push([prev[0]+(cur[0]-prev[0])*t,prev[1]+(cur[1]-prev[1])*t,.12]);
      }
      if(cur[2]>.12)out.push(cur);prev=cur;
    }
    if(out.length<3)return;
    const flat=out.map(c=>this.screen(c));
    if(flat.every(p=>p[0]<0)||flat.every(p=>p[0]>this.w)||flat.every(p=>p[1]<0)||flat.every(p=>p[1]>this.h))return;
    const z=out.reduce((n,c)=>n+c[2],0)/out.length;
    this.polys.push({flat,col,z,stage,stroke});
  }
  label(b){
    if((this.p.z-b.z)*b.side<=0)return;
    const p0=this.cameraPoint(b.x-b.side*b.w/2,b.y+b.h/2,b.z),p1=this.cameraPoint(b.x+b.side*b.w/2,b.y+b.h/2,b.z),p2=this.cameraPoint(b.x-b.side*b.w/2,b.y-b.h/2,b.z);
    if(Math.min(p0[2],p1[2],p2[2])<.12)return;
    const flat=[p0,p1,p2].map(q=>this.screen(q));
    const z=(p0[2]+p1[2]+p2[2])/3;
    this.polys.push({flat,z:z-.12,stage:1,label:b});
  }
  paintLabel(a){
    const g=this.ctx,[p0,p1,p2]=a.flat,b=a.label;
    g.save();g.transform((p1[0]-p0[0])/300,(p1[1]-p0[1])/300,(p2[0]-p0[0])/114,(p2[1]-p0[1])/114,p0[0],p0[1]);
    g.fillStyle='#183e52';g.fillRect(0,0,300,114);g.fillStyle=b.color;g.fillRect(0,0,5,114);
    g.fillStyle='#d5e8dc';g.font='bold 12px monospace';g.fillText('MARÉ ALTA   /   07',14,17);
    g.font='bold 47px Arial';g.fillText(b.title,12,72,276);g.fillStyle=b.color;g.fillRect(14,80,26,4);
    g.fillStyle='#e3eddf';g.font='bold 16px monospace';g.fillText(b.sub,14,103,272);g.restore();
  }
  tint(col,n){
    const key=col+n;
    if(!this.inks.has(key)){
      const c=parseInt(col.slice(1),16);
      this.inks.set(key,'rgb('+[c>>16,(c>>8)&255,c&255].map(v=>Math.round(v*n)).join(',')+')');
    }
    return this.inks.get(key);
  }
  box(b){
    const {x,y,z,w,h,d,col}=b, l=x-w/2,r=x+w/2,bt=y-h/2,tp=y+h/2,bk=z-d/2,ft=z+d/2;
    if(this.p.z>ft)this.poly([[l,bt,ft],[r,bt,ft],[r,tp,ft],[l,tp,ft]],this.tint(col,.94));
    if(this.p.z<bk)this.poly([[r,bt,bk],[l,bt,bk],[l,tp,bk],[r,tp,bk]],this.tint(col,.79));
    if(this.p.x>r)this.poly([[r,bt,ft],[r,bt,bk],[r,tp,bk],[r,tp,ft]],this.tint(col,.76));
    if(this.p.x<l)this.poly([[l,bt,bk],[l,bt,ft],[l,tp,ft],[l,tp,bk]],this.tint(col,1));
    if(this.height>tp)this.poly([[l,tp,bk],[r,tp,bk],[r,tp,ft],[l,tp,ft]],this.tint(col,1.10));
    if(this.height<bt)this.poly([[l,bt,bk],[l,bt,ft],[r,bt,ft],[r,bt,bk]],this.tint(col,.69));
  }
  floor(x,z,w,d,col){this.poly([[x-w/2,.009,z-d/2],[x+w/2,.009,z-d/2],[x+w/2,.009,z+d/2],[x-w/2,.009,z+d/2]],col,0);}
  floorRing(x,z,radius,color,y=0) {
    for (let i=0;i<32;i++) {
      const a=i*TAU/32,b=(i+1)*TAU/32,inner=radius*.95;
      this.poly([[x+Math.sin(a)*radius,y+.1,z+Math.cos(a)*radius],[x+Math.sin(b)*radius,y+.1,z+Math.cos(b)*radius],
        [x+Math.sin(b)*inner,y+.1,z+Math.cos(b)*inner],[x+Math.sin(a)*inner,y+.1,z+Math.cos(a)*inner]],color);
    }
  }
  objectiveLabel(marker) {
    const point=this.cameraPoint(marker.x,(marker.y||0)+3.3,marker.z);
    if (point[2]<.25) return;
    const [x,y]=this.screen(point),g=this.ctx;
    if (x<0 || y<0 || x>this.w || y>this.h) return;
    g.save();g.font='bold 13px Arial';g.textAlign='center';g.textBaseline='middle';
    const width=g.measureText(marker.label).width+16;
    g.fillStyle=PALETTE.dark;g.fillRect(x-width/2,y-10,width,20);
    g.fillStyle=PALETTE[marker.color];g.fillRect(x-width/2,y-10,width,2);
    g.fillText(marker.label,x,y+1);g.restore();
  }
  person(p,ally,holo=false,fall=0){
    const main=holo?PALETTE.aqua:(HERO[p.hero]||HERO.risco), team=ally?PALETTE.lime:PALETTE.coral;
    const yaw=p.yaw||0,sy=Math.sin(yaw),cy=Math.cos(yaw),stance=stanceScale(p);
    const b=(dx,dy,dz,w,h,d,col)=>this.box({
      x:p.x+dx*cy+dz*sy+fall*dy*sy,y:(p.y||0)+dy*stance*(1-.82*fall),z:p.z-dx*sy+dz*cy+fall*dy*cy,
      w,h:h*stance*(1-.78*fall),d,col
    });
    const width=p.hero==='duna'?.59:.43;
    const motion=this.reduced||fall?0:(p.combatMove||0);
    const gait=Math.sin(this.tick*(p.sprintBlend>.5?.18:.125))*motion;
    const slide=p.moveMode==='slide',vault=p.moveMode==='vault';
    const shoulder=p.reloadLeft>0?.10:p.aim?.16:0;
    const equip=Math.max(0,1-(this.tick-(p.equipTick??-1000))/18);
    const inspect=Math.sin(Math.PI*clamp((this.tick-(p.inspectTick??-1000))/84,0,1));
    const bodyLean=vault?-.13:slide?.10:p.sprintBlend>.5?-.075:0;
    for(const side of [-1,1]){
      const step=gait*side;
      b(side*.13,.48,step*.13,.17,.68,.21,PALETTE.dark);
      b(side*.13,.10+Math.max(0,step)*.08,step*.25-(slide&&side>0?.25:0),.17,.18,.27,PALETTE.deep);
      b(side*(width/2+.04),1.20,bodyLean,.16,.31,.23,main);
      b(side*.18,1.00+shoulder+.07*inspect-.08*equip,-.14+step*.07,.14,.21,.21,main);
    }
    b(0,1.04,bodyLean,width,.58,.28,PALETTE.steel);b(0,1.27,bodyLean,width,.21,.31,main);
    const headPitch=clamp(p.pitch||0,-1,1)*.055;
    b(0,1.56,bodyLean-.035,.27,.30,.26,PALETTE.dark);
    b(0,1.62+headPitch,bodyLean-.15,.29,.073,.035,team);
    if(p.hero==='iris')for(const side of [-1,1])b(side*.28,1.48,.18,.09,.45,.12,team);
    if(p.hero==='duna')for(const side of [-1,1])b(side*.34,1.33,.08,.17,.33,.32,PALETTE.steel);
    if(p.hero==='risco')b(0,1.2,.2,.29,.12,.19,team);
    if(!fall)b(.14,1.02+shoulder+.08*inspect-.16*equip,-.28,.12,.13,.46,PALETTE.dark);
  }
  gun(p,reduced,ads,operatorPose,pose){
    const g=this.ctx,scale=this.h/720,art=WEAPON_ART[p.weaponId]||WEAPON_ART.service;
    const profile=WEAPON_MOTION[p.weaponId]||WEAPON_MOTION.service;
    const motion=reduced?0:1;
    g.save();g.translate(this.w*.5,this.h*.5);g.scale(scale,scale);
    g.translate(215*(1-ads)-54*pose.inspect,108*(1-ads)+pose.drop*360-pose.inspect*38+(pose.flash?6:0)*motion+65*(p.sprintBlend||0)*motion*(1-ads));
    if(operatorPose)g.translate(operatorPose.x*420,-operatorPose.y*420);
    g.rotate(.36*(1-ads)+pose.roll*.65+pose.inspect*.56-(operatorPose?.rz||0)+(p.moveMode==='slide'?.16*motion:0)+(p.moveMode==='vault'?.22*motion:0));
    const draw=(color,pts)=>{g.fillStyle=color;g.strokeStyle='#13212c';g.lineWidth=1.3;g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.fill();g.stroke();};
    // Stylized perspective projection of the same profiles used by the 3D model.
    const origin=art.length<.8?96:94;
    const k=art.length<.8?1.35:1.7;
    draw('#253d50',[[25,95],[78,81],[137,226],[83,280],[30,214]]);
    draw('#101e2b',[[4,52],[49,52],[72,97],[31,115],[-5,83]]);
    art.parts.forEach(([color,pts],i)=>draw(color,pts.map(([x,y])=>[(origin-x)*k+(i===profile.bolt?pose.bolt*235:0),(y-22)*k+(i===profile.mag?pose.magazine*245:0)])));
    if(pose.flash){const x=(origin-Math.max(...art.parts.flatMap(p=>p[1].map(q=>q[0]))))*k;draw(art.accent,[[x,30],[x-28,18],[x-18,38],[x-38,50],[x,46]]);}
    g.restore();
  }
  render(state,p,yaw,pitch,time,reduced,ads=0,fov=69,quality='alto',operatorPose,pose){
    const g=this.ctx;if(!g)return;
    const w=this.canvas.clientWidth||window.innerWidth,h=this.canvas.clientHeight||window.innerHeight;
    if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h;}
    this.tick=state.tick;this.reduced=reduced;
    this.w=w;this.h=h;this.f=h/(2*Math.tan(fov*Math.PI/360));this.p=p;this.height=(p.y||0)+eyeHeight(p);
    this.cy=Math.cos(yaw);this.sy=Math.sin(yaw);this.cp=Math.cos(pitch);this.sp=Math.sin(pitch);this.polys=[];
    const horizon=h/2+this.f*Math.tan(pitch);
    const grad=g.createLinearGradient(0,horizon-h*.83,0,horizon+h*.19);
    if(state.outbreak){grad.addColorStop(0,'#26233d');grad.addColorStop(1,'#fa834b');}else {grad.addColorStop(0,'#548caa');grad.addColorStop(.6,'#9cc3c9');grad.addColorStop(.91,'#dee3d5');grad.addColorStop(1,'#81aab0');}
    g.fillStyle=grad;g.fillRect(0,0,w,h);
    g.fillStyle='rgba(255,244,220,.30)';
    for(const [az,el,wid,hei] of this.clouds){
      const pt=this.cameraPoint(p.x+Math.sin(az)*90,90*el+this.height,p.z+Math.cos(az)*90);
      if(pt[2]<8)continue;const q=this.screen(pt);
      const cw=this.f*wid*90/pt[2],ch=this.f*hei*90/pt[2];
      g.beginPath();g.moveTo(q[0]-cw,q[1]+ch*.38);
      g.bezierCurveTo(q[0]-cw*.88,q[1]-ch*.04,q[0]-cw*.45,q[1]-.12*ch,q[0]-cw*.32,q[1]-.37*ch);
      g.bezierCurveTo(q[0]+cw*.04,q[1]-ch*1.20,q[0]+cw*.14,q[1]-.85*ch,q[0]+cw*.33,q[1]-.58*ch);
      g.bezierCurveTo(q[0]+cw*.60,q[1]-.59*ch,q[0]+cw*.71,q[1]-.12*ch,q[0]+cw,q[1]+ch*.09);
      g.bezierCurveTo(q[0]+cw*.55,q[1]+.22*ch,q[0]-cw*.48,q[1]+.57*ch,q[0]-cw,q[1]+.38*ch);g.fill();
    }
    const seaY=clamp(horizon+1,0,h);g.fillStyle='#80a7b1';g.fillRect(0,seaY,w,h-seaY);
    for(let j=0;j<120;j++){
      const t=j*TAU/120,next=t+TAU/120,top=q=>2.7+2.0*Math.sin(q*4)+1.4*Math.sin(q*11)+.54*Math.sin(q*26);
      this.poly([[Math.cos(t)*109,-2.2,Math.sin(t)*109],[Math.cos(next)*109,-2.2,Math.sin(next)*109],[Math.cos(next)*109,top(next),Math.sin(next)*109],[Math.cos(t)*109,top(t),Math.sin(t)*109]],'#95afb0',0);
    }
    this.floor(0,0,BOUNDS.x*2+.25,BOUNDS.z*2+.25,state.outbreak?'#68605c':'#98a9ac');
    for(let xx=-BOUNDS.x+2;xx<BOUNDS.x;xx+=4)this.floor(xx,0,.032,BOUNDS.z*2,'#758c92');
    for(let zz=-BOUNDS.z+2;zz<BOUNDS.z;zz+=4)this.floor(0,zz,BOUNDS.x*2,.032,'#758c92');
    for(const s of [-1,1]){
      this.floor(s*9,0,.11,49,'#d3d9c9');this.floor(s*3.3,0,.16,45,'#6b818b');
      this.floor(s*(BOUNDS.x-.3),0,.16,BOUNDS.z*2,'#e0ab74');
    }
    if(!state.outbreak){
    for(const r of ROUTE_MARKS)this.floor(r.x,r.z,r.w,r.d,PALETTE[r.color]);
    for(const hall of INTERIORS.filter(b=>b.theme)){
      this.floor(hall.x,hall.z,2.8,hall.d,'#34535d');
      for(const side of [-1,1])this.floor(hall.x+side*1.37,hall.z,.09,hall.d,PALETTE[hall.ink]);
    }
    for(const mark of SECTOR_MARKS)this.floor(mark.x,mark.z,mark.w,mark.d,PALETTE[mark.ink]);
    for(const site of SITES){
      this.floor(site.x,site.z,3.25,3.25,site.id==='A'?PALETTE.lime:PALETTE.coral);
      this.floor(site.x,site.z,2.78,2.78,PALETTE.steel);
    }
    }
    for(const b of state.outbreak?MILL:BLOCKS){
      const l=b.x-b.w/2,r=b.x+b.w/2,back=b.z-b.d/2,front=b.z+b.d/2,dx=.63*b.h,dz=-.57*b.h;
      this.poly([[l,.02,front],[r,.02,front],[r+dx,.02,front+dz],[r+dx,.02,back+dz],[l+dx,.02,back+dz],[l,.02,back]],'rgba(28,52,64,.23)',0);
    }
    if(!state.gate?.open)this.box({...GATE,y:GATE.h/2+(state.gate?.remaining?(1-state.gate.remaining/2)*GATE.h:0),col:'#eb9859'});
    for(const b of this.fixed)this.box(b);
    if(state.outbreak&&!state.detonation){
      guideMarks(state.outbreak.route,(x,z,dx,dz)=>{
        const at=(side,forward)=>[x+dz*side+dx*forward,.08,z-dx*side+dz*forward];
        for(const i of [-1,1])this.poly([at(0,.32),at(.47*i,-.12),at(.47*i,-.32),at(0,.12)],'#a9ff5c');
      });
      const pulse=state.outbreak.pulse;
      if(pulse&&state.tick-pulse.tick<30)
        this.floorRing(pulse.x,pulse.z,PULSE_RADIUS*(reduced?1:1-(1-(state.tick-pulse.tick)/30)**2),'#59edff',.05);
      for(const item of state.outbreak.supplies){
        this.box({x:item.x,z:item.z,y:.25,w:.74,h:.45,d:.48,col:'#35475b'});
        this.box({x:item.x,z:item.z,y:.51,w:.76,h:.11,d:.5,col:SUPPLY_INK[item.kind]});
        this.floorRing(item.x,item.z,.72,SUPPLY_INK[item.kind]);
      }
      const area=state.outbreak.enemies.find(z=>z.shock)?.shock;
      if(area)this.floorRing(area.x,area.z,IMPACT_RADIUS,'#ff3e24',.1);
    }
    for(const z of state.outbreak?.enemies||[]){
      if(z.pulseUntil>state.tick)this.floorRing(z.x,z.z,.42,'#59edff',1.95*(z.scale||1));
      if(z.type==='warden'){
        this.box({x:z.x,y:1.24,z:z.z,w:1.04,h:1.28,d:.77,col:'#913b26'});
        this.box({x:z.x,y:2.1,z:z.z,w:.56,h:.59,d:.53,col:'#a3ab77'});
        this.box({x:z.x,y:2.12,z:z.z,w:.58,h:.09,d:.55,col:z.shock?'#fff794':'#ff5825'});
        for(const i of [-1,1]){
          this.box({x:z.x+i*.21,y:.36,z:z.z,w:.27,h:.72,d:.32,col:'#302431'});
          this.box({x:z.x+i*.61,y:z.shock?2:1.46,z:z.z,w:.3,h:.38,d:.86,col:'#582638'});
        }
        continue;
      }
      this.box({x:z.x,y:1,z:z.z,w:.52,h:.77,d:.36,col:z.type==='runner'?'#d38632':z.type==='brute'?'#9b4228':'#526558'});
      this.box({x:z.x,y:1.6,z:z.z,w:.37,h:.38,d:.34,col:'#9ab883'});
      for(const i of [-1,1]){
        this.box({x:z.x+i*.13,y:.36,z:z.z+i*.13*Math.sin(z.stride),w:.18,h:.72,d:.22,col:'#303546'});
        this.box({x:z.x+i*.34,y:z.wind?1.38:1.1,z:z.z,w:.14,h:.16,d:.68,col:'#9ab883'});
      }
    }
    if(Math.hypot(p.x-CATWALK.x,p.z-CATWALK.z)<48){
      for(const b of this.catwalk)this.box(b);
      for(const b of CATWALK_FACES)this.label(b);
    }
    for(const b of this.faces)this.label(b);
    for(const target of state.range?.targets||[]){
      for(const part of RANGE_TARGET_PARTS)this.box({x:target.x,z:target.z,...part,
        col:PALETTE[part.ink==='aqua'&&state.tick-target.hitTick<10?'lime':part.ink]});
    }
    const aftermath=blastAge(state);
    for(const o of state.players){
      if(o.id===p.id || !o.connected)continue;
      if(o.alive)this.person(o,o.team===p.team);
      else if(o.damageTick>=0&&state.tick-o.damageTick<48){
        const age=state.detonation?.tick===o.damageTick?aftermath:(state.tick-o.damageTick)/60;
        this.person(o,o.team===p.team,false,reduced?1:Math.min(1,age*3.2));
      }
    }
    const item=state.mode==='extracao'?state.capsule:state.mode==='controle'?null:state.core;
    if(placedCore(item) && !state.detonation){
      const visual=objectiveVisual(state,reduced),scale=visual.scale;
      for(const part of (visual.extraction?CAPSULE_MODEL:CORE_MODEL)){
        const size=part.shape==='crystal'?1.6:1;
        this.box({x:item.x+part.x*scale,y:(item.y||0)+.015+part.y*scale,z:item.z+part.z*scale,
          w:part.w*scale*size,h:part.h*scale*size,d:part.d*scale*size,col:part.ink==='energy'?visual.ink:PALETTE[part.ink]});
      }
    }
    if(state.phase==='armed'||state.detonation){
      this.blast ||= new CanvasBlast();
      this.blast.update(this,state,p,quality);
    } else if(this.blast) this.blast.pool.count=0;
    const markers=objectiveMarkers(state,p);
    for(const m of markers)if(m.radius>0)this.floorRing(m.x,m.z,m.radius,PALETTE[m.color],m.y||0);
    for(const e of state.effects||[]){
      const col=e.team===p.team?PALETTE.aqua:PALETTE.coral;
      if(e.kind==='shield')this.box({...e,y:(e.y||0)+e.h/2,col});
      else if(e.kind==='weapon-drop'){this.floorRing(e.x,e.z,.65,(WEAPON_ART[e.weaponId]||WEAPON_ART.service).accent,e.y||0);this.box({...e,y:(e.y||0)+.15,w:.85,h:.12,d:.22,col:'#8a9aa8'});}
      else if(e.kind==='hologram')this.person(e,e.team===p.team,true);
      else if(e.kind==='ring')this.floorRing(e.x,e.z,e.radius,col,e.y||0);
      else if(e.kind==='dash'&&e.vector){
        const fade=vectorFade(e.vectorAge), tint=e.team===p.team?HERO.risco:PALETTE.coral;
        const ink=tint+Math.round(fade*255).toString(16).padStart(2,'0');
        const pale=(e.team===p.team?'#eafff8':'#ffdfcf')+Math.round(fade*220).toString(16).padStart(2,'0');
        const y=(e.y||0)+.64,dx=e.x-e.fromX,dz=e.z-e.fromZ,length=Math.hypot(dx,dz);
        if(length>.08)for(const [height,width,color] of [[y,.16,ink],[y,.046,pale],[y+.29,.065,ink],[y-.28,.065,ink]]){
          this.poly([[e.fromX,height-width,e.fromZ],[e.fromX,height+width,e.fromZ],[e.x,height+width,e.z],[e.x,height-width,e.z]],color);
        }
        this.floorRing(e.fromX,e.fromZ,reduced?1.05:.55+(1-fade)*1.55,ink);
        this.floorRing(e.x,e.z,reduced?.9:.35+(1-fade)*1.15,ink);
      }
      else if(e.kind==='heal'||e.kind==='dash'){
        const caster=state.players.find(o=>o.id===e.owner),target=state.players.find(o=>o.id===e.target);
        const from=e.kind==='heal'?caster:{x:e.fromX,z:e.fromZ},to=e.kind==='heal'?target:e;
        if(from&&to){
          const y=e.kind==='heal'?1.14:.59;
          this.poly([[from.x,y-.028,from.z],[from.x,y+.028,from.z],[to.x,y+.028,to.z],[to.x,y-.028,to.z]],col);
        }
      }
      else if(e.kind==='ping' && e.team===p.team)this.box({...e,y:(e.y||0)+.65,w:.17,h:.34,d:.17,col});
      else if(e.kind==='shot'){
        if(e.surface&&e.surface!=='none'&&e.surface!=='operator')this.box({x:e.toX,y:e.toY,z:e.toZ,w:.07,h:.07,d:.07,col:e.surface==='metal'?'#ffc46a':e.surface==='crate'?'#b89362':e.surface==='shield'?'#73dbe9':'#c3c8c7'});
        if(e.entry)this.box({x:e.entry.toX,y:e.entry.toY,z:e.entry.toZ,w:.09,h:.09,d:.09,col:'#b89362'});
        const dx=-this.cy*.03,dz=this.sy*.03;
        this.poly([[e.x+dx,e.y-.18,e.z+dz],[e.x-dx,e.y-.18,e.z-dz],[e.toX-dx,e.toY,e.toZ-dz],[e.toX+dx,e.toY,e.toZ+dz]],(WEAPON_ART[e.weaponId]||WEAPON_ART.service).accent);
      }
    }
    this.polys.sort((a,b)=>a.stage-b.stage||(a.stage?b.z-a.z:0));
    for(const a of this.polys){
      if(a.sprite){this.blast.draw(g,a);continue;}
      if(a.label){this.paintLabel(a);continue;}
      g.fillStyle=a.col;g.beginPath();a.flat.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.fill();
    }
    for(const marker of markers)this.objectiveLabel(marker);
    if(p.alive&&(p.weaponId!=='marksman'||ads<.85))this.gun(p,reduced,ads,operatorPose,pose);
  }
  dispose(){this.fixed.length=0;this.inks.clear();this.blast=null;this.polys=[];this.overlay?.remove();}
}
