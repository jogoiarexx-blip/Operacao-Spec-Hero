import { MILL, initOutbreak, updateOutbreak, outbreakGoal, wound } from './outbreak.js?v=cp14';
import { BLOCKS, GATE, TERMINAL, BOUNDS, HEAD_HEIGHT, CAPSULE_SPAWN, CORE_SPAWN, CORE_BLAST, DEATHMATCH, CONTROL_ZONES, DELIVERY_BASES, HEROES, MODE_LIMITS, SITES, SPAWNS, ECONOMY, RANGE_TARGET_BODY, RANGE_TARGET_HEAD, WEAPONS, weaponOf, canBuy, combatOf, combatSpread, MOVEMENT, stanceScale, eyeHeight, bodyHeight, INTERIOR_OVERHEAD, CATWALK, CATWALK_SOLIDS, CATWALK_NAV, STAIR_REACH, STEP_HEIGHT, walkSurface, isAirborne, itemDistance, mapSector } from './world.js?v=cp09';

// Difficulty applies symmetrically to both teams in solo training.
// Versus stays on normal so the host cannot select a unilateral advantage.
export const BOT_DIFFICULTIES=Object.freeze({
  easy:Object.freeze({reaction:26,jitter:15,scan:14,burst:18,window:220,humanWindow:35,error:.045,retreat:.5,memory:.24,assist:.38,reload:.23,reserve:0,ultimateGap:85}),
  normal:Object.freeze({reaction:12,jitter:9,scan:8,burst:27,window:180,humanWindow:60,error:.018,retreat:.35,memory:.55,assist:.46,reload:.32,reserve:250,ultimateGap:115}),
  hard:Object.freeze({reaction:8,jitter:7,scan:7,burst:43,window:150,humanWindow:105,error:.013,retreat:.30,memory:.8,assist:.52,reload:.38,reserve:350,ultimateGap:135}),
  expert:Object.freeze({reaction:5,jitter:5,scan:6,burst:62,window:130,humanWindow:175,error:.009,retreat:.25,memory:1,assist:.58,reload:.43,reserve:450,ultimateGap:150})
});
export const botDifficultyOf=value=>Object.hasOwn(BOT_DIFFICULTIES,value)?value:'normal';
const RADIUS = .36;
const EYE = 1.55;
const EPS = 1e-7;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const finite = n => typeof n === 'number' && Number.isFinite(n);
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const toward = (a, b) => -Math.atan2(b.x - a.x, a.z - b.z);
const other = team => 1 - team;
const down = (n, dt) => n <= dt + EPS ? 0 : n - dt;
const siteOf = p => SITES.find(s => distance(s, p) <= 2 + EPS);
const active = s => s.phase === 'live' || s.phase === 'armed';
const direction = (yaw, pitch = 0) => ({
  x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch)
});

const award=(p,amount)=>{p.credits=Math.min(ECONOMY.cap,p.credits+amount);};
// Separate magazines for the equipped primary and the free service sidearm.
function primaryId(p){return p.slot===2?p.holsteredWeapon:p.weaponId;}
function primaryAmmo(p){return p.slot===2?p.holsteredAmmo:p.ammo;}
function equipPrimary(p,id,ammo){
  if(p.slot===2)p.sidearmAmmo=p.ammo;
  p.slot=1;p.weaponId=id;p.ammo=ammo;p.holsteredWeapon=null;p.holsteredAmmo=0;
  p.reloadLeft=0;p.burst=0;p.recoilPitch=0;p.aim=false;
}
function resetLoadout(p){equipPrimary(p,'service',WEAPONS.service.ammo);p.sidearmAmmo=WEAPONS.service.ammo;}
function switchSlot(s,p,slot){
  if(slot===p.slot||!p.alive||p.weaponId==='service'&&p.slot!==2)return false;
  if(slot===2&&p.slot!==2){
    p.holsteredWeapon=p.weaponId;p.holsteredAmmo=p.ammo;
    p.slot=2;p.weaponId='service';p.ammo=p.sidearmAmmo;
  }else if(slot===1&&p.slot===2){equipPrimary(p,p.holsteredWeapon,p.holsteredAmmo);}
  else return false;
  p.reloadLeft=0;p.burst=0;p.aim=false;p.recoilPitch=0;
  p.equipTick=s.tick;
  p.fireLeft=Math.max(p.fireLeft,.28);
  return true;
}
function dropWeapon(s,p){
  const id=primaryId(p);
  const y=walkSurface(p.x,p.z,p.y);
  if(s.mode!=='ruptura'||!Object.hasOwn(WEAPONS,id)||id==='service'||!volumeOpen(p.x,y,p.z,obstacles(s),.1,.2))return;
  const drops=s.effects.filter(e=>e.kind==='weapon-drop');
  if(drops.length>=12)s.effects=s.effects.filter(e=>e.id!==drops[0].id);
  effect(s,'weapon-drop',p,35,{weaponId:id,ammo:primaryAmmo(p),y});
}
function pickupWeapon(s,p){
  if(s.mode!=='ruptura'||!active(s)||!p.alive||!p.connected||isAirborne(p,.5))return false;
  const solids=obstacles(s);
  const item=s.effects.filter(e=>e.kind==='weapon-drop'&&e.ttl>0&&Object.hasOwn(WEAPONS,e.weaponId)&&itemDistance(p,e)<=1.7&&clearWalk(p,e,solids))
    .sort((a,b)=>distance(p,a)-distance(p,b)||a.id-b.id)[0];
  if(!item)return false;
  s.effects=s.effects.filter(e=>e.id!==item.id);
  dropWeapon(s,p);
  equipPrimary(p,item.weaponId,clamp(item.ammo,0,WEAPONS[item.weaponId].ammo));
  p.equipTick=s.tick;
  p.fireLeft=Math.max(p.fireLeft,.35);
  return true;
}
export function buyWeapon(s,id,weaponId,request=0){
  const p=s.players.find(a=>a.id===id);
  if(!p||!Number.isSafeInteger(request)||request<0||request>0&&request<=p.buySeq)return false;
  if(request>0)p.buySeq=request;
  const reject=reason=>{p.buyResult=reason;return false;};
  if(!canBuy(s,p))return reject('Compras encerradas');
  if(!Object.hasOwn(WEAPONS,weaponId))return reject('Arma inválida');
  if(primaryId(p)===weaponId&&!s.range)return reject('Arma já equipada');
  const w=WEAPONS[weaponId],cost=s.range?0:w.price;
  if(p.credits<cost)return reject('Créditos insuficientes');
  p.credits-=cost;equipPrimary(p,weaponId,w.ammo);p.fireLeft=0;
  p.recoilPitch=0;p.combatMove=0;
  p.buyResult=(s.range?'Em teste: ':'Adquirida: ')+w.name;return true;
}
const BOT_PRIMARY={duna:'fragment',risco:'carbine',iris:'arc',nexo:'arc'};
const BOT_UPGRADE={
  ruptura:{duna:'heavy',risco:'assault',iris:'smg',nexo:'marksman'},
  controle:{duna:'heavy',risco:'assault',iris:'smg',nexo:'carbine'},
  extracao:{duna:'smg',risco:'assault',iris:'smg',nexo:'carbine'},
  matamata:{duna:'heavy',risco:'assault',iris:'smg',nexo:'carbine'}
};
function botPurchase(s,p){
  const current=primaryId(p), baseline=BOT_PRIMARY[p.hero], upgrade=BOT_UPGRADE[s.mode][p.hero];
  if(current===upgrade)return;
  const cfg=BOT_DIFFICULTIES[s.botDifficulty];
  const deciding=s.mode==='ruptura'&&(s.round>=6||Math.max(...s.score)>=3);
  const reserve=s.mode==='ruptura'&&!deciding?cfg.reserve:0;
  const buyUpgrade=cfg.memory>=.8&&p.credits>=WEAPONS[upgrade].price+reserve;
  if(buyUpgrade){buyWeapon(s,p.id,upgrade);return;}
  if(current!=='service'&&WEAPONS[current].price>=WEAPONS[baseline].price)return;
  const id=p.credits>=WEAPONS[baseline].price?baseline:
    current==='service'&&p.credits>=WEAPONS.arc.price+reserve?'arc':null;
  if(id)buyWeapon(s,p.id,id);
}
function livingHero(s, p, hero) {
  botMemory.delete(p);
  if(p.slot===2)equipPrimary(p,p.holsteredWeapon,p.holsteredAmmo);
  Object.assign(p, { hero, hp: HEROES[hero].hp, ammo: weaponOf(p).ammo, cd1: 0, cd2: 0,
    slot:1,sidearmAmmo:WEAPONS.service.ammo,holsteredWeapon:null,holsteredAmmo:0,aim: false, recoilPitch:0, combatMove:0, crouchAmount:0, sprintBlend:0, stamina:100, stair:0, sprintLock:false, moveMode:'normal', slideLeft:0, slideCooldown:0, slideX:0, slideZ:0, landingLeft:0, landTick:-1000, footTick:-1000, footDistance:0, footKind:'walk', vault:null, vaultLeft:0, reloadLeft: 0, fireLeft: 0, burst: 0, vy: 0, alive: p.connected, y: 0, pitch: 0,
    yaw: p.team === s.attackTeam ? 0 : Math.PI, pressed: {}, pingLeft: 0,
    support: new Map(), contributors: {}, shotTick: -1000, equipTick:-1000, inspectTick:-1000, coverHitTick:-1000, hitTick: -1000, critTick: -1000, damageTick: -1000, damageDirection:null, route: null, respawnLeft: 0 });
}
function spawn(s, p) {
  const side = p.team === s.attackTeam ? 0 : 1;
  const slot = s.players.filter(a => a.team === p.team).indexOf(p);
  livingHero(s, p, p.hero);
  const original=SPAWNS[side][slot];
  Object.assign(p,original,{protectedUntil:0});
  if(s.mode!=='matamata')return;
  const sign=p.team===0?1:-1,solids=obstacles(s);
  const candidates=[[-23,14],[-27,5],[-21,-10],[-13,16],[-24,-25]]
    .map(([x,z])=>({x:x*sign,z,y:0}));
  let best=-Infinity;
  for(const candidate of candidates){
    if(!volumeOpen(candidate.x,0,candidate.z,solids,.53,1.8))continue;
    let nearest=26,occupied=false;
    for(const other of s.players){
      if(p===other||!other.alive||!other.connected)continue;
      const gap=distance(other,candidate);
      if(gap<2.1)occupied=true;
      if(other.team!==p.team)nearest=Math.min(nearest,gap);
    }
    const score=nearest-Math.abs(candidate.z)*.055;
    if(!occupied&&score>best){
      best=score;Object.assign(p,candidate,{yaw:-sign*Math.PI/2});
    }
  }
  if(s.phase==='live')p.protectedUntil=s.tick+Math.round(DEATHMATCH.protection*60);
}
export function selectHero(s, id, hero) {
  const p = s.players.find(p => p.id === id);
  if (!p?.connected || s.phase !== 'prep' || !Object.hasOwn(HEROES, hero)) return false;
  const occupied=s.players.find(a=>a!==p&&a.team===p.team&&a.hero===hero);
  if(occupied){
    if(s.format!=='versus'||p.bot||!occupied.bot)return false;
    // Bots defer to their human teammate, preserving one of each operator.
    livingHero(s,occupied,p.hero);
  }
  const alive = p.alive;
  livingHero(s, p, hero);
  p.alive = alive;
  return true;
}

const CLOSED_MAP = [...BLOCKS,GATE];
function advanceGate(s,order,commands,dt) {
  const gate=s.gate;
  if(gate.open)return;
  if(gate.remaining>0){
    gate.remaining=down(gate.remaining,dt);
    gate.open=gate.remaining===0;
    return;
  }
  const eligible=order.filter(p=>{
    const input=commands.get(p);
    return p.alive && p.connected && distance(p,TERMINAL)<=1.85 && input?.interact &&
      !input.fire && !input.skill1 && !input.skill2 && p.shotTick!==s.tick;
  });
  const operator=eligible.find(p=>p.id===gate.operator) || eligible[0];
  if(gate.operator!==operator?.id)gate.progress=0;
  gate.operator=operator?.id;
  if(!operator)return;
  gate.progress+=dt;
  if(gate.progress>=2-EPS){
    gate.remaining=2;
    gate.progress=0;
    gate.operator=null;
  }
}
function prepare(s) {
  s.attackTeam = s.round <= 3 ? 0 : 1;
  s.phase = 'prep';
  s.timeLeft = s.training ? 20 : 15;
  s.message = 'Preparação';
  s.gate={open:s.mode==='matamata',remaining:0,progress:0,operator:null};
  s.interact = null;
  s.effects = [];
  if (s.mode === 'ruptura') {
    s.core = { ...CORE_SPAWN, carrier: null, site: null };
    s.detonation = null;
  }
  if (s.mode === 'controle') {
    s.control = { index: 0, rotationLeft: 60, occupancy: 'empty', fractions: [0, 0] };
  }
  if (s.mode === 'extracao') s.capsule = newCapsule();
  for (const p of s.players) { p.charge=40; p.ultimateUsed=false; spawn(s,p); if(p.bot)botPurchase(s,p); }
}

function newCapsule() {
  return { ...CAPSULE_SPAWN, status: 'free', carrier: null, returnLeft: 0, changedTick: -1 };
}

// Online versus reuses the same bot AI as solo training; only the host steps it.
function validVersusRoster(roster){return roster.length===2&&roster.every(p=>typeof p.id==='string'&&p.id.length>0&&!p.bot)&&roster[0].id!==roster[1].id&&[0,1].every(team=>roster.filter(p=>p.team===team).length===1);}
function fillTrainingSeats(roster,size,versus){
 const seats=roster.map(p=>({...p}));
 const names=[['Lume','Gaia','Sol'],['Cobalto','Vega','Lira']];
 for(const team of [0,1]){
  for(let i=seats.filter(p=>p.team===team).length;i<size;i++){
   let id='treino-'+team+'-'+i;
   while(seats.some(p=>p.id===id))id+='-bot';
   seats.push({id,team,name:(versus?'BOT ':'')+names[team][i],hero:team===0?['risco','iris','duna'][i]:['duna','risco','nexo'][i],bot:true});
  }
 }
 return seats;
}
export function createMatch(roster, { training = false, mode = 'ruptura', teamSize, format='standard', botDifficulty='normal' } = {}) {
  const versus=format==='versus';
  if(versus&&!validVersusRoster(roster))throw new Error('Treino Versus exige um jogador real por equipe.');
  training=training||versus;
  if (!Object.hasOwn(MODE_LIMITS, mode)) throw new Error('Modo de jogo inválido');
  const size = teamSize ?? (versus?3:roster.some(p => roster.filter(a => a.team === p.team).length >= 3) ? 3 : 2);
  if(versus&&size!==3)throw new Error('Treino Versus exige equipes 3v3.');
  if (size !== 2 && size !== 3) throw new Error('Formato de equipe inválido');
  const s = { tick: 0, training, format, mode, botDifficulty:versus?'normal':botDifficultyOf(botDifficulty), teamSize: size, round: 1, attackTeam: 0, score: [0, 0], lossStreak:[0,0], phase: '', timeLeft: 0,
    players: [], core: null, effects: [], interact: null, message: '', reason: '', winner: null,
    lastWinner: null, effectSeq: 0, feed: [], feedSeq: 0 };
  const seats=training?fillTrainingSeats(roster,size,versus):roster.map(p=>({...p}));
  for (const seat of seats) {
    if (![0, 1].includes(seat.team) || s.players.filter(p => p.team === seat.team).length >= size) continue;
    const available = Object.keys(HEROES).filter(h => !s.players.some(p => p.team === seat.team && p.hero === h));
    const hero = available.includes(seat.hero) ? seat.hero : available[0];
    if (!hero) continue;
    s.players.push({ id: seat.id, team: seat.team, name: seat.name, hero, bot: training && !!seat.bot,
      connected: true, credits:ECONOMY.start,weaponId:'service',buySeq:0,buyResult:'', kills: 0, deaths: 0, assists: 0, plants: 0, defuses: 0,
      hits: 0, shots: 0, crits: 0, dealt: 0, healed: 0, deliveries: 0, controlSeconds: 0, lastSeq: -1 });
  }
  prepare(s);
  return s;
}

export function createOutbreak(operator,difficulty){
  const s=createMatch([{...operator,team:0}],{botDifficulty:difficulty});
  initOutbreak(s);
  return s;
}

export function createRange(operator){
  const state=createMatch([{...operator,team:0}],{});
  const [player]=state.players;
  Object.assign(player,{x:0,z:46,credits:0});
  state.phase='live';
  state.core=null;
  state.range={
    elapsed:0,byWeapon:{},
    targets:[{z:39,origin:-2.7,travel:1.25,speed:1.6},{z:36,origin:2.6,travel:1.65,speed:1.25},{z:33,origin:0,travel:2.2,speed:1.95}]
      .map((target,i)=>({...target,x:target.origin,y:0,kind:'range-target',alive:true,hitTick:-1000,phase:i*1.2}))
  };
  return state;
}

function effect(s, kind, p, ttl, extra = {}) {
  const e = { id: ++s.effectSeq, kind, owner: p.id, team: p.team, x: p.x, y: p.y || 0,
    z: p.z, ttl, ...extra };
  s.effects.push(e);
  return e;
}
function obstacles(s) {
  const map=s.outbreak?MILL:s.gate.open?BLOCKS:CLOSED_MAP;
  let solids=map;
  for(const e of s.effects){
    if(e.kind!=='shield'||e.hp<=0)continue;
    if(solids===map)solids=map.slice();
    solids.push(e);
  }
  return solids;
}
function inside(x, z, b, r = RADIUS) {
  return Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r;
}
function open(x, z, solids, r = RADIUS) {
  return Math.abs(x) <= BOUNDS.x - r && Math.abs(z) <= BOUNDS.z - r &&
    !solids.some(b => inside(x, z, b, r));
}
function nearCatwalk(x,z,r=0) {
  return Math.abs(x-CATWALK.x)<=CATWALK.w/2+r && Math.abs(z-CATWALK.z)<=STAIR_REACH+r;
}
function overlapsHeight(y,h,b) {
  const bottom=b.y||0;
  return y<bottom+b.h-EPS&&y+h>bottom+EPS;
}
function volumeOpen(x,y,z,solids,r,height) {
  if(Math.abs(x)>BOUNDS.x-r||Math.abs(z)>BOUNDS.z-r)return false;
  if(solids.some(b=>inside(x,z,b,r)&&overlapsHeight(y,height,b)))return false;
  if(y+height>3.15&&INTERIOR_OVERHEAD.some(b=>inside(x,z,b,r)&&overlapsHeight(y,height,b)))return false;
  return !nearCatwalk(x,z,r+.1)||!CATWALK_SOLIDS.some(b=>{
    // Use the operator centre along the run so each riser can be climbed independently.
    const along=b.kind==='deck'||b.kind==='step'||(b.kind==='rail'&&b.d<1)?0:r;
    return Math.abs(x-b.x)<b.w/2+r&&Math.abs(z-b.z)<b.d/2+along-EPS&&overlapsHeight(y,height,b);
  });
}
function walkHeight(x,z,y,solids,r,height,stepUp) {
  const surface=walkSurface(x,z,y+(stepUp?STEP_HEIGHT:0));
  const next=surface>y||stepUp&&y-surface<=STEP_HEIGHT+EPS?surface:y;
  return volumeOpen(x,next,z,solids,r,height)?next:null;
}
function slide(p, dx, dz, solids) {
  if(!dx&&!dz)return;
  const reach=Math.max(Math.abs(dx),Math.abs(dz));
  if(!p.y&&!nearCatwalk(p.x,p.z,RADIUS+.1+reach)){
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.25));
    for(let i=0;i<steps;i++){
      if(dx&&open(p.x+dx/steps,p.z,solids))p.x+=dx/steps;
      if(dz&&open(p.x,p.z+dz/steps,solids))p.z+=dz/steps;
    }
    return;
  }
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .16));
  const height=bodyHeight(p);
  for (let i = 0; i < steps; i++) {
    const grounded=!isAirborne(p,EPS)&&p.vy<=EPS;
    const x=p.x+dx/steps,z=p.z+dz/steps;
    if(dx){
      const y=walkHeight(x,p.z,p.y,solids,RADIUS,height,grounded);
      if(y!==null){p.x=x;p.y=y;}
    }
    if(dz){
      const y=walkHeight(p.x,z,p.y,solids,RADIUS,height,grounded);
      if(y!==null){p.z=z;p.y=y;}
    }
  }
}
function fall(s,p,dt) {
  if(p.y===0&&p.vy<=0){p.vy=0;return;}
  const ground=walkSurface(p.x,p.z,p.y);
  if(p.y<=ground+EPS&&p.vy<=0){p.y=ground;p.vy=0;return;}
  p.vy-=dt*17;
  const next=p.y+p.vy*dt;
  if(next<=ground){
    p.y=ground;p.vy=0;
    p.landingLeft=.18;p.landTick=s.tick;p.footTick=s.tick;p.footKind='land';p.footDistance=0;
  }else if(p.vy>0){
    const height=bodyHeight(p),head=p.y+height;
    let ceiling=Infinity;
    for(const b of INTERIOR_OVERHEAD){
      if(b.y>=head-EPS&&b.y<ceiling&&inside(p.x,p.z,b,RADIUS))ceiling=b.y;
    }
    if(nearCatwalk(p.x,p.z,RADIUS))for(const b of CATWALK_SOLIDS){
      if(b.y>=head-EPS&&b.y<ceiling&&inside(p.x,p.z,b,b.kind==='deck'?RADIUS:0))ceiling=b.y;
    }
    p.y=Math.min(next,ceiling-height);
    if(next>p.y)p.vy=0;
  }else p.y=next;
}
function drop(s, p) {
  const item = s.mode === 'extracao' ? s.capsule : s.core;
  if (item?.carrier !== p.id) return;
  const home = s.mode === 'extracao' ? CAPSULE_SPAWN : CORE_SPAWN;
  let { x, z } = p;
  let atHome = !finite(x) || !finite(z) || Math.abs(x) > BOUNDS.x || Math.abs(z) > BOUNDS.z;
  const solids=obstacles(s);
  let y=walkSurface(x,z,p.y);
  if (!atHome && !volumeOpen(x,y,z,solids,.1,.2)) {
    let found = false;
    for (let r = .25; r <= 30 && !found; r += .25) {
      for (let i = 0; i < 32; i++) {
        const tx = p.x + r * Math.cos(i * Math.PI / 16);
        const tz = p.z + r * Math.sin(i * Math.PI / 16);
        const top=walkSurface(tx,tz,p.y);
        if (volumeOpen(tx,top,tz,solids,.1,.2)) { x=tx; z=tz; y=top; found=true; break; }
      }
    }
    atHome = !found;
  }
  if (atHome) { ({ x, z } = home); y=0; }
  Object.assign(item, { x, z, carrier:null });
  if(y)item.y=y;else delete item.y;
  if (s.capsule) Object.assign(item, { status: atHome ? 'free' : 'dropped', returnLeft: atHome ? 0 : 12, changedTick: s.tick });
}
export function disconnect(s, id) {
  const p = s.players.find(p => p.id === id);
  if (!p || !p.connected) return false;
  drop(s, p);
  p.connected = false; p.alive = false; p.hp = 0;
  p.respawnLeft = 0;
  if (s.interact?.id === id) s.interact = null;
  return true;
}
export function rejoin(s, id) {
  const p = s.players.find(p => p.id === id);
  if (!p || p.connected) return false;
  p.connected = true;
  p.lastSeq = -1;
  if (s.phase === 'prep') spawn(s, p);
  else if (s.mode !== 'ruptura' && s.phase === 'live') p.respawnLeft = s.mode==='matamata'?DEATHMATCH.respawn:5;
  return true;
}

// Slab intersection against one finite volume. Each ray selects its nearest positive hit.
function rayBox(origin, dir, x, z, w, d, bottom, top, exit=false) {
  let first = 0, last = Infinity;
  const axes = [[origin.x, dir.x, x - w / 2, x + w / 2],
    [origin.y, dir.y, bottom, top], [origin.z, dir.z, z - d / 2, z + d / 2]];
  for (const [start, slope, lo, hi] of axes) {
    if (Math.abs(slope) < EPS) {
      if (start < lo || start > hi) return Infinity;
    } else {
      const a = (lo - start) / slope, b = (hi - start) / slope;
      first = Math.max(first, Math.min(a, b)); last = Math.min(last, Math.max(a, b));
      if (last < first) return Infinity;
    }
  }
  return exit?last:first;
}
function coverRay(a, d, limit, solids, skip) {
  let target = null, range = limit;
  for (const b of solids) {
    if(b===skip)continue;
    const t = rayBox(a, d, b.x, b.z, b.w, b.d, b.y || 0, (b.y || 0) + b.h);
    if (t < range) { range = t; target = b; }
  }
  // Ground-level sight rays cannot touch a roof; avoid array copies in the hot path.
  if(Math.max(a.y,a.y+d.y*range)>=3.15)for(const b of INTERIOR_OVERHEAD){
    const t=rayBox(a,d,b.x,b.z,b.w,b.d,b.y,b.y+b.h);
    if(t<range){range=t;target=b;}
  }
  const endZ=a.z+d.z*range;
  if(Math.min(a.z,endZ)<=CATWALK.z+STAIR_REACH&&Math.max(a.z,endZ)>=CATWALK.z-STAIR_REACH){
    const endX=a.x+d.x*range;
    if(Math.min(a.x,endX)<=CATWALK.w/2+.05&&Math.max(a.x,endX)>=-CATWALK.w/2-.05){
      for(const b of CATWALK_SOLIDS){
        const t=rayBox(a,d,b.x,b.z,b.w,b.d,b.y,b.y+b.h);
        if(t<range){range=t;target=b;}
      }
    }
  }
  return { target, range };
}
function visible(a, b, solids) {
  const eyeY = (a.y||0) + eyeHeight(a), destY = (b.y || 0) + 1.2*stanceScale(b);
  const len = Math.hypot(b.x - a.x, destY - eyeY, b.z - a.z);
  if (!len) return true;
  const dir = { x: (b.x - a.x) / len, y: (destY - eyeY) / len, z: (b.z - a.z) / len };
  return !coverRay({x:a.x,y:eyeY,z:a.z},dir,len,solids).target;
}
function shieldFits(s,b,solids) {
  if(Math.abs(b.x)+b.w/2>=BOUNDS.x||Math.abs(b.z)+b.d/2>=BOUNDS.z)return false;
  for(const dx of [-b.w/2,b.w/2])for(const dz of [-b.d/2,b.d/2]){
    if(walkSurface(b.x+dx,b.z+dz,b.y+STEP_HEIGHT)!==b.y)return false;
  }
  const touches=o=>Math.abs(o.x-b.x)<(o.w+b.w)/2&&Math.abs(o.z-b.z)<(o.d+b.d)/2&&overlapsHeight(b.y,b.h,o);
  return !solids.some(touches)&&!INTERIOR_OVERHEAD.some(touches)&&!CATWALK_SOLIDS.some(touches)&&
    !s.players.some(a=>a.alive&&inside(a.x,a.z,b)&&overlapsHeight(a.y,bodyHeight(a),b));
}
function coverCorridor(s,p) {
  if(p.hero!=='duna' || p.charge<100 || p.ultimateUsed)return;
  const dir=direction(p.yaw);
  const alongZ=Math.abs(dir.z)>=Math.abs(dir.x);
  const plates=[-1,1].map(side=>({
    x:p.x+(alongZ?side*1.55:Math.sign(dir.x)*1.8),
    z:p.z+(alongZ?Math.sign(dir.z)*1.8:side*1.55),
    w:alongZ?.42:4, d:alongZ?4:.42, h:2, y:walkSurface(p.x,p.z,p.y), hp:200
  }));
  const solids=obstacles(s);
  if(plates.some(b=>!shieldFits(s,b,solids)))return;
  for(const plate of plates)effect(s,'shield',p,6,plate);
  spend(s,p);
}
function spend(s,p){
  p.charge=0;
  p.ultimateUsed=s.mode==='ruptura';
}
// Each operator has one ultimate. A refused activation keeps the full charge.
function ultimate(s,p){
  if(p.charge<100 || p.ultimateUsed)return;
  if(p.hero==='duna')return coverCorridor(s,p);
  if(p.hero==='iris'){
    effect(s,'surge',p,4,{pulses:3,next:0,radius:7});
    return spend(s,p);
  }
  if(p.hero==='nexo'){
    effect(s,'ring',p,7,{radius:7.5});
    return spend(s,p);
  }
  const holo=s.effects.find(e=>e.kind==='hologram' && e.owner===p.id && e.hp>0 && !e.echo && !e.echoShots);
  if(!holo)return;
  // The prism warns for 0.6 s, then repeats a three-round burst at the nearest visible rival.
  Object.assign(holo,{echo:.6,echoShots:0,echoLeft:0,ttl:Math.max(holo.ttl,1.4)});
  spend(s,p);
}
function gainCharge(p,amount){
  if(!p.ultimateUsed)p.charge=Math.min(100,p.charge+amount/HEROES[p.hero].ultRate);
}
function ability(s, p, which, input) {
  const cd = 'cd' + which;
  if (p[cd] > 0) return;
  const dir = direction(p.yaw), solids = obstacles(s);
  if (p.hero === 'nexo' && which === 1) {
    const targets=(s.outbreak?.enemies||s.players).filter(a=>a.team!==p.team && a.alive && a.connected!==false &&
      distance(p,a)<=14 && visible(p,a,solids));
    if(!targets.length)return;
    for(const a of targets){
      effect(s,'ping',p,3,{x:a.x,y:a.y+.35,z:a.z});
      if(a.zombie)a.markedUntil=s.tick+180;
      else recordSupport(a,p.id,'scan',3);
    }
  } else if (p.hero === 'duna' && which === 1) {
    const x = p.x + dir.x * 1.6, z = p.z + dir.z * 1.6;
    const horizontal = Math.abs(dir.z) >= Math.abs(dir.x);
    const b = { x, z, w: horizontal ? 2.7 : .42, d: horizontal ? .42 : 2.7, h: 2.0, y: walkSurface(p.x,p.z,p.y), hp: 165 };
    if(!shieldFits(s,b,solids))return;
    effect(s, 'shield', p, 4, b);
  } else if ((['duna','nexo'].includes(p.hero) && which === 2) || (p.hero === 'risco' && which === 1)) {
    let dx = dir.x, dz = dir.z;
    if (p.hero === 'risco') {
      const sign = input.moveX < 0 ? -1 : 1;
      dx = Math.cos(p.yaw) * sign; dz = -Math.sin(p.yaw) * sign;
    }
    const startX = p.x, startZ = p.z;
    const reach=p.hero==='nexo'?2.8:3.6;
    slide(p, dx * reach, dz * reach, solids);
    effect(s, 'dash', p, .32, { fromX: startX, fromZ: startZ });
  } else if (p.hero === 'risco') {
    const x = p.x + dir.x * 1.2, z = p.z + dir.z * 1.2;
    const y=walkSurface(x,z,p.y+STEP_HEIGHT), sameFloor=Math.abs(y-(p.y||0))<=STEP_HEIGHT+EPS;
    const valid=sameFloor&&volumeOpen(x,y,z,solids,RADIUS,bodyHeight(p));
    effect(s,'hologram',p,3,{x:valid?x:p.x,y:valid?y:walkSurface(p.x,p.z,p.y),
      z:valid?z:p.z,hp:55,yaw:p.yaw});
  } else if (which === 1) {
    const ally = s.outbreak?(p.hp<HEROES[p.hero].hp?p:null):s.players.filter(a => a !== p && a.alive && a.team === p.team && distance(p, a) <= 13 &&
      visible(p, a, solids)).sort((a,b) => a.hp / HEROES[a.hero].hp - b.hp / HEROES[b.hero].hp)[0];
    if (!ally) return;
    effect(s, 'heal', p, 3, { target: ally.id });
  } else {
    effect(s, 'ring', p, 5, { radius: 4.4 });
  }
  p[cd] = HEROES[p.hero].cooldowns[which - 1];
}

// Vaults are restricted to mapped low barriers, with a verified corridor and landing.
function startVault(p,solids,mx,mz){
  if(p.stamina<18||mz<.35||Math.abs(mx)>.45)return false;
  const d=direction(p.yaw),axis=Math.abs(d.x)>Math.abs(d.z)?'x':'z',cross=axis==='x'?'z':'x';
  if(Math.abs(d[axis])<.93)return false;
  const sign=Math.sign(d[axis]),size=axis==='x'?'w':'d',width=cross==='x'?'w':'d';
  for(const b of BLOCKS){
    if(b.kind!=='barrier'||b.h>1.4||b[size]>1.5)continue;
    if(Math.abs(p[cross]-b[cross])>b[width]/2-.2)continue;
    const near=b[axis]-sign*b[size]/2,gap=(near-p[axis])*sign;
    if(gap<RADIUS-.01||gap>1.05)continue;
    const end={x:p.x,z:p.z};
    end[axis]=b[axis]+sign*(b[size]/2+RADIUS+.16);
    if(!open(end.x,end.z,solids,.4))continue;
    const rest=solids.filter(o=>o!==b);
    if(!clearWalk(p,end,rest))continue;
    p.vault={x:p.x,z:p.z,tx:end.x,tz:end.z,h:b.h+.09,block:b.id};
    p.vaultLeft=.68;p.stamina-=18;p.sprintBlend=0;p.crouchAmount=0;p.vy=0;
    return true;
  }
  return false;
}
function advanceVault(p,solids,dt,s){
  const v=p.vault,b=BLOCKS.find(a=>a.id===v.block);
  const rest=solids.filter(a=>a!==b);
  // A new shield across the reserved corridor invalidates the traversal.
  if(!clearWalk({x:v.x,z:v.z},{x:v.tx,z:v.tz},rest)){
    p.x=v.x;p.z=v.z;p.y=0;p.vault=null;p.vaultLeft=0;p.moveMode='normal';return;
  }
  p.vaultLeft=down(p.vaultLeft,dt);
  const t=1-p.vaultLeft/.68;
  const progress=clamp((t-.22)/.56,0,1);
  p.x=v.x+(v.tx-v.x)*progress;p.z=v.z+(v.tz-v.z)*progress;
  p.y=v.h*Math.min(1,t/.22,(1-t)/.22);p.moveMode='vault';p.vy=0;
  if(!p.vaultLeft){p.vault=null;p.y=0;p.landingLeft=.18;p.landTick=s.tick;p.footTick=s.tick;p.footKind='land';p.footDistance=0;}
}
function move(s, p, i, dt) {
  if (finite(i.yaw)) p.yaw = i.yaw % (2 * Math.PI);
  if (finite(i.pitch)) p.pitch = clamp(i.pitch, -1.48, 1.48);
  const mx = finite(i.moveX) ? clamp(i.moveX, -1, 1) : 0;
  const mz = finite(i.moveZ) ? clamp(i.moveZ, -1, 1) : 0;
  const scale = Math.max(1, Math.hypot(mx, mz));
  const fast = s.effects.some(e => e.kind === 'ring' && e.team === p.team && distance(e, p) < e.radius);
  const profile=combatOf(p), grounded=!isAirborne(p,EPS)&&p.vy<=0;
  p.slideCooldown=down(p.slideCooldown,dt);
  p.landingLeft=down(p.landingLeft,dt);
  const solids=obstacles(s);
  if(p.vault){advanceVault(p,solids,dt,s);return;}
  if(!s.outbreak&&!p.bot&&i.jump===true&&!p.pressed.jump&&grounded&&p.y<=EPS&&!p.slideLeft&&!i.crouch&&!i.interact&&!i.fire&&!i.aim&&!p.reloadLeft&&!p.burst&&startVault(p,solids,mx,mz)){advanceVault(p,solids,dt,s);return;}
  if(i.crouch===true&&!p.pressed.crouch&&grounded&&p.sprintBlend>.7&&mz>.15&&p.stamina>=22&&!p.slideCooldown&&!p.slideLeft&&!i.fire&&!i.aim&&!i.interact&&!i.reload&&!p.reloadLeft&&!p.burst){
    const length=Math.hypot(mx,mz);
    p.slideX=(Math.cos(p.yaw)*mx-Math.sin(p.yaw)*mz)/length;
    p.slideZ=(-Math.sin(p.yaw)*mx-Math.cos(p.yaw)*mz)/length;
    p.slideLeft=.52;p.slideCooldown=1.35;p.stamina-=22;p.sprintBlend=0;
    p.footTick=s.tick;p.footKind='slide';p.footDistance=0;
  }
  // Movement always passes through the normal swept collision routine.
  if(p.slideLeft>0){
    if(i.interact||i.aim||i.fire||i.jump){p.slideLeft=0;}
    else{
      const duration=Math.min(dt,p.slideLeft),speed=(3+5*p.slideLeft/.52)*(profile.mobility??1);
      const x=p.x,z=p.z;
      slide(p,p.slideX*speed*duration,p.slideZ*speed*duration,solids);
      p.slideLeft=down(p.slideLeft,dt);
      if(Math.hypot(p.x-x,p.z-z)<speed*duration*.25)p.slideLeft=0;
      p.crouchAmount=clamp(p.crouchAmount+dt*10,0,1);p.moveMode='slide';
      fall(s,p,dt);
      return;
    }
  }
  const crouch=i.crouch===true&&grounded;
  const quiet=i.quiet===true&&!crouch;
  if(p.stamina<=0)p.sprintLock=true;
  if(p.stamina>=28)p.sprintLock=false;
  const sprint=i.sprint===true&&mz>.15&&!quiet&&!crouch&&!i.aim&&!i.fire&&!i.reload&&!p.reloadLeft&&!i.interact&&!i.jump&&grounded&&!p.landingLeft&&!p.burst&&!p.sprintLock&&p.stamina>0;
  p.stamina=clamp(p.stamina+(sprint?-MOVEMENT.drain:MOVEMENT.recover)*dt,0,MOVEMENT.staminaMax);
  if(p.stamina<=0)p.sprintLock=true;
  p.crouchAmount=clamp((p.crouchAmount||0)+(crouch?1:-1)*dt*8,0,1);
  const target=sprint?1:0;
  p.sprintBlend=clamp((p.sprintBlend||0)+clamp(target-(p.sprintBlend||0),-dt*7,dt*5),0,1);
  p.moveMode=crouch?'crouch':quiet?'quiet':sprint?'sprint':'normal';
  const base=crouch?MOVEMENT.crouch:quiet?MOVEMENT.quiet:
    MOVEMENT.walk+(MOVEMENT.sprint-MOVEMENT.walk)*(i.fire||i.aim||i.interact?0:p.sprintBlend);
  const speed = base * (fast ? 1.35 : 1) * (profile.mobility??1) * (i.aim===true&&!p.reloadLeft?(profile.aimSpeed??1):1) * (p.landingLeft>0?.8:1) * dt / scale;
  slide(p, (Math.cos(p.yaw) * mx - Math.sin(p.yaw) * mz) * speed,
    (-Math.sin(p.yaw) * mx - Math.cos(p.yaw) * mz) * speed, solids);
  if (i.jump && !p.pressed.jump && grounded && !crouch && p.crouchAmount<.1) p.vy=5.6;
  fall(s,p,dt);
}

// Local preview only. The host still resolves jumps, combat, movement abilities and objectives.
export function predictWalk(state,player,input,dt){
  if(!player.alive||!player.connected||!active(state)||player.vaultLeft||player.slideLeft||isAirborne(player,.08))return player;
  const copy={...player,vy:0,pressed:{jump:true,crouch:true},slideCooldown:0};
  move(state,copy,{...input,jump:false},clamp(dt,0,1/30));
  return copy;
}

// Traces one trigger pull from any origin. Operators take critical damage above HEAD_HEIGHT.
// Cosmetic impact metadata comes from the same authoritative ray as damage.
function shotImpact(target,x,y,z){
  if(!target)return {surface:'none'};
  if(target.kind==='floor')return {surface:'concrete',nx:0,ny:1,nz:0};
  if(target.alive||target.kind==='hologram')return {surface:'operator'};
  if(target.kind==='shield')return {surface:'shield'};
  const surface=target===GATE||['tank','machine','interior-roof','deck','rail','step','screen'].includes(target.kind)?'metal':target.kind==='crate'?'crate':'concrete';
  const faces=[
    [Math.abs(x-(target.x-target.w/2)),-1,0,0],[Math.abs(x-(target.x+target.w/2)),1,0,0],
    [Math.abs(y-(target.y||0)),0,-1,0],[Math.abs(y-((target.y||0)+target.h)),0,1,0],
    [Math.abs(z-(target.z-target.d/2)),0,0,-1],[Math.abs(z-(target.z+target.d/2)),0,0,1]
  ];
  const [,nx,ny,nz]=faces.reduce((best,face)=>face[0]<best[0]?face:best);
  return {surface,nx,ny,nz};
}
function shoot(s, p, eye, yaw, pitch, damages, extra = {}) {
  const cfg = extra.echo ? WEAPONS.carbine : weaponOf(p), solids = obstacles(s);
  const targets = [...s.players.filter(a => a.alive && a.team !== p.team),...(s.outbreak?.enemies||[]),
    ...s.effects.filter(e => e.kind === 'hologram' && e.team !== p.team),...(s.range?.targets||[])];
  const scatter=extra.echo?0:combatSpread(p);
  // Reproducible spread per shot; never trust a client-provided hit or random value.
  const seed=botSeed(p.id)+Math.imul(p.shots+1,7919)+Math.imul(s.round,104729);
  const angle=((seed>>>0)%6283)/1000;
  const radius=scatter*(.35+((seed>>>8)%100)/153);
  const driftX=Math.cos(angle)*radius,driftY=Math.sin(angle)*radius;
  const coverBudget=extra.echo?0:combatOf(p).cover||0;
  const pelletRadius=p.aim&&!extra.echo?.018:.029;
  let confirmed=false, critical=false, coverHit=false;
  for(let pellet=0;pellet<cfg.pellets;pellet++){
    const spin=angle+pellet*Math.PI/2;
    const dy=pellet?Math.cos(spin)*pelletRadius:0;
    const dp=pellet?Math.sin(spin)*pelletRadius:0;
    const dir=direction(yaw+dy+driftX,pitch+dp+driftY);
    const floor=dir.y<-EPS?-eye.y/dir.y:Infinity;
    const limit=Math.min(floor,cfg.range);
    const wall=coverRay(eye,dir,limit,solids);
    const findTarget=(hit,min)=> {
      for(const a of targets){
        const body=a.kind==='range-target'?RANGE_TARGET_BODY:null;
        const t=body?Math.min(...[body,RANGE_TARGET_HEAD].map(part=>
          rayBox(eye,dir,a.x,a.z,part.w,part.d,a.y+part.y-part.h/2,a.y+part.y+part.h/2))):
          rayBox(eye,dir,a.x,a.z,.77*(a.scale||1),.77*(a.scale||1),a.y||0,(a.y||0)+bodyHeight(a)*(a.scale||1));
        if(t>=min&&t<hit.range){hit.range=t;hit.target=a;}
      }
    };
    const point=t=>({toX:eye.x+dir.x*t,toY:eye.y+dir.y*t,toZ:eye.z+dir.z*t});
    let hit={...wall},entry=null,attenuation=1;
    findTarget(hit,0);
    if(coverBudget&&hit.target===wall.target&&wall.target?.permeable){
      const b=wall.target;
      const exit=rayBox(eye,dir,b.x,b.z,b.w,b.d,b.y||0,(b.y||0)+b.h,true);
      if(wall.range>EPS&&exit-wall.range<=coverBudget&&exit<limit){
        const next=coverRay(eye,dir,limit,solids,b);
        if(next.range>exit){
          const impact=point(wall.range);
          entry={...impact,...shotImpact(b,impact.toX,impact.toY,impact.toZ)};
          hit=next;
          findTarget(hit,exit);
          attenuation=.55;
        }
      }
    }
    if(hit.target?.kind==='range-target'){
      hit.target.hitTick=s.tick;
      confirmed=true;
      critical||=eye.y+dir.y*hit.range>=RANGE_TARGET_HEAD.y-RANGE_TARGET_HEAD.h/2;
    }else if(hit.target&&typeof hit.target.hp==='number'&&!(hit.target.protectedUntil>s.tick)){
      const crit=!hit.target.kind&&eye.y+dir.y*hit.range>=(hit.target.y||0)+HEAD_HEIGHT*stanceScale(hit.target)*(hit.target.scale||1);
      damages.push({target:hit.target,from:p,amount:cfg.damage*(crit?cfg.crit:1)*attenuation,crit,origin:eye,weaponId:extra.echo?'carbine':p.weaponId});
      if(hit.target.alive){confirmed=true;critical||=crit;coverHit||=!!entry;}
    }
    if(!pellet){
      const impact=point(hit.range);
      const material=hit.target||(hit.range===floor?{kind:'floor'}:null);
      effect(s,'shot',p,.16,{x:eye.x,y:eye.y,z:eye.z,...impact,hit:!!hit.target?.alive,
        weaponId:extra.echo?'carbine':p.weaponId,...shotImpact(material,impact.toX,impact.toY,impact.toZ),
        ...(entry&&{entry}),...extra});
    }
  }
  if(coverHit)p.coverHitTick=s.tick;
  if (confirmed) { p.hits++; p.hitTick = s.tick; }
  if (critical) { p.crits++; p.critTick = s.tick; }
}
function fire(s, p, damages) {
  const c=combatOf(p);
  const before=p.hits;
  shoot(s,p,{x:p.x,y:p.y+eyeHeight(p),z:p.z},p.yaw,clamp(p.pitch+p.recoilPitch,-1.48,1.48),damages);
  if(s.range){
    const stats=s.range.byWeapon[p.weaponId]||={shots:0,hits:0};
    stats.shots++;
    stats.hits+=p.hits-before;
  }
  const braced=p.crouchAmount>.9&&!isAirborne(p)&&p.combatMove<.05;
  p.recoilPitch=Math.min(c.cap,p.recoilPitch+c.recoil*(p.aim?.72:1)*(braced?.85:1));
  p.ammo--; p.shots++; p.shotTick = s.tick;
}
function echo(s, damages, dt) {
  for (const e of s.effects) {
    if (e.kind !== 'hologram' || !(e.echo > 0 || e.echoShots > 0)) continue;
    const p = s.players.find(a => a.id === e.owner);
    if (!p) { e.echo = e.echoShots = 0; continue; }
    if (e.echo > 0) { e.echo = down(e.echo, dt); if (!e.echo) e.echoShots = 3; else continue; }
    e.echoLeft = down(e.echoLeft || 0, dt);
    if (e.echoLeft) continue;
    const eye = { x: e.x, y: EYE, z: e.z };
    const foe = (s.outbreak?.enemies||s.players).filter(a => a.alive && a.team !== e.team && distance(e, a) < 40 &&
      visible({ x: e.x, y: 0, z: e.z }, a, obstacles(s))).sort((a, b) => distance(e, a) - distance(e, b))[0];
    const yaw = foe ? toward(e, foe) : e.yaw || 0;
    const pitch = foe ? Math.atan2((foe.y || 0) + 1.15*stanceScale(foe) - EYE, Math.max(.01, distance(e, foe))) : 0;
    e.yaw = yaw;
    shoot(s, p, eye, yaw, pitch, damages, { echo: true });
    e.echoShots--; e.echoLeft = .08;
  }
}

// Store help on the affected life only. No live tracking data goes to clients.
function recordSupport(player,owner,kind,seconds){
  if(player.id!==owner)player.support.set(owner,{kind,left:seconds});
}
function resolveAssists(s,victim,killer){
  const assists=[];
  for(const a of s.players){
    if(a===killer||a.team!==killer.team||!a.connected)continue;
    const help=victim.support.get(a.id)||killer.support.get(a.id);
    if(!help&&s.tick-(victim.contributors[a.id]??-Infinity)>600)continue;
    a.assists++;
    if(help&&!a.ultimateUsed)a.charge=Math.min(100,a.charge+5);
    assists.push({id:a.id,kind:help?.kind||'damage'});
  }
  return assists;
}

function applyDamage(s, damages) {
  const killedBy = new Map();
  for (const { target, from, amount, crit, origin=from, weaponId=from.weaponId } of damages) {
    if (target.hp <= 0) continue;
    if(target.zombie){wound(s,from,target,amount,crit);continue;}
    if (target.alive) {
      const dealt = Math.min(target.hp, amount);
      gainCharge(from, dealt);
      from.dealt += dealt;
    }
    // An enemy who spent a shot on cover or a decoy is vulnerable to a teammate's follow-up.
    if(target.team!==from.team&&(target.kind==='shield'||target.kind==='hologram')){
      recordSupport(from,target.owner,target.kind,2);
    }
    target.hp = Math.max(0, target.hp - amount);
    if (target.alive) {
      target.damageTick = s.tick;
      target.damageDirection=Math.round(toward(target,origin)*4/Math.PI);
      target.contributors[from.id] = s.tick;
      if (!target.hp) killedBy.set(target, { killer: from, crit: !!crit, weaponId });
    }
  }
  for (const [p, { killer, crit, weaponId }] of killedBy) {
    p.alive = false; p.deaths++; killer.kills++; award(killer,ECONOMY.kill);
    if(s.mode==='ruptura'){dropWeapon(s,p);resetLoadout(p);}
    if(s.mode==='matamata')s.score[killer.team]=Math.min(MODE_LIMITS.matamata,s.score[killer.team]+1);
    const assists=resolveAssists(s,p,killer);
    s.feed = [...s.feed.slice(-5), { id: ++s.feedSeq, tick: s.tick, killer: killer.id, victim: p.id, crit, weaponId, assists }];
    drop(s, p);
    if(s.mode!=='ruptura')p.respawnLeft=s.mode==='matamata'?DEATHMATCH.respawn:5;
    if (s.interact?.id === p.id) s.interact = null;
  }
  s.effects = s.effects.filter(e => e.hp !== 0);
}

function endRound(s, team, reason) {
  if(s.training){
    const attack=squadPlan(s).teams[s.attackTeam];
    const site=s.core?.site||attack.committed?.id;
    if(site)attack.history.results[site]=clamp(attack.history.results[site]*.6+(team===s.attackTeam?-2:5),-4,9);
  }
  s.score[team]++;
  const defeated=other(team);
  s.lossStreak[team]=0;
  s.lossStreak[defeated]++;
  const bonus=Math.min(ECONOMY.lossCap,(s.lossStreak[defeated]-1)*ECONOMY.lossStep);
  for(const p of s.players)award(p,p.team===team?ECONOMY.win:ECONOMY.loss+bonus);
  s.lastWinner = team;
  s.reason = reason;
  s.message = reason;
  s.phase = 'roundEnd';
  s.timeLeft = 7;
  s.interact = null;
}
function nextRound(s) {
  if (Math.max(...s.score) >= MODE_LIMITS.ruptura || s.round >= 6) return finishMatch(s, s.reason);
  s.round++; prepare(s);
}
function finishMatch(s, reason) {
  s.phase = 'finished';
  s.reason = reason;
  s.winner = s.score[0] === s.score[1] ? null : s.score[0] > s.score[1] ? 0 : 1;
  s.message = s.winner === null ? 'Empate' : 'Vitória da equipe ' + (s.winner + 1);
}
function occupants(s) {
  const zone = CONTROL_ZONES[s.control.index];
  const players = s.players.filter(p => p.alive && p.connected && distance(p, zone) <= zone.radius + EPS);
  const teams = new Set(players.map(p => p.team));
  return { players, occupancy: teams.size === 0 ? 'empty' : teams.size === 2 ? 'contested' : players[0].team };
}
function resolveControl(s, dt) {
  const control = s.control;
  const { players, occupancy } = occupants(s);
  control.occupancy = occupancy;
  if (typeof occupancy === 'number') {
    for (const p of players) p.controlSeconds += dt;
    control.fractions[occupancy] += dt;
    const points = Math.floor(control.fractions[occupancy] + EPS);
    if (points) {
      s.score[occupancy] += points;
      control.fractions[occupancy] = Math.max(0, control.fractions[occupancy] - points);
    }
  }
  control.rotationLeft = down(control.rotationLeft, dt);
  if (!control.rotationLeft && s.timeLeft > 0 && Math.max(...s.score) < MODE_LIMITS.controle) {
    control.index = (control.index + 1) % CONTROL_ZONES.length;
    control.rotationLeft = 60;
    control.fractions = [0, 0];
    control.occupancy = occupants(s).occupancy;
  }
}
function resolveExtraction(s, order, commands, dt) {
  const item = s.capsule;
  if (item.returnLeft > 0 && item.changedTick !== s.tick) {
    item.returnLeft = down(item.returnLeft, dt);
    if (item.returnLeft === 0) { delete item.y; Object.assign(item, newCapsule()); }
  }
  if (item.status === 'waiting') return;
  if (!item.carrier) {
    const picker = order.find(p => p.alive && commands.get(p)?.interact && itemDistance(p, item) <= 2 + EPS);
    if (!picker) return;
    delete item.y;
    Object.assign(item, { carrier: picker.id, status: 'carried', returnLeft: 0 });
  }
  const p = s.players.find(p => p.id === item.carrier);
  item.x = p.x; item.z = p.z;
  const base = DELIVERY_BASES[p.team];
  if (distance(p, base) > base.radius + EPS) return;
  p.deliveries++; award(p,ECONOMY.objective);
  s.score[p.team]++;
  const continuing = s.score[p.team] < MODE_LIMITS.extracao && s.timeLeft > 0;
  Object.assign(item, { status: 'waiting', carrier: null, x: null, z: null, returnLeft: continuing ? 8 : 0 });
}
function continuousResult(s) {
  if (Math.max(...s.score) >= MODE_LIMITS[s.mode]) {
    finishMatch(s, ({extracao:'Três cápsulas entregues',controle:'120 pontos de controle',matamata:MODE_LIMITS.matamata+' eliminações'})[s.mode]);
  } else if (!s.timeLeft) finishMatch(s, 'Tempo de partida encerrado');
}
function detonateCore(s) {
  if (s.phase !== 'armed' || s.detonation) return;
  const { x, z, site } = s.core;
  const origin = { x, y: .52, z };
  const solids = obstacles(s);
  const impacts = [];
  for (const p of s.players) {
    if (!p.alive || !p.connected) continue;
    const dx = p.x - x, dz = p.z - z, range = Math.hypot(dx, dz);
    if (range >= CORE_BLAST.radius) continue;
    let blocked = 0;
    for (const height of [.38, .95, 1.52]) {
      const dy = (p.y || 0) + height - origin.y;
      if (coverRay(origin, { x: dx, y: dy, z: dz }, 1, solids).target) blocked++;
    }
    const exposure = 1 - blocked / 3 * .72;
    const falloff = (1 - range / CORE_BLAST.radius) ** 2;
    const damage = Math.ceil(CORE_BLAST.damage * falloff * exposure);
    const strength = Math.sqrt(falloff) * exposure;
    const length = range || 1;
    const angle = s.players.indexOf(p) * 2.4;
    const vx = (range ? dx / length : Math.cos(angle)) * strength * CORE_BLAST.push;
    const vz = (range ? dz / length : Math.sin(angle)) * strength * CORE_BLAST.push;
    impacts.push({ id: p.id, strength, vx, vz });
    p.hp = Math.max(0, p.hp - damage);
    p.damageTick = s.tick;
    p.damageDirection=Math.round(toward(p,origin)*4/Math.PI);
    if (p.hp) continue;
    p.alive = false;
    p.deaths++;
    resetLoadout(p);
    s.feed = [...s.feed.slice(-5), { id: ++s.feedSeq, tick: s.tick, victim: p.id, cause: 'core' }];
  }
  s.detonation = { round: s.round, tick: s.tick, site, x, z, impacts };
  endRound(s, s.attackTeam, 'Núcleo detonado');
  s.timeLeft = CORE_BLAST.aftermath;
}

function advanceBlast(s, dt) {
  const elapsed = CORE_BLAST.aftermath - s.timeLeft;
  if (elapsed - dt >= CORE_BLAST.pushTime) return;
  const start = Math.max(0, elapsed - dt);
  const end = Math.min(elapsed, CORE_BLAST.pushTime);
  // Integrate the decaying impulse over the whole step, even when the host catches up.
  const impulse = (Math.exp(-6 * start) - Math.exp(-6 * end)) / 6;
  const solids = obstacles(s);
  for (const { id, vx, vz } of s.detonation.impacts) {
    const player = s.players.find(p => p.id === id);
    if (player?.connected) slide(player, vx * impulse, vz * impulse, solids);
  }
}

function resolveObjective(s, order, commands, dt) {
  if (s.phase === 'live' && !s.players.some(p => p.alive && p.team === s.attackTeam)) {
    return endRound(s, other(s.attackTeam), 'Ataque eliminado');
  }
  if (s.phase === 'live' && s.timeLeft === 0) return endRound(s, other(s.attackTeam), 'Tempo de ataque encerrado');
  function eligible(p) {
    const i = commands.get(p);
    return p.alive && i?.interact && !i.fire && !i.skill1 && !i.skill2 && p.shotTick !== s.tick;
  }
  if (s.phase === 'live' && !s.core.carrier) {
    const picker = order.find(p => p.team === s.attackTeam && eligible(p) && itemDistance(p, s.core) <= 2 + EPS);
    if (picker) { s.core.carrier = picker.id; delete s.core.y; }
  }
  const carrier = s.players.find(p => p.id === s.core.carrier);
  if (carrier) { s.core.x = carrier.x; s.core.z = carrier.z; }
  const location = carrier && siteOf(carrier);
  const kind = s.phase === 'armed' ? 'defuse' : 'plant';
  const candidates = order.filter(p => eligible(p) && (kind === 'plant' ? p === carrier && location :
    p.team !== s.attackTeam && itemDistance(p, s.core) <= 2 + EPS));
  let who = candidates.find(p => s.interact?.id === p.id);
  if (!who) who = candidates[0];
  if (!who) s.interact = null;
  else {
    const site = kind === 'plant' ? location.id : s.core.site;
    if (!s.interact || s.interact.id !== who.id || s.interact.site !== site || s.interact.kind !== kind)
      s.interact = { id: who.id, kind, site, progress: 0 };
    s.interact.progress = Math.min(1, s.interact.progress + dt / CORE_BLAST[kind]);
    if (s.interact.progress >= 1 - EPS) {
      s.interact = null;
      if (kind === 'plant') {
        who.plants++; award(who,ECONOMY.objective); s.phase = 'armed'; s.core = { ...location, carrier: null, site: location.id };
        s.timeLeft = CORE_BLAST.fuse; s.message = 'Núcleo ativo no reator ' + location.id;
        return;
      }
      who.defuses++; award(who,ECONOMY.objective);
      return endRound(s, other(s.attackTeam), 'Núcleo neutralizado');
    }
  }
  if (s.phase === 'armed' && s.timeLeft === 0) detonateCore(s);
}

// A two-metre navigation grid is built lazily, only by local training participants.
const nav = new Map(), elevatedNav=[];
function grid() {
  if (!nav.size) {
    const mx = Math.floor((BOUNDS.x - 1) / 2) * 2, mz = Math.floor((BOUNDS.z - 1) / 2) * 2;
    for (let x = -mx; x <= mx; x += 2) for (let z = -mz; z <= mz; z += 2) {
      if (volumeOpen(x,0,z,CLOSED_MAP,.5,1.8)) nav.set(x+','+z,{x,y:0,z,adj:[]});
    }
    for (const node of nav.values()) {
      for (const [dx,dz] of [[2,0],[-2,0],[0,2],[0,-2]]) {
        const n = nav.get((node.x + dx) + ',' + (node.z + dz));
        if (n && clearWalk(node, n, CLOSED_MAP)) node.adj.push(n);
      }
    }
    const elevated=CATWALK_NAV.map(pos=>({...pos,adj:[]}));
    for(const entrance of [elevated[0],elevated.at(-1)]){
      for(const ground of nav.values())if(distance(ground,entrance)<3.1&&clearWalk(entrance,ground,CLOSED_MAP)){
        entrance.adj.push(ground);ground.adj.push(entrance);
      }
    }
    for(const [index,node] of elevated.entries()){
      const next=elevated[index+1];
      if(next&&clearWalk(node,next,CLOSED_MAP)&&clearWalk(next,node,CLOSED_MAP)){
        node.adj.push(next);next.adj.push(node);
      }
      elevatedNav.push(node);
    }
  }
  return nav;
}
// Test the swept footprint once per block on the flat deck. This also catches
// clipped corners between samples while retaining the same navigation clearance.
function flatWalk(a,b,solids,clearance){
  const r=clearance??.4, dx=b.x-a.x,dz=b.z-a.z;
  if(Math.abs(b.x)>BOUNDS.x-r||Math.abs(b.z)>BOUNDS.z-r)return false;
  const first=clearance===undefined?1/Math.max(1,Math.ceil(Math.hypot(dx,dz)/.4)):0;
  const invX=dx?1/dx:0,invZ=dz?1/dz:0;
  for(const block of solids){
    const x=block.x-a.x,z=block.z-a.z,w=block.w/2+r,d=block.d/2+r;
    let entry=first,exit=1;
    if(dx){
      const lo=(x-w)*invX,hi=(x+w)*invX;
      entry=Math.max(entry,Math.min(lo,hi));exit=Math.min(exit,Math.max(lo,hi));
    }else if(Math.abs(x)>=w)continue;
    if(dz){
      const lo=(z-d)*invZ,hi=(z+d)*invZ;
      entry=Math.max(entry,Math.min(lo,hi));exit=Math.min(exit,Math.max(lo,hi));
    }else if(Math.abs(z)>=d)continue;
    if(entry<exit||entry===1&&inside(b.x,b.z,block,r))return false;
  }
  return true;
}
// Reverse shortest paths from the shelter. Rebuild only when a shield changes.
// Keep the visibility graph private and copy just the chosen turns into the HUD.
const escapeGraphs=new WeakMap();
function shelterGraph(exit,solids){
  const nodes=[];
  function add(x,z,cost=Infinity){
    if(open(x,z,solids,.4))nodes.push({x,z,cost,next:null,done:false});
  }
  for(let i=0;i<16;i++){
    const t=i*Math.PI/8;
    add(exit.x+(exit.radius-.15)*Math.cos(t),exit.z+(exit.radius-.15)*Math.sin(t),0);
  }
  for(const b of solids){
    if(b.kind==='wall')continue;
    for(const dx of [-1,1])for(const dz of [-1,1])
      add(b.x+dx*(b.w/2+.68),b.z+dz*(b.d/2+.68));
  }
  for(;;){
    let best=null;
    for(const n of nodes)if(!n.done&&n.cost<(best?.cost??Infinity))best=n;
    if(!best)break;
    best.done=true;
    for(const n of nodes){
      if(n.done)continue;
      const cost=best.cost+distance(best,n);
      if(cost<n.cost&&flatWalk(best,n,solids,.4)){
        n.cost=cost;n.next=best;
      }
    }
  }
  return {nodes,solids};
}
function escapeRoute(s,exit){
  const p=s.players[0],solids=obstacles(s);
  let graph=escapeGraphs.get(s.outbreak);
  if(!graph||graph.solids.length!==solids.length||solids.some((b,i)=>graph.solids[i]!==b)){
    graph=shelterGraph(exit,solids);
    escapeGraphs.set(s.outbreak,graph);
  }
  let next=null,length=Infinity;
  for(const n of graph.nodes){
    const cost=n.cost+distance(p,n);
    if(cost<length&&flatWalk(p,n,solids,RADIUS)){
      length=cost;next=n;
    }
  }
  if(!next)return null;
  const points=[{x:p.x,z:p.z}];
  for(let n=next;n;n=n.next)points.push({x:n.x,z:n.z});
  return {points,length};
}

function clearWalk(a,b,solids) {
  const alongDeck=Math.min(a.z,b.z)<=CATWALK.z+STAIR_REACH+.5&&Math.max(a.z,b.z)>=CATWALK.z-STAIR_REACH-.5&&
    Math.min(a.x,b.x)<=CATWALK.w/2+.5&&Math.max(a.x,b.x)>=-CATWALK.w/2-.5;
  if(!alongDeck)return flatWalk(a,b,solids);
  const n=Math.max(1,Math.ceil(distance(a,b)/.16));
  const start=a.y?walkSurface(a.x,a.z,a.y):0, end=b.y?walkSurface(b.x,b.z,b.y):0;
  const canStep=!!(start||end)&&!isAirborne(a);
  let y=start;
  for(let i=1;i<=n;i++){
    const x=a.x+(b.x-a.x)*i/n,z=a.z+(b.z-a.z)*i/n;
    const next=walkHeight(x,z,y,solids,.4,1.8,canStep);
    if(next===null||Math.abs(next-walkSurface(x,z,next))>EPS)return false;
    y=next;
  }
  return Math.abs(y-end)<=EPS;
}
const navDistance=(a,b)=>a.y||b.y?Math.hypot(a.x-b.x,a.z-b.z,2*((a.y||0)-(b.y||0))):distance(a,b);
function nearestNav(pos,solids=CLOSED_MAP) {
  const near = [];
  const nodes=grid(), y=pos.y||0;
  const consider=node=>{
    if(!node)return;
    const d=(pos.x-node.x)**2+(pos.z-node.z)**2+4*(y-node.y)**2;
    if(d<81)near.push([d,node]);
  };
  for(let x=Math.ceil((pos.x-9)/2)*2;x<pos.x+9;x+=2){
    for(let z=Math.ceil((pos.z-9)/2)*2;z<pos.z+9;z+=2)consider(nodes.get(x+','+z));
  }
  for(const node of elevatedNav)consider(node);
  near.sort((a,b) => a[0]-b[0]);
  for (const [,n] of near) if (clearWalk(pos,n,solids)) return n;
  return near.find(([,n])=>Math.abs((pos.y||0)-n.y)<.5)?.[1];
}
const routes=new Map();
export function routeTo(a,b,solids=CLOSED_MAP) {
  const shields=solids===CLOSED_MAP||solids===BLOCKS?[]:solids.filter(o=>o.kind==='shield');
  const start=nearestNav(a,solids),end=nearestNav(b,solids);
  if (!start || !end) return [];
  const key=start.x+','+start.y+','+start.z+'>'+end.x+','+end.y+','+end.z;
  const cached=shields.length?null:routes.get(key);
  const point=n=>({x:n.x,z:n.z,...(n.y&&{y:n.y})});
  if(cached)return cached.map(point);
  const queue = [start], prev = new Map([[start,null]]);
  for (let i = 0; i < queue.length && !prev.has(end); i++) {
    for (const n of queue[i].adj) {
      if(!prev.has(n)&&(!shields.length||clearWalk(queue[i],n,shields))){prev.set(n,queue[i]);queue.push(n);}
    }
  }
  if (!prev.has(end)) return [];
  const path = [];
  for(let n=end;n;n=prev.get(n))path.push(n);
  path.reverse();
  if(!shields.length){
    if(routes.size>=96)routes.delete(routes.keys().next().value);
    routes.set(key,path);
  }
  return path.map(point);
}
function waypoint(s, p, dest, solids) {
  if (clearWalk(p, dest, solids)) return dest;
  if (!p.route || navDistance(p.route.dest, dest) > 2 || !p.route.path.length || s.tick >= p.route.until) {
    p.route = { dest, until: s.tick + 180, path: routeTo(p,dest,solids) };
  }
  while (p.route.path.length && navDistance(p, p.route.path[0]) < .45) p.route.path.shift();
  return p.route.path[0] || dest;
}
// Host-only tactical memory; no network payload or external AI.
const botMemory = new WeakMap();
const squadMemory = new WeakMap();
const alive = p=>p.alive&&p.connected;
const leadership = {duna:0,nexo:1,iris:2,risco:3};
const CONTACT_TICKS = 240;
const personalities={
  duna:{retreat:-.05,spacing:2.8,cover:1.4,aid:5},
  risco:{retreat:-.08,spacing:5.5,cover:.5,aid:0},
  iris:{retreat:.08,spacing:3.5,cover:1.1,aid:10},
  nexo:{retreat:0,spacing:4.4,cover:.9,aid:3}
};
function makeHistory(){
  return {routes:[new Map(),new Map()],results:{A:0,B:0}};
}
function traffic(history,phase,site,tick){
  const keys=site.id==='A'?['quay','reactor-a']:['energy','reactor-b'];
  return keys.reduce((n,key)=>{
    const entry=history.routes[phase].get(key);
    return n+(entry?entry.value*2**(-(tick-entry.tick)/5400):0);
  },0);
}
function siteRisk(history,site,tick){
  return history.results[site.id]+Math.min(7,traffic(history,0,site,tick)*1.25);
}
function squadPlan(s){
  let plan=squadMemory.get(s);
  if(!plan||plan.round!==s.round){
    const previous=plan;
    const cfg=BOT_DIFFICULTIES[s.botDifficulty];
    plan={round:s.round,steps:new Map(),teams:[0,1].map(index=>{
      const history=previous?.teams[index].history||makeHistory();
      const standard=SITES[(s.round-1)%2], alternate=SITES[1-(s.round-1)%2];
      const site=(siteRisk(history,standard,s.tick)-siteRisk(history,alternate,s.tick))*cfg.memory>1.8
        ?alternate:standard;
      return {site,history,observations:new Map(),nextSite:0,refresh:0,tasks:new Map(),contacts:new Map(),
        lastUltimate:-Infinity};
    })};
    squadMemory.set(s,plan);
  }
  return plan;
}
function recordFootstep(s,p,oldX,oldZ){
  const travel=Math.hypot(p.x-oldX,p.z-oldZ);
  const quiet=p.moveMode==='quiet'||p.moveMode==='crouch';
  if(quiet||isAirborne(p)||p.moveMode==='slide')p.footDistance=0;
  else if(travel>.001&&p.footTick!==s.tick){
    p.footDistance+=travel;
    if(p.footDistance>=(p.moveMode==='sprint'?2.1:1.65)){
      p.footDistance=0;p.footTick=s.tick;p.footKind=p.moveMode==='sprint'?'run':'walk';
    }
  }
  if(s.training&&p.footTick===s.tick){
    squadPlan(s).steps.set(p.id,{team:p.team,x:p.x,y:p.y,z:p.z,tick:s.tick});
  }
}
function reportContact(s,p,target){
  if(target.kind==='hologram')return;
  const team=squadPlan(s).teams[p.team], sector=mapSector(target)?.id;
  team.contacts.set(target.id,{x:target.x,y:target.y,z:target.z,tick:s.tick});
  const previous=team.observations.get(target.id);
  if(!sector||previous?.sector===sector||s.tick-(previous?.tick??-Infinity)<30)return;
  team.observations.set(target.id,{sector,tick:s.tick});
  // Keep observations of attackers and defenders separate across the side swap.
  const route=team.history.routes[p.team===s.attackTeam?0:1], entry=route.get(sector);
  const retained=entry?entry.value*2**(-(s.tick-entry.tick)/5400):0;
  route.set(sector,{value:Math.min(10,retained+1),tick:s.tick});
}
function chooseSquadSite(s,carrier,team,contacts){
  if(s.tick<team.nextSite||s.interact?.kind==='plant'||s.timeLeft<15)return;
  team.nextSite=s.tick+150;
  const cfg=BOT_DIFFICULTIES[s.botDifficulty];
  const cost=site=>distance(carrier,site)+distance(team.leader,site)*.15+cfg.memory*siteRisk(team.history,site,s.tick)+
    contacts.reduce((n,c)=>n+Math.max(0,18-distance(c,site))*1.3,0);
  const alt=SITES.find(site=>site!==team.site);
  if(distance(carrier,team.site)>5&&cost(alt)+9<cost(team.site))team.site=alt;
}
const PATROL_ROUTES=[{x:-12,z:3},{x:12,z:6},{x:0,z:10},{x:0,z:-13},{x:0,z:19}];
function defuseSeconds(s,p){
  return CORE_BLAST.defuse*(1-(s.interact?.id===p.id&&s.interact.kind==='defuse'?s.interact.progress:0));
}
function defuseTravel(p,core,solids){
  const direct=Math.max(0,itemDistance(p,core)-2);
  return direct/(MOVEMENT.walk*(combatOf(p).mobility||1))*(direct&&!clearWalk(p,core,solids)?1.45:1);
}
function postPlantPosition(p,core,solids,occupied,attacking){
  let best=null,cost=-Infinity;
  const heading=attacking?Math.PI:0;
  for(const reach of [5.8,8.5,11]){
    for(let i=0;i<12;i++){
      const d=direction(heading+i*Math.PI/6);
      const point={x:core.x+d.x*reach,y:0,z:core.z+d.z*reach};
      if(Math.abs(point.x)>BOUNDS.x-.7||Math.abs(point.z)>BOUNDS.z-.7||
        !volumeOpen(point.x,0,point.z,solids,.56,1.8)||
        occupied.some(q=>distance(point,q)<4.4))continue;
      const seesCore=visible(point,core,solids);
      if(attacking&&!seesCore)continue;
      const score=(seesCore?6:0)+reach*.26-navDistance(point,p)*.37+
        (clearWalk(p,point,solids)?3:0)+(attacking?-d.z:d.z);
      if(score>cost){best=point;cost=score;}
    }
  }
  return best||supportPosition(core,Math.floor(p.x),solids,heading,5);
}
function blastEscape(p,core,solids){
  if(distance(p,core)>=CORE_BLAST.radius+1)return p;
  const heading=toward(core,p);
  let best=null,score=-Infinity;
  for(let i=0;i<12;i++){
    const d=direction(heading+i*Math.PI/6);
    const point={x:core.x+d.x*(CORE_BLAST.radius+1),y:0,z:core.z+d.z*(CORE_BLAST.radius+1)};
    if(Math.abs(point.x)>BOUNDS.x-.7||Math.abs(point.z)>BOUNDS.z-.7||
      !volumeOpen(point.x,0,point.z,solids,.55,1.8))continue;
    const weight=-navDistance(p,point)+(clearWalk(p,point,solids)?8:0);
    if(weight>score){best=point;score=weight;}
  }
  return best||supportPosition(p,0,solids,heading,5);
}
function coordinateSquad(s,p,plan,carrier){
  const team=plan.teams[p.team], attacking=p.team===s.attackTeam;
  const mode=s.mode==='ruptura'?s.phase: s.mode==='controle'?s.control.index:s.mode==='extracao'?s.capsule.status:s.mode;
  if(s.tick<team.refresh&&team.mode===mode&&team.carrier===carrier&&team.bots.every(alive))return team;
  team.refresh=s.tick+24;team.mode=mode;team.carrier=carrier;
  const bots=s.players.filter(a=>a.team===p.team&&a.bot&&alive(a));
  team.bots=bots;
  team.leader=bots.reduce((best,a)=>!best||leadership[a.hero]<leadership[best.hero]?a:best,null);
  const tasks=team.tasks, previousDefuser=team.defuser;
  const cfg=BOT_DIFFICULTIES[s.botDifficulty];
  tasks.clear();team.defuser=null;
  for(const [id,c] of team.contacts)if(s.tick-c.tick>=CONTACT_TICKS)team.contacts.delete(id);
  const contacts=[...team.contacts.values()];
  const choose=(role,target,bonus=()=>0)=>{
    let selected=null,best=Infinity;
    for(const a of bots){
      if(tasks.has(a.id))continue;
      const cost=navDistance(a,target)-bonus(a);
      if(cost<best){selected=a;best=cost;}
    }
    if(selected)tasks.set(selected.id,{role,target});
    return selected;
  };
  if(carrier?.team===p.team&&carrier.bot)tasks.set(carrier.id,{role:'carrier'});
  if(s.mode==='controle'){
    const zone=CONTROL_ZONES[s.control.index];
    choose('holder',zone,a=>a.hero==='duna'?4:0);
    const guard=choose('screen',zone,a=>a.hero==='nexo'?3:0);
    if(guard&&bots.length<3&&s.control.occupancy!==p.team)tasks.set(guard.id,{role:'holder',target:zone});
  }else if(s.mode==='extracao'){
    if(!carrier&&s.capsule.status!=='waiting')choose('collector',s.capsule);
    else if(carrier?.team===p.team)choose('escort',carrier,a=>a.hero==='duna'?5:a.hero==='iris'?3:0);
    else if(carrier){
      // The capsule's carrier position is hidden. Prioritize sightings near the delivery pad.
      const base=DELIVERY_BASES[other(p.team)];
      const contact=contacts.filter(c=>distance(c,base)<27).sort((a,b)=>b.tick-a.tick)[0];
      choose('intercept',contact||base,a=>a.hero==='risco'?4:0);
      choose('screen',base,a=>a.hero==='duna'?3:0);
    }
  }else if(s.mode==='matamata'){
    return team;
  }else if(s.phase==='armed'){
    const solids=obstacles(s);
    const activeDefuser=s.interact?.kind==='defuse'?s.players.find(a=>a.id===s.interact.id&&alive(a)):null;
    if(!attacking&&(!activeDefuser||activeDefuser.bot)){
      const eta=a=>defuseSeconds(s,a)+defuseTravel(a,s.core,solids);
      team.defuser=activeDefuser||bots.filter(a=>eta(a)<=s.timeLeft+.02)
        .sort((a,b)=>eta(a)-eta(b)+(a===previousDefuser?-.32:0)+(b===previousDefuser ? .32 : 0))[0];
      if(team.defuser)tasks.set(team.defuser.id,{role:'defuser',target:s.core});
    }
    if(team.coverSite!==s.core.site||!team.coverPositions){
      team.coverSite=s.core.site;team.coverPositions=new Map();
    }
    const occupied=[];
    for(const bot of bots){
      if(tasks.has(bot.id))continue;
      let target=team.coverPositions.get(bot.id);
      if(!target||!volumeOpen(target.x,target.y||0,target.z,solids,.53,1.8)||occupied.some(q=>distance(q,target)<4.4)){
        target=postPlantPosition(bot,s.core,solids,occupied,attacking);
        team.coverPositions.set(bot.id,target);
      }
      occupied.push(target);
      tasks.set(bot.id,{role:attacking?'postplant':'retake-cover',target});
    }
  }else if(s.phase==='live'&&attacking){
    if(carrier?.bot){
      chooseSquadSite(s,carrier,team,contacts);
      if(distance(carrier,team.site)<12)team.committed=team.site;
    }
    if(!carrier)choose('collector',s.core);
    else choose('escort',carrier,a=>a.hero==='duna'?7:a.hero==='iris'?4:0);
    choose('flank',team.site,a=>a.hero==='risco'?7:a.hero==='nexo'?3:0);
  }else if(s.phase==='live'){
    const numbers=SITES.map(site=>contacts.filter(c=>distance(c,site)<10).length);
    const liveResponse=numbers[0]>numbers[1]?0:1;
    const weights=SITES.map(site=>traffic(team.history,1,site,s.tick));
    const learned=weights[0]>weights[1]?0:1;
    const remembered=numbers[liveResponse]<2&&bots.length>=3&&Math.abs(weights[0]-weights[1])*cfg.memory>2.4;
    const response=remembered?learned:liveResponse;
    if((numbers[response]>=2||remembered)&&bots.length>=2){
      choose('guard',SITES[1-response],a=>a.hero==='duna'?3:0);
      if(bots.length>=3)choose('guard',SITES[response]);
      choose('rotate',SITES[response],a=>a.hero==='risco'||a.hero==='nexo'?4:0);
    }
    for(const site of SITES)if(![...tasks.values()].some(task=>task.target===site)){
      choose('guard',site,a=>a.hero==='duna'?3:0);
    }
  }
  // Keep the operator assigned to the objective. A free bot can answer a
  // teammate's ping or get between a known threat and a wounded ally.
  const free=a=>[undefined,'flank','screen','intercept'].includes(tasks.get(a.id)?.role);
  const mark=s.effects.findLast(e=>e.kind==='ping'&&e.team===p.team&&
    s.players.some(a=>a.id===e.owner&&!a.bot&&alive(a)));
  if(mark){
    const responder=bots.filter(a=>{
      if(distance(a,mark)>=15)return false;
      const task=tasks.get(a.id);
      return free(a)||(['guard','holder'].includes(task?.role)&&distance(task.target,mark)<6);
    })
      .sort((a,b)=>distance(a,mark)-distance(b,mark))[0];
    if(responder)tasks.set(responder.id,{role:'ping',target:mark,normal:tasks.get(responder.id)});
  }
  const injured=s.players.filter(a=>a.team===p.team&&alive(a)&&a.hp/HEROES[a.hero].hp<cfg.assist)
    .sort((a,b)=>a.hp/HEROES[a.hero].hp-b.hp/HEROES[b.hero].hp)[0];
  if(injured&&contacts.some(c=>distance(c,injured)<14)){
    const helper=bots.filter(a=>a!==injured&&free(a)&&distance(a,injured)<12)
      .sort((a,b)=>(distance(a,injured)-personalities[a.hero].aid)-(distance(b,injured)-personalities[b.hero].aid))[0];
    if(helper)tasks.set(helper.id,{role:'aid',target:injured,normal:tasks.get(helper.id)});
  }
  return team;
}
function supportPosition(origin,slot,solids,heading=0,reach=2.8){
  const side=slot%2?1:-1;
  const floor=origin.y?walkSurface(origin.x,origin.z,origin.y):0;
  for(const angle of [heading+side*1.1,heading-side*1.1,heading+side*2,heading-side*2,heading+Math.PI,heading]){
    const d=direction(angle),x=origin.x+d.x*reach,z=origin.z+d.z*reach;
    if(!floor&&(nearCatwalk(x,z,.7)?volumeOpen(x,0,z,solids,.6,1.8):open(x,z,solids,.6)))return {x,z};
    if(floor){
      const y=walkSurface(x,z,floor+STEP_HEIGHT);
      if(y&&Math.abs(y-floor)<.7&&volumeOpen(x,y,z,solids,.5,1.8))return {x,y,z};
    }
  }
  return {x:origin.x,y:floor,z:origin.z};
}
function recoverBot(s,p,m,dest,solids){
  if(s.tick<(m.progressAt||0))return;
  const stuck=m.progress&&navDistance(p,m.progress)<.45&&navDistance(p,dest)>1.5;
  m.progress={x:p.x,y:p.y,z:p.z};m.progressAt=s.tick+45;
  if(!stuck)return;
  p.route=null;m.way=null;m.navAt=0;
  // Local escape only when the last intended movement failed; never teleport.
  const heading=toward(p,dest);
  const side=m.escapeSide||1;
  for(const angle of [side*1.57,-side*1.57,side*2.35,-side*2.35,Math.PI]){
    const d=direction(heading+angle),x=p.x+d.x*1.8,z=p.z+d.z*1.8;
    const candidate={x,z,y:walkSurface(x,z,p.y+STEP_HEIGHT)};
    if(clearWalk(p,candidate,solids)){
      m.escape=candidate;m.escapeUntil=s.tick+28;m.escapeSide=-side;break;
    }
  }
}
function botSeed(id){
  let seed=0;
  for(const c of String(id))seed=(Math.imul(seed,31)+c.charCodeAt(0))>>>0;
  return seed;
}
function botCover(p,foe,solids){
  const yaw=toward(foe,p);
  let best=null,bestScore=-Infinity;
  for(const angle of [0,.7,-.7,1.4,-1.4]){
    const d=direction(yaw+angle),c={x:p.x+d.x*3,z:p.z+d.z*3,y:p.y};
    if(!open(c.x,c.z,solids,.5)||!clearWalk(p,c,solids))continue;
    const score=(!visible(c,foe,solids)?10*personalities[p.hero].cover:0)+distance(c,foe)*.1-Math.abs(angle);
    if(score>bestScore){best=c;bestScore=score;}
  }
  return best;
}
function botInput(s, p) {
  const attacking = p.team === s.attackTeam;
  const slot = s.players.filter(a => a.team === p.team).indexOf(p);
  const guard=SITES[slot%2];
  let m=botMemory.get(p);
  if(!m){m={seed:botSeed(p.id),scan:0,foe:null,react:0,navAt:0};botMemory.set(p,m);}
  const plan=squadPlan(s);
  const cfg=BOT_DIFFICULTIES[botDifficultyOf(s.botDifficulty)];
  const personality=personalities[p.hero];
  const solids=obstacles(s);
  if(s.tick>=m.scan){
    const old=m.foe;
    const targets=[...s.players.filter(a=>a.alive&&a.connected),...s.effects.filter(e=>e.kind==='hologram'&&e.hp>0)];
    const facing=direction(p.yaw);
    const sightings=targets.filter(a=>{
      if(a.team===p.team)return false;
      const range=distance(p,a),dot=facing.x*(a.x-p.x)+facing.z*(a.z-p.z);
      return range<28&&dot>=-.26*range&&visible(p,a,solids);
    });
    const seen=sightings.sort((a,b)=>(distance(p,a)-(a.id===old?.id?2:0))-(distance(p,b)-(b.id===old?.id?2:0)))[0];
    m.foe=seen?{id:seen.id,kind:seen.kind,bot:seen.bot,x:seen.x,y:seen.y,z:seen.z}:null;
    if(seen){
      if(seen.id!==old?.id)m.react=s.tick+cfg.reaction+m.seed%cfg.jitter;
      for(const target of sightings)reportContact(s,p,target);
    }else{
      // Investigate a nearby audible shot, not a hidden enemy's live coordinates.
      const sound=s.effects.filter(e=>e.kind==='shot'&&e.team!==p.team&&distance(p,e)<16)
        .sort((a,b)=>distance(p,a)-distance(p,b))[0];
      if(sound&&m.heardShot!==sound.id){m.heardShot=sound.id;m.heard={x:sound.x,z:sound.z,tick:s.tick};}
      else {const foot=[...plan.steps.values()].filter(e=>e.team!==p.team&&s.tick-e.tick<36&&distance(p,e)<8).sort((a,b)=>distance(p,a)-distance(p,b))[0];if(foot)m.heard={x:foot.x,y:foot.y,z:foot.z,tick:foot.tick};}
    }
    m.scan=s.tick+cfg.scan+m.seed%4;
  }
  const foe=m.foe;
  const carrier=s.players.find(a=>a.id===(s.core||s.capsule)?.carrier);
  const team=coordinateSquad(s,p,plan,carrier), assignment=team.tasks.get(p.id);
  const supportOrder=assignment?.role==='ping'||assignment?.role==='aid';
  const task=supportOrder?assignment.normal:assignment;
  const role=task?.role, site=team.site;
  const i={yaw:p.yaw,pitch:0,moveX:0,moveZ:0};
  let dest,retreating=false;
  if(s.mode==='controle'){
    const zone=CONTROL_ZONES[s.control.index];
    const reach=role==='holder'||s.control.occupancy!==p.team?1.6:4;
    dest=supportPosition(zone,slot,solids,p.team?0:Math.PI,reach);
  }else if(s.mode==='extracao'){
    if(carrier===p)dest=DELIVERY_BASES[p.team];
    else if(carrier?.team===p.team)dest=supportPosition(carrier,slot,solids,toward(carrier,DELIVERY_BASES[p.team]),role==='escort'?2.6:4);
    else if(role==='collector'){
      dest=s.capsule;i.interact=itemDistance(p,dest)<=1.85;
    }else if(role==='intercept')dest=task.target;
    else dest=supportPosition(task?.target||CAPSULE_SPAWN,slot,solids,p.team?0:Math.PI,4);
  }else if(s.mode==='matamata'){
    const contact=[...team.contacts.values()].filter(c=>s.tick-c.tick<125).sort((a,b)=>distance(a,p)-distance(b,p))[0];
    const lane=PATROL_ROUTES[(slot+Math.floor((s.tick+m.seed%180)/360))%PATROL_ROUTES.length];
    dest=foe||contact||(m.heard&&s.tick-m.heard.tick<95?m.heard:lane);
    if(foe&&distance(p,foe)<6.5)dest=p;
  }else if(s.phase==='armed'){
    const onSite=itemDistance(p,s.core)<=2+EPS;
    const timeNeeded=defuseSeconds(s,p)+defuseTravel(p,s.core,solids);
    const retreat=!attacking&&s.timeLeft+.02<timeNeeded&&(!team.defuser||s.timeLeft<CORE_BLAST.defuse);
    if(!attacking&&role==='defuser'&&s.timeLeft+.02>=timeNeeded){
      dest=s.core;i.interact=onSite;
    }else if(retreat){
      retreating=true;
      if(!m.blastEscape||m.blastSite!==s.core.site){
        m.blastSite=s.core.site;m.blastEscape=blastEscape(p,s.core,solids);
      }
      dest=m.blastEscape;
    }else dest=task?.target||supportPosition(s.core,slot,solids,attacking?Math.PI:0,6);
    if(!i.interact&&navDistance(p,dest)<=1)i.yaw=toward(p,s.core);
  }else if(attacking){
    if(role==='collector'){
      dest=s.core;
      const human=s.players.find(a=>!a.bot&&a.team===p.team&&alive(a)&&itemDistance(a,s.core)<4);
      i.interact=!(human&&s.timeLeft>99)&&itemDistance(p,dest)<=1.85;
    }else if(role==='carrier'){
      dest=site;i.interact=itemDistance(p,site)<=1.85;
    }else if(role==='escort'){
      dest=supportPosition(carrier,slot,solids,toward(carrier,site),2.7);
    }else{
      const origin=carrier?.team===p.team&&distance(carrier,site)>12?carrier:site;
      dest=supportPosition(origin,slot,solids,toward(origin,site),role==='flank'?6:4);
    }
  }else{
    const defend=task?.target||guard;
    dest={x:defend.x+(slot?1:-1),z:defend.z+(role==='rotate'?2.5:-3)};
    if(!foe&&role!=='rotate'&&m.heard&&s.tick-m.heard.tick<150&&distance(m.heard,defend)<11)
      dest=m.heard;
  }
  const critical=carrier===p||role==='collector'||role==='defuser';
  const low=p.hp<HEROES[p.hero].hp*clamp(cfg.retreat+personality.retreat,.15,.65);
  if(assignment?.role==='ping'&&!critical&&!i.interact&&!foe){
    const mark=assignment.target,y=walkSurface(mark.x,mark.z,mark.y+.08);
    if(volumeOpen(mark.x,y,mark.z,solids,.5,1.8))dest={x:mark.x,y,z:mark.z};
  }else if(assignment?.role==='aid'&&alive(assignment.target)&&!i.interact){
    const ally=assignment.target, known=[...team.contacts.values()].find(c=>distance(c,ally)<14);
    const heading=known?toward(ally,known):p.yaw;
    dest=supportPosition(ally,slot,solids,p.hero==='iris'?heading+Math.PI:heading,personality.spacing);
  }
  const empty=!p.ammo&&(p.weaponId==='service'||p.slot===2||!p.sidearmAmmo);
  if(!i.interact&&!retreating&&(!critical||role==='carrier')&&foe&&(low||empty)){
    if(s.tick>=(m.coverAt||0)){m.cover=botCover(p,foe,solids);m.coverAt=s.tick+40;}
    if(m.cover)dest=m.cover;
  }else m.cover=null;
  // The attacking flanker can use the high crossing when the objective is ahead.
  if(!supportOrder&&role==='flank'&&!i.interact&&!foe&&s.phase==='live'&&s.mode==='ruptura'){
    if(p.y>2.5&&p.z<CATWALK.z+.65)m.crossed=true;
    if(!m.crossed&&p.z>=CATWALK.z-.5&&Math.abs(p.x)<7)dest=CATWALK;
    else if(!m.flanked&&s.timeLeft>28&&p.z>6&&carrier?.team===p.team&&distance(carrier,site)>17){
      dest={x:Math.sign(site.x)*13,z:13};
      if(distance(p,dest)<1)m.flanked=true;
    }
  }
  let heading = p.yaw;
  if(!i.interact&&navDistance(p,dest)>1.5){
    recoverBot(s,p,m,dest,solids);
    if(m.escape&&s.tick<m.escapeUntil&&distance(p,m.escape)>.55)dest=m.escape;
  }else{m.progress=null;m.escape=null;}
  if (!i.interact && navDistance(p,dest) > .55) {
    if(!m.way||s.tick>=m.navAt||navDistance(m.dest,dest)>1.5||m.gate!==s.gate.open||navDistance(p,m.way)<.5){
      if(m.gate!==s.gate.open)p.route=null;
      m.way=waypoint(s,p,dest,solids);m.dest={x:dest.x,y:dest.y,z:dest.z};m.navAt=s.tick+10;m.gate=s.gate.open;
    }
    heading=toward(p,m.way);i.yaw=heading;i.moveZ=1;
  }
  const weapon=weaponOf(p);
  const cycle=(s.tick+m.seed%137)%cfg.window;
  // Independent bursts, reaction delay, and bounded aim error keep practice fair.
  if(!i.interact&&foe&&s.tick>=m.react&&cycle<cfg.burst&&distance(p,foe)<Math.min(28,weapon.range)
    &&(foe.bot||foe.kind==='hologram'||(s.tick+m.seed%83)%320<cfg.humanWindow)){
    const liveTarget=foe.kind==='hologram'?s.effects.find(e=>e.id===foe.id&&e.hp>0):
      s.players.find(a=>a.id===foe.id&&alive(a));
    if(liveTarget&&distance(p,liveTarget)<Math.min(28,weapon.range)&&visible(p,liveTarget,solids)){
      const error=Math.sin(s.tick*.037+m.seed%101)*cfg.error;
      i.yaw=toward(p,liveTarget)+error;
      i.pitch=Math.atan2((liveTarget.y||0)+1.15*stanceScale(liveTarget)-p.y-eyeHeight(p),Math.max(.01,distance(p,liveTarget)))+error*.35;
      if(i.moveZ){i.moveZ=Math.cos(heading-i.yaw);i.moveX=-Math.sin(heading-i.yaw);}
      i.fire=true;
      i.aim=p.weaponId==='marksman'||distance(p,liveTarget)>12;
      i.pitch-=p.recoilPitch||0;
    }
  }
  if(!foe&&!i.interact&&m.heard&&s.tick-m.heard.tick<42&&distance(p,m.heard)<12){
    i.yaw=toward(p,m.heard);
    if(i.moveZ){i.moveZ=Math.cos(heading-i.yaw);i.moveX=-Math.sin(heading-i.yaw);}
  }
  const heardThreat=m.heard&&s.tick-m.heard.tick<68&&distance(p,m.heard)<12;
  i.reload=!i.interact&&(!p.ammo||(!foe&&!heardThreat&&p.ammo<=Math.floor(weapon.ammo*cfg.reload)));
  if(i.reload)i.fire=i.aim=false;
  // Higher-difficulty bots use the existing movement rules, never special speed.
  if(['hard','expert'].includes(s.botDifficulty)&&!i.interact){
    i.sprint=!foe&&!i.reload&&i.moveZ>.7&&distance(p,dest)>9&&p.stamina>35;
    i.crouch=!!i.fire&&!critical&&distance(p,foe)>12&&Math.abs(i.moveZ)<.1&&Math.abs(i.moveX)<.1;
  }
  // Preserve objective interactions. A bot can switch to its loaded sidearm rather than
  // stand exposed with an empty primary; return to the primary when the threat is gone.
  if(!i.interact&&!p.burst){
    if(p.slot===1&&p.weaponId!=='service'&&!p.ammo&&p.sidearmAmmo>0&&foe&&distance(p,foe)<18)i.slot=2;
    else if(p.slot===2&&(!foe||(!p.ammo&&p.holsteredAmmo>0)))i.slot=1;
    if(i.slot){i.fire=false;i.reload=false;i.aim=false;}
  }
  if(!i.interact){
    let emergency=false;
    const allies=s.players.filter(a=>a.alive&&a.connected&&a.team===p.team);
    const injured=allies.some(a=>a!==p&&a.hp<HEROES[a.hero].hp*.78&&distance(p,a)<=13&&visible(p,a,solids));
    const closeAlly=allies.some(a=>a!==p&&distance(p,a)<7);
    if(p.hero==='iris'){
      i.skill1=injured&&!p.cd1;
      i.skill2=!!foe&&closeAlly&&!p.cd2&&low;
      const nearHurt=allies.filter(a=>distance(a,p)<6&&a.hp<HEROES[a.hero].hp*.55);
      emergency=nearHurt.length>=2||nearHurt.some(a=>a.hp<HEROES[a.hero].hp*.26);
      i.ultimate=p.charge>=100&&nearHurt.length>0;
    }else if(p.hero==='duna'){
      const protect=role==='escort'||assignment?.role==='aid'||s.phase==='armed'&&!attacking&&role!=='defuser';
      i.skill1=!!foe&&distance(p,foe)<14&&(low||protect)&&!p.cd1&&!critical;
      if(i.skill1){i.yaw=toward(p,foe);i.moveX=i.moveZ=0;}
      i.ultimate=!i.skill1&&p.charge>=100&&!!i.fire&&!critical;
    }else if(p.hero==='risco'){
      i.skill2=!!foe&&i.fire&&!p.cd2;
      i.ultimate=p.charge>=100&&!!foe&&s.effects.some(e=>e.kind==='hologram'&&e.owner===p.id&&e.hp>0);
    }else if(p.hero==='nexo'){
      i.skill1=!!foe&&distance(p,foe)<=14&&!p.cd1;
      i.ultimate=p.charge>=100&&closeAlly&&!!foe;
    }
    if(!emergency&&s.tick-team.lastUltimate<cfg.ultimateGap)i.ultimate=false;
  }
  return i;
}

export function step(s, inputs = {}, dt = 1 / 60) {
  if (s.phase === 'finished' || !finite(dt) || dt <= 0) return;
  s.tick++;
  const objectiveDt=s.phase==='armed'?Math.min(dt,s.timeLeft):dt;
  for(const p of s.players){const i=Object.hasOwn(inputs,p.id)?inputs[p.id]:null;if(i?.buy && i.buy.round===s.round && Number.isSafeInteger(i.buy.seq)&&i.buy.seq>0)buyWeapon(s,p.id,i.buy.id,i.buy.seq);}
  if(s.range){
    s.range.elapsed+=dt;
    for(const target of s.range.targets)
      target.x=target.origin+target.travel*Math.sin(s.range.elapsed*target.speed+target.phase);
  }else s.timeLeft=down(s.timeLeft,dt);
  for (const e of s.effects) e.ttl = down(e.ttl, dt);
  s.effects = s.effects.filter(e => e.ttl > 0);
  if (s.phase === 'roundEnd') {
    if(s.outbreak){
      if(!s.timeLeft||(s.detonation&&s.timeLeft<=CORE_BLAST.aftermath-3.4))s.phase='finished';
      return;
    }
    if (s.detonation) advanceBlast(s, dt);
    if (!s.timeLeft) nextRound(s);
    return;
  }
  if (s.phase === 'prep') {
    if (!s.timeLeft) {
      s.phase = 'live';
      s.timeLeft = s.mode==='ruptura'?105:DEATHMATCH.duration;
      s.message = s.mode === 'ruptura' ? 'Rodada em andamento' : 'Partida em andamento';
    }
    return;
  }
  if (!active(s)) return;
  const commands = new Map();
  // Object insertion order supplies host arrival order when multiple actors begin an interaction together.
  const rank = new Map(Object.keys(inputs).map((k, i) => [k,i]));
  const order = [...s.players].sort((a,b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity) ||
    String(a.id).localeCompare(String(b.id)));
  for(const p of order){
    for(const [id,help] of p.support){
      help.left=down(help.left,dt);
      if(!help.left)p.support.delete(id);
    }
  }
  for (const p of order) {
    if (!p.alive && p.connected && p.respawnLeft > 0) {
      if(p.bot&&s.mode!=='ruptura')botPurchase(s,p);
      p.respawnLeft = down(p.respawnLeft, dt);
      if (!p.respawnLeft) spawn(s, p);
    }
    if (!p.alive || !p.connected) continue;
    let i = p.bot && s.training ? botInput(s,p) : (Object.hasOwn(inputs,p.id) && inputs[p.id]) || {};
    if (finite(i.seq)) {
      if (i.seq < p.lastSeq) i = {};
      else p.lastSeq = i.seq;
    }
    if(s.range)i={...i,skill1:false,skill2:false,ultimate:false,interact:false};
    if(i.slot===1||i.slot===2)switchSlot(s,p,i.slot);
    if(!p.bot&&i.pickup===true&&!p.pressed.pickup&&!i.interact)pickupWeapon(s,p);
    commands.set(p,i);
    if(i.fire||i.skill1||i.skill2||i.ultimate)p.protectedUntil=0;
    p.cd1 = down(p.cd1,dt); p.cd2 = down(p.cd2,dt);
    p.fireLeft = down(p.fireLeft,dt); p.pingLeft = down(p.pingLeft,dt);
    if (p.reloadLeft > 0) {
      p.reloadLeft = down(p.reloadLeft,dt);
      if (!p.reloadLeft) p.ammo = weaponOf(p).ammo;
    }
    const oldX=p.x,oldZ=p.z,oldY=p.y;
    move(s,p,i,dt);
    const stair=(!isAirborne(p)&&p.moveMode!=='vault'&&p.landTick!==s.tick&&Math.abs(p.y-oldY)>.10)
      ?Math.sign(p.y-oldY):0;
    p.stair=stair||p.stair*Math.max(0,1-dt*8);
    if(p.moveMode==='vault'){i={...i,fire:false,aim:false,interact:false,skill1:false,skill2:false,ultimate:false,reload:false,ping:false};commands.set(p,i);}
    recordFootstep(s,p,oldX,oldZ);
    if (i.skill1 && !p.pressed.skill1) ability(s,p,1,i);
    if (i.skill2 && !p.pressed.skill2) ability(s,p,2,i);
    if(i.ultimate&&!p.pressed.ultimate){
      const charge=p.charge;
      ultimate(s,p);
      if(s.training&&p.charge<charge)squadPlan(s).teams[p.team].lastUltimate=s.tick;
    }
    if (i.reload && !p.slideLeft && !p.reloadLeft && !p.burst && p.ammo < weaponOf(p).ammo)
      p.reloadLeft = weaponOf(p).reload;
    p.aim=!p.reloadLeft && !p.slideLeft && p.sprintBlend<=.25 && i.aim===true;
    // Include dashes and landings. Braking affects accuracy only, never movement or prediction.
    const speed=clamp(Math.hypot(p.x-oldX,p.z-oldZ)/Math.max(.001,MOVEMENT.walk*dt),0,1);
    const stable=!isAirborne(p)&&!p.landingLeft;
    const brace=stable&&p.crouchAmount>.9;
    const recovery=brace?12:p.aim&&stable?10:7;
    p.combatMove=Math.max(speed,down(p.combatMove,recovery*dt),p.landingLeft>0?.45:0);
    const settle=combatOf(p).settle*(brace?1.25:1);
    p.recoilPitch=down(p.recoilPitch,settle*dt);
    const canInspect=p.moveMode==='normal'&&!isAirborne(p)&&!p.fireLeft&&!p.burst&&!p.aim&&!p.reloadLeft&&
      !i.fire&&!i.interact&&!i.skill1&&!i.skill2&&!i.ultimate;
    if(!canInspect)p.inspectTick=-1000;
    else if(i.inspect===true&&!p.pressed.inspect)p.inspectTick=s.tick;
    if (i.ping && !p.pressed.ping && !p.pingLeft) {
      const dir = direction(p.yaw,p.pitch), eye = { ...p, y: p.y + eyeHeight(p) };
      const floor = dir.y < -EPS ? -eye.y / dir.y : 22;
      const hit = coverRay(eye,dir,Math.min(floor,22),obstacles(s));
      effect(s,'ping',p,4,{ x:clamp(p.x+dir.x*hit.range,-BOUNDS.x,BOUNDS.x),
        y:Math.max(.1,eye.y+dir.y*hit.range), z:clamp(p.z+dir.z*hit.range,-BOUNDS.z,BOUNDS.z) });
      p.pingLeft = 1;
    }
    p.pressed = { inspect:i.inspect===true,crouch:i.crouch===true,pickup:i.pickup===true, ultimate:!!i.ultimate, jump:!!i.jump, skill1:!!i.skill1, skill2:!!i.skill2, ping:!!i.ping };
  }
  const damages = [];
  for (const [p,i] of commands) {
    if (p.reloadLeft || p.fireLeft || p.sprintBlend>.25 || p.slideLeft>0 || p.moveMode==='slide' || p.moveMode==='vault' || !p.ammo || !(i.fire || p.burst)) continue;
    if (weaponOf(p).burst>1 && !p.burst) p.burst = Math.min(weaponOf(p).burst,p.ammo);
    fire(s,p,damages); p.burst = Math.max(0,p.burst-1);
    p.fireLeft = p.burst ? .08 : weaponOf(p).cadence;
  }
  echo(s,damages,dt);
  applyDamage(s,damages);
  const mend = (p, a, amount) => {
    const healed = Math.min(HEROES[a.hero].hp - a.hp, amount);
    if (healed <= 0) return;
    recordSupport(a,p.id,'heal',3);
    a.hp += healed; p.healed += healed; gainCharge(p, healed);
  };
  for (const e of s.effects.filter(e => e.kind === 'heal')) {
    const p = s.players.find(a => a.id === e.owner), a = s.players.find(a => a.id === e.target);
    if (p?.alive && a?.alive && distance(p,a) <= 13 && visible(p,a,obstacles(s))) {
      mend(p, a, 22*dt);
      e.x = p.x; e.y = p.y; e.z = p.z;
    }
  }
  for (const e of s.effects.filter(e => e.kind === 'surge')) {
    const p = s.players.find(a => a.id === e.owner);
    if (!p?.alive) { e.ttl = 0; continue; }
    e.x = p.x; e.y = p.y; e.z = p.z;
    e.next = down(e.next, dt);
    if (e.next || !e.pulses) continue;
    for (const a of s.players) if (a.alive && a.team === p.team && distance(a, p) <= e.radius) mend(p, a, 70);
    e.pulses--; e.next = 1.33; e.pulse = s.tick;
  }
  s.effects = s.effects.filter(e => e.ttl > 0);
  if(s.range)return;
  if(s.outbreak)return updateOutbreak(s,commands.get(s.players[0])||{},dt,obstacles(s),visible);
  if (s.mode === 'ruptura') {
    advanceGate(s,order,commands,dt);
    resolveObjective(s,order,commands,objectiveDt);
  }
  else {
    if (s.mode === 'controle') resolveControl(s,dt);
    else if(s.mode==='extracao')resolveExtraction(s,order,commands,dt);
    continuousResult(s);
  }
}

export function publicState(s,team) {
  const hidden = s.mode === 'ruptura' && team !== s.attackTeam && s.core?.site === null;
  const { effectSeq, feedSeq, control, capsule, detonation, ...view } = s;
  const result = { ...view, score: [...s.score], lossStreak:[...s.lossStreak], objective: null,
    ...(s.range&&{range:{...s.range,byWeapon:Object.fromEntries(Object.entries(s.range.byWeapon).map(([id,stats])=>[id,{...stats}])),
      targets:s.range.targets.map(target=>({...target}))}}),
    detonation: detonation ? { ...detonation, impacts: detonation.impacts.map(({id,strength}) => ({id,strength})) } : null,
    feed: s.feed.filter(e => s.tick - e.tick < 420).map(e => ({ ...e })),
    core: hidden ? { x:null, z:null, carrier:null, site:null } : s.core && { ...s.core },
    interact: s.interact && !(hidden && s.interact.kind === 'plant') ? { ...s.interact } : null,
    effects:s.effects.filter(e => e.kind !== 'ping' || e.team === team).map(e => ({ ...e })),
    players:s.players.map(({ route, pressed, support, contributors, burst, fireLeft, pingLeft, vy, slideX,slideZ,slideCooldown,footDistance,sprintLock,vault, damageDirection, ...p }) => ({...p,...(p.team===team&&{damageDirection})})) };
  if (control) {
    const zone = CONTROL_ZONES[control.index];
    const owner = control.occupancy;
    result.objective = { ...zone, progress: typeof owner === 'number' ? control.fractions[owner] : 0 };
    const next = s.timeLeft > control.rotationLeft + EPS || s.phase === 'prep'
      ? CONTROL_ZONES[(control.index + 1) % CONTROL_ZONES.length].label : null;
    result.control = { zone: zone.label, next, rotationLeft: control.rotationLeft, occupancy: owner };
  } else if (capsule) {
    const { changedTick, ...item } = capsule;
    const carrier = s.players.find(p => p.id === item.carrier);
    if (carrier && carrier.team !== team) Object.assign(item, { x: null, z: null, carrier: null });
    result.capsule = item;
    result.base = { ...DELIVERY_BASES[team] };
    if (item.carrier) result.objective = { ...result.base };
    else if (item.status === 'free' || item.status === 'dropped') {
      result.objective = { x: item.x, z: item.z, radius: 2, label: 'Cápsula' };
    }
  } else if (!hidden && s.core && !detonation) {
    result.objective = { x: s.core.x, z: s.core.z, radius: 2, label: s.core.site ? 'Núcleo ativo' : 'Núcleo' };
  }
  if(s.outbreak){
    result.objective=active(s)?{...outbreakGoal(s)}:null;
    const {enemies,supplies,pickup,impact,pulse}=s.outbreak;
    const route=s.phase==='armed'?escapeRoute(s,result.objective):null;
    result.outbreak={...s.outbreak,route,pulse:pulse&&{...pulse},supplies:supplies.map(item=>({...item})),
      pickup:pickup&&{...pickup},impact:impact&&{...impact},
      enemies:enemies.map(z=>({...z,...(z.shock&&{shock:{...z.shock}})}))};
  }
  return result;
}
