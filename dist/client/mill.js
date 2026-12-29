import { MILL,PLANT,EXIT,PULSE_RADIUS,IMPACT_RADIUS,SUPPLY_INK } from './outbreak.js?v=cp14';
const T=window.THREE;

// Structural geometry shared with the software fallback.
export function millParts(box){
  for(const {x,z,w,h,d,kind} of MILL){
    const shed=kind==='shed',wall=kind==='wall',hot=kind==='furnace';
    box(wall?'#39464c':shed?'#755346':kind==='crate'?'#a66336':'#41494e',x,h/2,z,w,h,d);
    box('dark',x,.26,z,w+.06,.52,d+.06);
    box('steel',x,h-.13,z,w+.14,.26,d+.14);
    box(hot?'coral':wall?'orange':'trim',x,h-.46,z,w+.08,.14,d+.08);
    if(wall){
      for(let n=1;n<Math.max(w,d);n+=4)
        box('dark',x+(w>d?n-w/2:0),h/2,z+(d>w?n-d/2:0),w>d?.3:1.24,h+.5,w>d?1.24:.3);
    }else{
      for(const side of [-1,1]){
        const front=z+side*(d/2+.04);
        for(let dx=-w/2+.17;dx<w/2;dx+=shed?1.4:.63)
          box('steel',x+dx,h/2,front,.085,h-.12,.09);
        if(shed||hot){
          box('dark',x,1.55,front+side*.09,3.6,3.1,.14);
          for(let n=0;n<10;n++)box(hot?'coral':'trim',x,.32+n*.27,front+side*.17,3.3,hot?.12:.046,.045);
          for(let n=0;n<5;n++)box(n===2?'coral':'#deb779',x+(n-2)*1.32,h-1.19,front+side*.07,1.15,.61,.08);
        }
        box('dark',x+side*w/2,h/2,z,.13,h,d*.1);
      }
    }
  }
  for(const x of [EXIT.x-3,EXIT.x+3]){
    box('steel',x,2.15,12.8,.48,4.3,.5);
    box('lime',x,2.25,12.49,.16,3.85,.12);
  }
  box('dark',EXIT.x,2.15,12.85,6,4.3,.21);
  box('lime',EXIT.x,4.25,12.58,6.2,.21,.4);

}

export function buildMill(a,yard){
  a.scene.add(new T.HemisphereLight(0xffdfcb,0xa9afcd,.81));
  a.sun.color.setHex(0xffb577);a.sun.intensity=1.26;
  a.sun.position.set(-38,43,-58);
  a.scene.fog=new T.FogExp2(0x976357,.019);
  a.sky=new T.Mesh(new T.SphereGeometry(270,24,16),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w;}',
    fragmentShader:`varying vec3 v;
    void main(){
      vec3 dir=normalize(v);float h=max(dir.y,0.);
      float sun=max(0.,dot(dir,normalize(vec3(-.42,.27,-1.))));
      vec3 color=mix(vec3(.94,.39,.18),vec3(.085,.12,.22),smoothstep(0.,.48,h));
      color+=vec3(.9,.46,.16)*pow(sun,28.)+vec3(1.,.9,.56)*smoothstep(.9976,.998,sun);
      gl_FragColor=vec4(pow(color,vec3(2.2)),1.);
      #include <encodings_fragment>
    }`
  }));
  a.sky.renderOrder=-5;a.scene.add(a.sky);a.reflections(a.sky.material);
  millParts((...args)=>yard.box(...args));
  for(const b of MILL)a.shadow(b.x,b.z,b.w,b.d,b.h);
  for(let n=0;n<30;n++){
    const t=n*2.4,x=Math.cos(t)*35,z=-16+Math.sin(t)*42,h=8+(n*19)%18;
    yard.box('#3c3540',x,h*.25,z,6,h*.5,7);
    yard.cylinder('steel',x,h*.5,z,2,h,2);
    for(const f of [.7,.8,.9])yard.cylinder('orange',x,h*f,z,2.04,.7,2.04);
    yard.cylinder('coral',x,h,z,2.2,.26,2.2);
  }
  for(const side of [-1,1]){
    for(let i=0;i<3;i++)yard.cylinder(i===0?'orange':'trim',side*(17.3-i*.54),4.9,-16,.44,58,.44,Math.PI/2);
    for(let z=-40;z<13;z+=7){
      yard.box('coral',side*17.81,3.62,z,.32,.28,1.2);
      yard.box('steel',side*17.3,4.6,z,2,.21,.36);
    }
    for(let z=-37;z<11;z+=3){
      yard.box('orange',side*3.8,.013,z,.12,.024,1.8);
    }
    yard.cylinder('dark',side*2.8,7,-43,1.4,14,1.4);
    for(const y of [10,11,12,13])yard.cylinder('coral',side*2.8,y,-43,1.43,.16,1.43);
  }
  for(const z of [-22,-2]){
    for(const x of [-17.75,17.75])yard.box('steel',x,6.6,z,.45,3.6,.45);
    for(const h of [7.4,8.35])yard.box('dark',0,h,z,36,.22,.45);
    for(let x=-17;x<18;x+=1.5)yard.box('orange',x,7.87,z,.13,1.6,.17,0,0,Math.sign(x)*.92);
    yard.cylinder('steel',0,6.98,z,.53,36,.53,0,0,Math.PI/2);
  }
  a.sign(0,5.3,-41.1,6,1.8,0,'FORNO 03','USINA CINZA','coral','03');
  a.sign(12,3,12.5,5,1.3,Math.PI,'SAÍDA','ABRIGO BLINDADO','lime','S');
  for(const [n,b] of MILL.filter(b=>b.kind==='shed').entries())
    a.sign(b.x,2.14,b.z+b.d/2+.27,3,.96,0,'BLOCO 0'+(n+1),'QUARENTENA','orange','!');
  for(const goal of [PLANT,EXIT])for(let j=0;j<32;j++){
    const t=j*Math.PI/16;
    yard.box(goal.color,goal.x+goal.radius*Math.sin(t),.035,goal.z+goal.radius*Math.cos(t),.36,.06,.18,0,t);
  }
}

// Anchor chevrons to the shelter so they stay on the ground as the player runs.
export function guideMarks(route,draw){
  if(!route)return;
  const {points,length}=route;
  let remaining=length;
  for(let i=1;i<points.length&&length-remaining<26;i++){
    const a=points[i-1],b=points[i],len=Math.hypot(b.x-a.x,b.z-a.z);
    const dx=(b.x-a.x)/len,dz=(b.z-a.z)/len;
    for(let d=remaining%2.2;d<len;d+=2.2){
      if(length-remaining+d>26)break;
      if(length-remaining+d>1&&remaining-d>.6)draw(a.x+d*dx,a.z+d*dz,dx,dz,remaining-d);
    }
    remaining-=len;
  }
}

// One animated batch for bodies and one for eyes, regardless of horde size.
export function hordeRenderer(a){
  const batch=(mat,size)=>{
    const mesh=new T.InstancedMesh(a.cube,mat,size);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;
    // Three r128 allocates its colour attribute from the current instance count.
    mesh.setColorAt(0,new T.Color());
    mesh.count=0;a.scene.add(mesh);return mesh;
  };
  const bodies=batch(new T.MeshStandardMaterial({roughness:.85}),24*25),eyes=batch(new T.MeshBasicMaterial({toneMapped:false}),192);
  const pose=new T.Object3D(),root=new T.Object3D(),world=new T.Matrix4(),ink=new T.Color();
  const part=(color,x,y,z,w,h,d,rx=0,rz=0,mesh=bodies,ry=0)=>{
    pose.position.set(x,y,z);pose.rotation.set(rx,ry,rz);pose.scale.set(w,h,d);pose.updateMatrix();
    world.multiplyMatrices(root.matrix,pose.matrix);
    mesh.setMatrixAt(mesh.count,world);mesh.setColorAt(mesh.count++,ink.set(color).convertSRGBToLinear());
  };
  const zones=[0xff3626,0xffd96b].map(color=>{
    const mesh=new T.Mesh(a.ring,new T.MeshBasicMaterial({color,transparent:true,depthWrite:false,toneMapped:false}));
    mesh.rotation.x=-Math.PI/2;mesh.visible=false;a.scene.add(mesh);
    return mesh;
  });
  const wave=new T.Mesh(a.ring,new T.MeshBasicMaterial({color:0x60eaff,transparent:true,depthWrite:false,toneMapped:false}));
  wave.rotation.x=-Math.PI/2;wave.visible=false;a.scene.add(wave);
  return (state,reduced)=>{
    bodies.count=eyes.count=0;
    const m=state.outbreak;
    const age=m.pulse?(state.tick-m.pulse.tick)/30:Infinity;
    wave.visible=age<1&&state.phase==='armed';
    if(wave.visible){
      wave.position.set(m.pulse.x,.15,m.pulse.z);
      wave.scale.setScalar(PULSE_RADIUS*(reduced?1:1-(1-age)**2));
      wave.material.opacity=1-age;
    }
    guideMarks(m.route,(x,z,dx,dz,d)=>{
      const bright=!reduced&&((Math.round(d/2.2)+Math.floor(state.tick/10))%4===0);
      root.position.set(x,.065,z);root.scale.setScalar(1);
      root.rotation.y=Math.atan2(dx,dz);root.updateMatrix();
      for(const side of [-1,1])
        part(bright?0xf5ffdb:0x88ff39,.195*side,0,0,.15,.035,.64,0,0,eyes,-side*.84);
    });
    const shock=m.enemies.find(z=>z.shock)?.shock;
    const aftermath=m.impact?(state.tick-m.impact.tick)/24:Infinity;
    const area=shock||(aftermath<1?m.impact:null);
    for(const [i,zone] of zones.entries()){
      zone.visible=!!area&&!state.detonation;
      if(!zone.visible)continue;
      const fraction=shock?1-shock.left/shock.duration:aftermath;
      zone.position.set(area.x,.09+i*.01,area.z);
      zone.scale.setScalar(IMPACT_RADIUS*(i===0?1:Math.max(.02,fraction)));
      zone.material.opacity=shock?1:1-aftermath;
    }
    if(!state.detonation)for(const item of m.supplies){
      const med=item.kind==='med',glow=SUPPLY_INK[item.kind];
      root.position.set(item.x,0,item.z);root.scale.setScalar(1);
      root.rotation.y=reduced?0:state.tick*.012;root.updateMatrix();
      part('#263946',0,.24,0,.72,.44,.46);
      part('#718288',0,.46,0,.78,.09,.5);
      part(glow,0,.13,0,.74,.05,.48,0,0,eyes);
      const y=.88+(reduced?0:Math.sin(state.tick*.05)*.048);
      if(med){
        part(glow,0,y,0,.45,.13,.13,0,0,eyes);
        part(glow,0,y,0,.13,.45,.13,0,0,eyes);
        part(glow,0,y,0,.13,.13,.45,0,0,eyes);
      }else for(const x of [-.15,0,.15]){
        part(glow,x,y,0,.085,.32,.12,0,-.18,eyes);
      }
    }
    for(const z of m.enemies){
      const boss=z.type==='warden';
      root.scale.setScalar(z.scale||1);
      const heavy=z.type==='brute',fast=z.type==='runner',hit=state.tick-z.damageTick<6;
      const skin=hit?'#ffbe96':z.markedUntil>state.tick?'#56f7ff':'#91ad83',cloth=hit?'#df6648':boss?'#412d3b':heavy?'#a64828':fast?'#c58734':'#536460';
      const walk=reduced?0:Math.sin(z.stride),reach=z.shock?.45:z.wind?.22:0;
      root.position.set(z.x,.035*Math.abs(walk),z.z);root.rotation.y=z.yaw;root.updateMatrix();
      if(z.pulseUntil>state.tick){
        const t=reduced?0:state.tick*.096;
        for(let i=0;i<3;i++){
          const angle=t+i*Math.PI*2/3;
          part('#59edff',.33*Math.cos(angle),2.04,.33*Math.sin(angle),.15,.08,.15,0,0,eyes);
        }
      }
      const width=boss?.74:heavy?.7:fast?.4:.49;
      if(boss){
        const hot=z.shock?'#fff681':'#ff601a';
        part('#292938',0,1.21,.05,.79,.55,.48,.16);
        part('#b35320',0,1.8,.14,.45,.18,.48,.12);
        part('#2e2224',0,1.69,.36,.47,.064,.12);
        for(const side of [-1,1]){
          part('#a24b24',side*.46,1.35,.08,.35,.3,.47,.07,side*.16);
          part('#393239',side*.33,1.49,-.27,.18,.86,.18,0,-side*.13);
          part(hot,side*.38,1.92,-.27,.17,.11,.17,0,0,eyes);
          part(hot,side*.46,1.4,.32,.29,.06,.034,0,side*.16,eyes);
        }
        for(let n=0;n<3;n++)part(hot,0,1.05+n*.105,.32,.36,.048,.035,0,0,eyes);
      }
      part('#292936',0,.72,0,width,.26,.31);
      part(cloth,0,1.09,.055,width,.63,.35,.21,.06);
      part('#39282b',-.05,1.15,.24,width*.45,.25,.04,.19,-.3);
      part(skin,0,1.46,.16,.17,.22,.17);
      part(skin,0,1.61,.19,.31,.32,.32,.13,.16);
      part('#32282a',0,1.49,.35,.17,.07,.04);
      part('#292734',0,1.76,.16,.33,.095,.33,.08,.16);
      for(const side of [-1,1]){
        const x=side*(width/2+.075),swing=side*walk;
        part(0xff4a17,side*.08,1.63,.377,.072,.047,.038,0,0,eyes);
        part(cloth,x,1.24,.19,.17,.36,.19,-.97);
        part(skin,x,1.17+reach,.51+reach,.124,.15,.42,.2*side+.16*swing);
        part(skin,x,1.16+reach,.77+reach,.14,.16,.18);
        part('#333442',side*.12,.48,swing*.08,.19,.42,.22,-.42*swing);
        part('#414348',side*.12,.22,swing*.14-.035,.16,.34,.18,.2*swing);
        part('#211f2b',side*.12,.076,swing*.14,.18,.14,.29);
      }
    }
    for(const mesh of [bodies,eyes])if(mesh.count){
      mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;
    }
  };
}

// A chain reaction moves down the yard. The full sequence uses two more draws.
export function millBlast(a){
  const fire=new T.InstancedMesh(a.sphere,new T.MeshBasicMaterial({toneMapped:false}),48);
  // Reuse the wall texture to break up the fire and smoke lobes.
  const clock={value:0};
  fire.material.fog=false;
  fire.material.onBeforeCompile=shader=>{
    shader.uniforms.ash=a.detail.tile;
    shader.uniforms.age=clock;
    shader.vertexShader=shader.vertexShader.replace('#include <common>',
      '#include <common>\nvarying vec3 localP;uniform float age;').replace('#include <begin_vertex>',`
      #include <begin_vertex>
      localP=position;
      transformed*=1.+.09*sin(position.x*21.+age*8.)*cos(position.y*23.+position.z*15.);`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
      '#include <common>\nvarying vec3 localP;uniform sampler2D ash;uniform float age;').replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 uvSmoke=localP.xy+localP.z*vec2(.37,.18)-vec2(0.,age*.29);
      float n=texture2D(ash,uvSmoke*.8).r*.73+texture2D(ash,uvSmoke*2.6).a*.27;
      float heat=smoothstep(.28,.84,n+.18*localP.y);
      vec3 sparks=mix(vec3(.026,.016,.02),diffuseColor.rgb*vec3(2.3,1.14,.7),heat);
      diffuseColor.rgb=sparks+vec3(1.,.7,.17)*smoothstep(.62,.92,heat)*diffuseColor.r;`);
  };
  const debris=new T.InstancedMesh(a.cube,new T.MeshLambertMaterial({color:0x493c38}),72);
  const obj=new T.Object3D(),color=new T.Color();
  for(const batch of [fire,debris]){
    batch.frustumCulled=false;batch.visible=false;
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);a.scene.add(batch);
  }
  fire.setColorAt(0,color);
  const sites=[[0,-39],[-9,-34],[11,-28],[-10,-18],[6,-17],[0,-25]];
  return (age,reduced)=>{
    clock.value=age;
    let count=0;
    for(let i=0;i<48;i++){
      const [x,z]=sites[i%6],t=age-(i%6)*.19-(i%8)*.024;
      if(t<0||t>=1.6)continue;
      const angle=i*2.4,rise=Math.sqrt(t),size=(i%3+4)*Math.sin(Math.PI*Math.pow(t/1.6,.7));
      obj.position.set(x+Math.cos(angle)*rise*3,1+rise*(4+i%6),z+Math.sin(angle)*rise*3);
      obj.scale.set(size,size*1.15,size);obj.updateMatrix();
      fire.setMatrixAt(count,obj.matrix);
      color.setHex(i%2?0xff9d27:0xff4e14).convertSRGBToLinear();
      color.lerp(new T.Color(0xfff2ba),Math.max(0,1-2*t));
      color.lerp(new T.Color(.055,.039,.036),Math.min(1,Math.max(0,t-.38)*1.5));
      fire.setColorAt(count++,color);
    }
    fire.count=count;fire.visible=count>0;
    if(count){fire.instanceMatrix.needsUpdate=true;fire.instanceColor.needsUpdate=true;}
    count=0;
    if(!reduced)for(let i=0;i<72;i++){
      const [x,z]=sites[i%6],t=age-(i%6)*.19;
      const y=2+t*(8+i%10)-10*t*t;
      if(t<0||y<0)continue;
      obj.position.set(x+Math.cos(i*2.4)*t*9,y,z+Math.sin(i*2.4)*t*7);
      obj.rotation.set(t*6,i+t*4,t*5);obj.scale.set(.2+i%4*.2,.18,.32);
      obj.updateMatrix();debris.setMatrixAt(count++,obj.matrix);
    }
    debris.count=count;debris.visible=count>0;
    if(count)debris.instanceMatrix.needsUpdate=true;
  };
}
