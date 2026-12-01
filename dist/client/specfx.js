// Client-only effects. No changes to simulation, damage, cooldowns or network packets.
const INK = { duna: '#ffad64', risco: '#8af7cf', iris: '#c5a7f6' };
const AQUA = '#8dfff1', CORAL = '#ff8d68';
const clamp = (v, a=0, b=1) => Math.max(a, Math.min(b, v));
const valid = p => p && Number.isFinite(p.x) && Number.isFinite(p.z);
const copyPos = p => valid(p) ? {x:p.x, y:p.y || 0, z:p.z} : null;
const active = s => ['live','armed'].includes(s.phase);
const label = {pickup:'OBJETIVO RECOLHIDO',plant:'NÚCLEO INSTALADO',defuse:'NÚCLEO NEUTRALIZADO',gate:'COMPORTA ABERTA',capture:'SETOR SOB CONTROLE ALIADO',delivery:'CÁPSULA ENTREGUE',skill:'HABILIDADE ATIVADA',vector:'PASSO VETORIAL',heal:'CURA RECEBIDA'};

// Consume only the filtered publicState, never the host's private simulation.
export function snapshot(s,p) {
  return { round:s.round, mode:s.mode, phase:s.phase, id:p.id, team:p.team,
    hero:p.hero, alive:p.alive, hp:p.hp, cd1:p.cd1, cd2:p.cd2,
    carrier:s.mode==='extracao'?s.capsule?.carrier:s.core?.carrier,
    gate:!!s.gate?.open, site:copyPos(s.core), zone:s.control?.zone,
    occupancy:s.control?.occupancy, score:s.score?.[p.team] || 0,
    reason:s.reason };
}
export function changes(old,s,p) {
  const next=snapshot(s,p), events=[];
  const add=(kind,pos,color=AQUA,radius=2.2)=>events.push({kind,pos:copyPos(pos),color,radius});
  if (!old || old.round!==next.round || old.mode!==next.mode || old.id!==next.id || old.hero!==next.hero) return {next,events};
  if (active(s) && p.alive && old.alive) {
    if (next.carrier===p.id && old.carrier!==p.id) add('pickup',p);
    if (vectorTriggered(old,p)) add('vector',null,INK.risco);
    else if (p.cd1>(old.cd1||0)+.1 || p.cd2>(old.cd2||0)+.1) add('skill',null,INK[p.hero]);
    if (p.hp>old.hp+.0001) add('heal',null,INK.iris);
  }
  if (s.mode==='ruptura') {
    if (old.phase==='live' && s.phase==='armed') add('plant',s.core,CORAL,3.5);
    if (old.phase==='armed' && s.phase==='roundEnd' && /neutralizado/i.test(s.reason||'')) add('defuse',old.site,AQUA,3.5);
    if (!old.gate && next.gate) add('gate',{x:6.2,z:-3.85},AQUA,3.2);
  } else if (s.mode==='controle' && active(s) && next.occupancy===p.team && (old.occupancy!==p.team || old.zone!==next.zone)) {
    add('capture',s.objective,AQUA,s.objective?.radius||3.4);
  } else if (s.mode==='extracao' && old.score<next.score && (active(s)||s.phase==='finished')) {
    add('delivery',s.base,AQUA,3.5);
  }
  return {next,events};
}
export function progress(s,p,holding=false) {
  if (!p.alive || !active(s)) return null;
  if (s.interact?.id===p.id) return clamp(s.interact.progress||0);
  if (holding && s.mode==='ruptura' && s.gate && !s.gate.open && !s.gate.remaining && s.gate.progress>0 && Math.hypot(p.x,p.z+1.25)<=1.85) return clamp(s.gate.progress/2);
  return null;
}

// Extend rendering only; simulation events and cooldowns remain untouched.
export function vectorVisualState(state,previous,dt) {
  const duration=.85, same=previous?.round===state.round&&previous?.mode===state.mode;
  const entries=new Map(), effects=[], present=new Set();
  if(!['live','armed'].includes(state.phase))return {state,memory:{round:state.round,mode:state.mode,entries}};
  const old=same?previous.entries:new Map();
  const isVector=e=>e.kind==='dash'&&(old.has(e.id)||state.players.some(p=>p.id===e.owner&&p.hero==='risco'));
  const ageStep=Math.min(.1,Math.max(0,Number.isFinite(dt)?dt:0));
  for(const e of state.effects||[]) {
    if(!isVector(e)||![e.x,e.z,e.fromX,e.fromZ].every(Number.isFinite)){effects.push(e);continue;}
    present.add(e.id);
    const last=old.get(e.id), age=last?last.age+ageStep:0;
    entries.set(e.id,{event:last?.event||{...e},age});
  }
  for(const [id,v] of old)if(!present.has(id)&&v.age+ageStep<duration)entries.set(id,{event:v.event,age:v.age+ageStep});
  for(const {event,age} of entries.values())if(age<duration)effects.push({...event,vector:true,vectorAge:age,ttl:duration-age});
  return {state:{...state,effects},memory:{round:state.round,mode:state.mode,entries}};
}
export function vectorTriggered(old,p){
  return p.hero==='risco'&&p.alive&&old?.alive&&p.cd1>(old.cd1||0)+.1;
}
export function vectorFade(age){
  return Math.max(0,1-Math.max(0,age)/.85);
}

const worlds = new WeakMap();
class WorldEffects {
  constructor(arena) {
    this.a=arena; this.T=window.THREE; const T=this.T;
    this.root=new T.Group(); this.root.name='SpecHeroVFX'; arena.scene.add(this.root);
    this.geo={ ring:new T.RingGeometry(.88,1,48), bead:new T.SphereGeometry(1,8,6), line:new T.CylinderGeometry(1,1,1,8,1,true), box:new T.BoxGeometry(1,1,1) };
    this.entries=new Map(); this.waves=[]; this.previous=null;
  }
  mesh(group,shape,color,opacity=.75) {
    const T=this.T, mat=new T.MeshBasicMaterial({color:new T.Color(color).convertSRGBToLinear().multiplyScalar(1.6),transparent:true,opacity,blending:T.AdditiveBlending,depthWrite:false,depthTest:true,toneMapped:false,side:T.DoubleSide});
    const m=new T.Mesh(this.geo[shape],mat);group.add(m);return m;
  }
  ring(group,color) {const m=this.mesh(group,'ring',color);m.rotation.x=-Math.PI/2;return m;}
  remove(group) {this.root.remove(group);group.traverse(m=>m.material?.dispose());}
  beam(mesh,a,b,width) {
    const T=this.T, start=new T.Vector3(a.x,a.y,a.z), delta=new T.Vector3(b.x,b.y,b.z).sub(start);
    mesh.position.copy(start).addScaledVector(delta,.5);mesh.scale.set(width,Math.max(.001,delta.length()),width);
    if(delta.lengthSq()>.00001)mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());
  }
  burst(pos,color,radius=2,life=.65) {
    if(!valid(pos)||this.waves.length>=16)return;
    const g=new this.T.Group(), ring=this.ring(g,color);g.position.set(pos.x,.115,pos.z);this.root.add(g);
    this.waves.push({g,ring,radius,life,age:0});
  }
  add(e,color,rich) {
    const T=this.T, g=new T.Group();this.root.add(g);const meshes=[];
    const put=(type,opacity)=>{const m=type==='ring'?this.ring(g,color):this.mesh(g,type,color,opacity);meshes.push(m);return m;};
    if(e.kind==='shield') {put('box',.18);put('ring');}
    if(e.kind==='dash') {
      if(e.vector){for(let i=0;i<(rich?5:3);i++)put('line',.8);put('ring');put('ring');}
      else {put('line',.65);if(rich){put('line',.35);put('line',.35);}put('ring');}
    }
    if(e.kind==='hologram') {put('ring');put('box',.18);}
    if(e.kind==='heal') {put('line',.4);for(let i=0;i<(rich?4:1);i++)put('bead',.9);}
    if(e.kind==='ring'||e.kind==='surge') {put('ring');if(rich)put('ring');}
    const v={g,meshes,kind:e.kind,age:0,pulse:null,echo:false};this.entries.set(e.id,v);return v;
  }
  tick(s,p,dt,reduced) {
    const rich=['alto','ultra'].includes(this.a.qualityKey), max=rich?40:20;
    const ch=changes(this.previous,s,p);this.previous=ch.next;
    for(const e of ch.events)if(e.pos)this.burst(e.pos,e.color,e.radius,.8);
    const seen=new Set();
    for(const e of s.effects||[]) {
      if(!['shield','dash','hologram','heal','ring','surge'].includes(e.kind)||!valid(e))continue;
      if(seen.size>=max)break;seen.add(e.id);
      const owner=s.players.find(a=>a.id===e.owner), ally=e.team===p.team;
      // Keep enemy recognition intact: hero hues are used for allies, coral for rivals.
      const color=ally?(INK[owner?.hero]|| (e.kind==='shield'?INK.duna:e.kind==='hologram'?INK.risco:INK.iris)):CORAL;
      let v=this.entries.get(e.id);
      if(!v){v=this.add(e,color,rich);if(e.kind==='shield'||e.kind==='hologram'||e.kind==='dash'){
        this.burst(e.kind==='dash'?{x:e.fromX,z:e.fromZ}:e,color,e.kind==='shield'?2:1.4,.48);
        if(!reduced){this.a.sparks?.burst(e.x,.35,e.z,color,e.vector?(rich?28:12):(rich?16:7),e.vector?4.8:2.5);
          if(e.vector)this.a.sparks?.burst(e.fromX,.45,e.fromZ,color,rich?22:9,3.8);}
      }}
      v.age+=dt;const m=v.meshes, t=reduced?0:v.age, f=clamp(e.ttl/.25), glow=reduced?.7:.68+.21*Math.sin(t*7);
      v.g.position.set(e.x,0,e.z);
      if(e.kind==='shield') {
        const scan=m[0];scan.position.set(0,reduced?e.h*.5:.12+(t*.9%(Math.max(.1,e.h-.2))),0);
        scan.scale.set(e.w*1.035,.055,e.d*1.035);scan.material.opacity=.38*f;
        m[1].position.y=.105;m[1].scale.setScalar(Math.max(e.w,e.d)*.53);m[1].material.opacity=glow*f*.7;
      } else if(e.kind==='dash'&&e.vector) {
        v.g.position.set(0,0,0);
        const fade=vectorFade(e.vectorAge), dx=e.x-e.fromX,dz=e.z-e.fromZ,length=Math.hypot(dx,dz),nx=length>.01?-dz/length:1,nz=length>.01?dx/length:0;
        const trails=m.slice(0,-2);
        trails.forEach((o,i)=>{
          const offset=i===0?0:(i%2?1:-1)*(.18+.09*Math.floor(i/2)),y=(e.y||0)+.48+i*.15;
          const width=i===0?.13:.055;
          const shrink=reduced?0:(1-fade)*.24;
          this.beam(o,{x:e.fromX+nx*offset+dx*shrink,y,z:e.fromZ+nz*offset+dz*shrink},{x:e.x+nx*offset,y:y+.07,z:e.z+nz*offset},width);
          o.material.color.set(i===0?'#eafff8':color).multiplyScalar(i===0?2.2:1.5);
          o.material.opacity=(i===0?.95:.68)*fade;
          o.visible=length>.08;
        });
        const start=m.at(-2),end=m.at(-1);
        start.position.set(e.fromX,.12,e.fromZ);end.position.set(e.x,.135,e.z);
        start.scale.setScalar(reduced?1.05:.55+(1-fade)*1.55);
        end.scale.setScalar(reduced?.9:.35+(1-fade)*1.15);
        for(const ring of [start,end]){ring.material.color.set(color).multiplyScalar(1.8);ring.material.opacity=.9*fade;}
      } else if(e.kind==='dash') {
        v.g.position.set(0,0,0);const trails=m.slice(0,-1);
        trails.forEach((o,i)=>{const offset=(i===0?0:i===1?.2:-.2);this.beam(o,{x:e.fromX+offset,y:.42+i*.11,z:e.fromZ},{x:e.x+offset,y:.42+i*.11,z:e.z},i===0?.07:.035);o.material.opacity=f*(i===0?.85:.45);});
        const r=m.at(-1);r.position.set(e.x,.105,e.z);r.scale.setScalar(reduced?1:1+v.age*2);r.material.opacity=f*.7;
      } else if(e.kind==='hologram') {
        const echo=e.echo>0||e.echoShots>0;
        if(echo&&!v.echo)this.burst(e,color,2.5,.6);v.echo=echo;
        m[0].position.y=.105;m[0].scale.setScalar(echo?1.25:.8);m[0].material.opacity=(echo?.95:glow)*f;
        m[1].position.y=reduced?.9:.2+(t*1.3%1.5);m[1].scale.set(.82,.055,.82);m[1].material.opacity=(echo?.65:.28)*f;
      } else if(e.kind==='heal') {
        const target=s.players.find(a=>a.id===e.target);
        v.g.visible=!!(owner?.alive&&target?.alive);if(!v.g.visible)continue;
        v.g.position.set(0,0,0);const a={x:owner.x,y:(owner.y||0)+1.2,z:owner.z},b={x:target.x,y:(target.y||0)+1.13,z:target.z};
        this.beam(m[0],a,b,.065);m[0].material.opacity=glow*f*.65;
        for(let i=1;i<m.length;i++){const k=reduced?i/m.length:(t*1.25+i/m.length)%1;const o=m[i];o.position.set(a.x+(b.x-a.x)*k,a.y+(b.y-a.y)*k,a.z+(b.z-a.z)*k);o.scale.setScalar(.075);o.material.opacity=f*.9;}
      } else {
        if(e.kind==='surge'&&e.pulse!=null&&e.pulse!==v.pulse){v.pulse=e.pulse;this.burst(e,color,e.radius,.9);}
        m.forEach((o,i)=>{o.position.y=.105+i*.014;o.scale.setScalar(e.radius*(i===0?1:.84+.08*Math.sin(t*2)));o.material.opacity=f*(i===0?glow:.38);});
      }
    }
    for(const [id,v] of this.entries)if(!seen.has(id)){this.remove(v.g);this.entries.delete(id);}
    for(let i=this.waves.length-1;i>=0;i--){const w=this.waves[i];w.age+=dt;const k=clamp(w.age/w.life);w.ring.scale.setScalar(w.radius*(reduced?1:.2+.8*k));w.ring.material.opacity=.75*(1-k);if(k>=1){this.remove(w.g);this.waves.splice(i,1);}}
  }
  dispose(){for(const v of this.entries.values())this.remove(v.g);for(const w of this.waves)this.remove(w.g);this.entries.clear();this.waves.length=0;for(const g of Object.values(this.geo))g.dispose();this.a.scene.remove(this.root);}
}
export function updateWorldFX(arena,s,p,dt,reduced=false) {
  if(!arena.scene||!window.THREE)return;
  let fx=worlds.get(arena);if(!fx){fx=new WorldEffects(arena);worlds.set(arena,fx);}fx.tick(s,p,Math.min(.1,Math.max(0,dt)),reduced);
}
export function clearWorldFX(arena){worlds.get(arena)?.dispose();worlds.delete(arena);}

const huds=new WeakMap();
function hud(game){
  let h=huds.get(game);if(h)return h;
  const root=game.ui.game.querySelector('.game-ui');
  const flash=document.createElement('div');flash.setAttribute('aria-hidden','true');flash.style.cssText='position:absolute;inset:0;pointer-events:none;opacity:0;';root.append(flash);
  const note=document.createElement('div');note.setAttribute('aria-hidden','true');note.style.cssText='position:absolute;top:24%;left:50%;transform:translateX(-50%);max-width:80%;text-align:center;padding:6px 12px;background:#0c1019e6;border:1px solid currentColor;font:700 12px system-ui;letter-spacing:.08em;pointer-events:none;opacity:0;';root.append(note);
  const vector=document.createElement('div');vector.setAttribute('aria-hidden','true');
  vector.style.cssText='position:absolute;inset:0;pointer-events:none;opacity:0;overflow:hidden;';
  // Edge-only tapered streaks: leave crosshair, target and objective information clear.
  vector.innerHTML='<svg width="100%" height="100%" viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden="true"><g fill="#8af7cf"><path d="M0 130L375 335L0 158Z M0 335L320 406L0 352Z M0 500L285 483L0 518Z M0 740L395 550L0 770Z M1600 130L1225 335L1600 158Z M1600 335L1280 406L1600 352Z M1600 500L1315 483L1600 518Z M1600 740L1205 550L1600 770Z"/></g><g fill="#eafff8" opacity=".82"><path d="M0 225L225 365L0 237Z M0 645L255 525L0 660Z M1600 225L1375 365L1600 237Z M1600 645L1345 525L1600 660Z"/></g></svg>';
  vector.style.boxShadow='inset 0 0 95px #8af7cf55';root.insertBefore(vector,flash);
  h={flash,note,vector,vectorLeft:0,previous:null,fade:0,noteLeft:0,priority:0,healSound:0};huds.set(game,h);return h;
}
export function updateHudFX(game,s,p,dt){
  if(!game.gotSnapshot||!p)return;
  const h=hud(game), ch=changes(h.previous,s,p);h.previous=ch.next;
  const motion=!game.reduceMotion;
  h.fade=Math.max(0,h.fade-dt*2.7);h.noteLeft=Math.max(0,h.noteLeft-dt);h.healSound=Math.max(0,h.healSound-dt);
  h.vectorLeft=Math.max(0,h.vectorLeft-dt);
  if(!p.alive||!active(s)||game.paused)h.vectorLeft=0;
  if(!h.noteLeft)h.priority=0;
  if(!game.paused)for(const e of ch.events){
    if(e.kind==='vector')h.vectorLeft=.65;
    const priority=e.kind==='vector'?4:e.kind==='heal'?1:e.kind==='skill'?2:3;
    if(priority>=h.priority && (e.kind!=='heal'||!h.noteLeft)){
      h.note.textContent=label[e.kind]||'';h.note.style.color=e.color||AQUA;h.noteLeft=e.kind==='heal'?.65:1.35;h.priority=priority;
      h.flash.style.boxShadow='inset 0 0 48px '+e.color+'66, inset 0 0 0 2px '+e.color+'99';h.fade=1;
    }
    if(priority===3)game.tone('ping',.035);
    if(e.kind==='heal'&&!h.healSound){game.tone('skill',.016);h.healSound=1.2;}
  }
  h.vector.style.opacity=motion?String(Math.min(1,h.vectorLeft/.65)*.78):'0';
  h.flash.style.opacity=motion?String(h.fade*.55):'0';h.note.style.opacity=h.noteLeft?String(motion?Math.min(1,h.noteLeft*5):1):'0';
  const value=progress(s,p,game.keys.has(game.bindings?.interact)), target=game.ui.interaction;
  let bar=target.querySelector('[data-spec-progress]');
  if(value===null){bar?.remove();return;}
  if(!bar){bar=document.createElement('div');bar.dataset.specProgress='1';bar.setAttribute('role','progressbar');bar.setAttribute('aria-label','Progresso da interação');bar.style.cssText='margin:7px auto 0;width:min(180px,90%);height:4px;border-radius:2px;background:#bce5f22b;overflow:hidden;';const fill=document.createElement('div');fill.style.cssText='height:100%;width:0;background:#8dfff1;box-shadow:0 0 8px #8dfff1;';bar.append(fill);target.append(bar);}
  const pct=Math.round(value*100);bar.setAttribute('aria-valuenow',String(pct));bar.firstElementChild.style.width=pct+'%';
}
export function clearHudFX(game){const h=huds.get(game);h?.flash.remove();h?.note.remove();h?.vector.remove();game.ui.interaction?.querySelector('[data-spec-progress]')?.remove();huds.delete(game);}
