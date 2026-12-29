// Solo mission. World coordinates are shared by rendering, bullets, navigation and radar.
import { CORE_BLAST, HEROES, WEAPONS } from './world.js?v=cp09';
export const PLANT={x:0,z:-39,radius:2.5,label:'INSTALAR',color:'coral'};
export const EXIT={x:12,z:8,radius:3,label:'EXTRAÇÃO',color:'lime'};
export const outbreakGoal=s=>s.phase==='armed'?EXIT:PLANT;
export const WARDEN_SCALE=1.32;
export const IMPACT_RADIUS=2.7;
export const PULSE_RADIUS=7;
export const SUPPLY_INK={med:'#69ffb3',ammo:'#ffd05e'};
function supplies(){
  return [
    {x:-5,z:-5,kind:'med'},{x:4.6,z:-14,kind:'ammo'},
    {x:-3,z:-23,kind:'ammo'},{x:6,z:-25,kind:'med'},
    {x:-5,z:-36,kind:'med'},{x:4,z:-35,kind:'ammo'}
  ];
}
const block=(kind,x,z,w,d,h)=>({kind,x,z,w,d,h});
export const MILL=[
  ...[-1,1].map(i=>block('wall',18.5*i,-16,1,60,5)),
  ...[-45.5,13.5].map(z=>block('wall',0,z,36,1,5)),
  block('furnace',0,-43,8,3,10),
  block('shed',-11,4,8,7,5),block('shed',10,-5,8,6,6),
  block('shed',-10,-18,9,6,6),block('shed',11,-28,8,8,5),
  block('machine',0,-10,6,4,2.6),block('machine',1,-27,6,4,2.6),
  block('machine',-11,-34,5,4,3),block('machine',12,-16,4,4,3),
  block('crate',-3,2,3,3,2),block('crate',3,-18,3,3,2),
  block('crate',-6,-26,3,3,2),block('crate',7,-37,3,3,2),
  block('crate',-13,-8,3,3,2),block('crate',5,5,3,3,2)
];
const gates=[[-16,-39],[16,-37],[-16,-11],[16,-10],[-5,11],[16,2],[0,-22],[0,-4],[-12,-28],[6,-15]];
const levels={
  easy:{limit:10,fuse:34,interval:3.2,damage:13,speed:.85},
  normal:{limit:15,fuse:26,interval:2.35,damage:18,speed:1},
  hard:{limit:19,fuse:22,interval:1.85,damage:24,speed:1.12},
  expert:{limit:23,fuse:18,interval:1.5,damage:29,speed:1.22}
};
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const inside=(x,z,b,r)=>Math.abs(x-b.x)<b.w/2+r&&Math.abs(z-b.z)<b.d/2+r;
const clear=(x,z,walls,r=.34)=>!walls.some(b=>inside(x,z,b,r));
function spawn(m,x,z,type){
  const runner=type==='runner',brute=type==='brute';
  const hp=type==='warden'?m.wardenHP:brute?195:runner?58:86;
  m.enemies.push({id:'z'+(++m.serial),zombie:true,type,x,z,y:0,team:1,alive:true,hp,maxHp:hp,
    ...(type==='warden'&&{shockLeft:0,scale:WARDEN_SCALE}),
    speed:type==='warden'?1.95:runner?4.65:brute?1.78:2.75,yaw:0,stride:0,delay:.45,wind:0,stun:0,damageTick:-100});
}
export function initOutbreak(s){
  const cfg=levels[s.botDifficulty],p=s.players[0];
  s.mode='contagio';s.phase='live';s.timeLeft=120;s.core=null;s.gate.open=true;
  Object.assign(p,{x:0,z:9,yaw:0,weaponId:'assault',ammo:WEAPONS.assault.ammo,credits:0});
  const m=s.outbreak={serial:0,enemies:[],supplies:supplies(),wardenHP:{easy:290,normal:390,hard:470,expert:550}[s.botDifficulty],plant:0,fuse:cfg.fuse,next:3,elapsed:0};
  for(const [x,z,type] of [[0,-1],[-6,-6],[5,-12],[0,-20,'runner'],[-4,-31],[4,-34],[-2,-40,'warden']])
    spawn(m,x,z,type||'walker');
}

// One shared reverse breadth-first search. Keep navigation buffers out of the match snapshots.
const fields=new WeakMap(),width=35,height=57;
const cell=(x,z)=>(Math.round(z)+44)*width+Math.round(x)+17;
const X=i=>i%width-17,Z=i=>Math.floor(i/width)-44;
function field(m,p,walls){
  let f=fields.get(m);
  if(!f){
    const n=width*height;
    f={cost:new Int16Array(n),queue:new Int16Array(n),until:-1};
    fields.set(m,f);
  }
  if(f.until>m.elapsed&&f.count===walls.length)return f.cost;
  f.until=m.elapsed+.18;f.count=walls.length;
  const {cost,queue}=f;
  let best=Infinity,start=0;
  for(let i=0;i<cost.length;i++){
    const x=X(i),z=Z(i);
    cost[i]=clear(x,z,walls)?-1:-2;
    const d=(p.x-x)**2+(p.z-z)**2;
    if(cost[i]===-1&&d<best){best=d;start=i;}
  }
  cost[start]=0;queue[0]=start;
  let tail=1;
  for(let j=0;j<tail;j++){
    const i=queue[j];
    for(const k of [i-1,i+1,i-width,i+width]){
      if(cost[k]!==-1||Math.abs(X(k)-X(i))>1)continue;
      cost[k]=cost[i]+1;queue[tail++]=k;
    }
  }
  return cost;
}
function steer(z,p,cost){
  const i=cell(Math.max(-17,Math.min(17,z.x)),Math.max(-44,Math.min(12,z.z)));
  let score=Infinity,target=p;
  for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
    const k=i+dx+dz*width;
    if(!(cost[k]>=0)||Math.abs(X(k)-X(i))>1)continue;
    if(dx&&dz&&(cost[i+dx]<0||cost[i+dz*width]<0))continue;
    const n=cost[k]+.45*Math.hypot(z.x-X(k),z.z-Z(k));
    if(n<score){score=n;target={x:X(k),z:Z(k)};}
  }
  return target;
}
export function wound(s,attacker,z,amount,critical){
  const dealt=Math.min(z.hp,amount);
  z.hp-=dealt;z.damageTick=s.tick;
  if(critical)z.wind=0;
  if(z.type==='warden'){
    // Heavy armour resists repeated body-shot stun. Two critical hits break the charge.
    if(critical&&z.shock&&++z.shock.crits>=2){
      z.shock=null;z.shockLeft=4.5;z.stun=1.15;
      s.outbreak.interruptTick=s.tick;
    }
  }else z.stun=Math.max(z.stun,critical?.19:.075);
  attacker.dealt+=dealt;
  attacker.charge=Math.min(100,attacker.charge+dealt/HEROES[attacker.hero].ultRate);
  if(z.hp>0)return;
  z.alive=false;attacker.kills++;
  if(z.type==='warden'){
    s.outbreak.wardenDown=true;
    s.outbreak.supplies.push({x:z.x,z:z.z,kind:'med'});
  }
  s.feed=[...s.feed.slice(-4),{id:++s.feedSeq,tick:s.tick,killer:attacker.id,victim:z.id,crit:critical,weaponId:attacker.weaponId,
    infected:z.type==='warden'?'Vigia':z.type==='runner'?'Corredor':z.type==='brute'?'Colosso':'Zumbi'}];
}
function finish(s,win,reason,blast=false){
  const p=s.players[0];
  s.reason=s.message=reason;s.winner=s.lastWinner=win?0:1;s.score[s.winner]=1;
  s.phase='roundEnd';s.timeLeft=blast?CORE_BLAST.aftermath:1.6;
  if(!win&&p.hp<=0){p.alive=false;p.deaths++;}
  if(!blast)return;
  s.detonation={round:1,tick:s.tick,site:'USINA',x:PLANT.x,z:PLANT.z,impacts:[{id:p.id,strength:win?.3:1}]};
  s.outbreak.enemies.length=0;s.effects.length=0;
}
function collect(s,p,walls,visible){
  const m=s.outbreak;
  for(let i=m.supplies.length-1;i>=0;i--){
    const item=m.supplies[i];
    if(dist(p,item)>1.35||!visible(p,item,walls))continue;
    let amount;
    if(item.kind==='med'){
      amount=Math.min(60,HEROES[p.hero].hp-p.hp);
      if(amount<=0)continue;
      p.hp+=amount;
    }else{
      const slot=p.slot===2?'holsteredAmmo':'ammo';
      amount=WEAPONS.assault.ammo-p[slot];
      if(amount<WEAPONS.assault.ammo/2)continue;
      p[slot]+=amount;
      if(p.slot===1)p.reloadLeft=0;
    }
    m.supplies.splice(i,1);
    m.pickup={tick:s.tick,kind:item.kind,amount:Math.ceil(amount)};
  }
}

// The impact point is fixed when the warning starts. Cover is checked again on impact.
function warden(s,z,p,target,cfg,walls,visible,dt){
  const m=s.outbreak;
  z.shockLeft=Math.max(0,z.shockLeft-dt);
  if(z.shock){
    const area=z.shock;
    area.left-=dt;
    if(area.left<=1e-7){
      z.shock=null;z.shockLeft=4.5;z.delay=.75;
      m.impact={x:area.x,z:area.z,tick:s.tick};
      if(dist(p,area)<=IMPACT_RADIUS&&visible(z,p,walls)){
        p.hp=Math.max(0,p.hp-Math.round(cfg.damage*2.5));
        p.damageTick=s.tick;
        p.damageDirection=Math.round(Math.atan2(p.x-z.x,p.z-z.z)*4/Math.PI);
      }
    }
    return true;
  }
  if(!z.wind&&!z.shockLeft&&!z.stun&&dist(z,target)<=12&&visible(z,target,walls)){
    z.yaw=Math.atan2(target.x-z.x,target.z-z.z);
    const duration=1.65/cfg.speed;
    z.shock={x:target.x,z:target.z,tick:s.tick,crits:0,left:duration,duration};
    return true;
  }
  return false;
}

// Releasing the plant key is mandatory. An empty pulse never spends the charge.
function rescuePulse(s,p,walls,visible){
  const m=s.outbreak;
  let count=0;
  for(const z of m.enemies){
    if(dist(p,z)>PULSE_RADIUS||!visible(p,z,walls))continue;
    count++;
    z.wind=0;
    z.stun=2.5;
    z.pulseUntil=s.tick+150;
    if(z.type==='warden'){
      z.shock=null;
      z.shockLeft=4.5;
    }
  }
  if(count)m.pulse={x:p.x,z:p.z,tick:s.tick,count};
  else m.emptyTick=s.tick;
}

export function updateOutbreak(s,input,dt,walls,visible){
  const m=s.outbreak,p=s.players[0],cfg=levels[s.botDifficulty],armed=s.phase==='armed';
  m.elapsed+=dt;
  m.enemies=m.enemies.filter(z=>z.alive);
  if(!s.timeLeft){
    if(armed)p.hp=0;
    return finish(s,false,armed?'A explosão alcançou você antes da extração.':'O prazo para instalar a bomba acabou.',armed);
  }
  if(armed&&dist(p,EXIT)<=EXIT.radius)
    return finish(s,true,'Extração concluída. A usina foi destruída.',true);
  if(armed&&!m.pulse&&input.interact&&!m.useHeld)rescuePulse(s,p,walls,visible);
  m.useHeld=!!input.interact;
  collect(s,p,walls,visible);
  if(!armed){
    const planting=dist(p,PLANT)<=PLANT.radius&&p.y===0&&input.interact&&!input.fire&&!input.skill1&&!input.skill2&&!input.ultimate&&!p.reloadLeft&&!p.slideLeft;
    m.plant=planting?Math.min(3,m.plant+dt):0;
    if(m.plant>=3-1e-7){
      m.plant=3;p.plants++;s.phase='armed';s.timeLeft=m.fuse;m.next=0;
      s.core={x:PLANT.x,z:PLANT.z,y:0,site:'USINA',carrier:null};
    }
  }
  m.next-=dt;
  if(m.next<=0&&m.enemies.length<cfg.limit){
    const count=s.phase==='armed'?2:1;
    for(let j=0;j<count&&m.enemies.length<cfg.limit;j++){
      for(let k=0;k<gates.length;k++){
        const [x,z]=gates[(m.serial*7+k)%gates.length];
        if(Math.hypot(p.x-x,p.z-z)<9||!clear(x,z,walls)||m.enemies.some(a=>Math.hypot(a.x-x,a.z-z)<1))continue;
        spawn(m,x,z,m.serial%7===6?'brute':m.serial%(armed?2:4)===0?'runner':'walker');break;
      }
    }
    m.next=cfg.interval*(armed?.68:1);
  }
  const cost=field(m,p,walls),decoy=s.effects.find(e=>e.kind==='hologram'&&e.hp>0);
  for(const z of m.enemies){
    z.delay=Math.max(0,z.delay-dt);
    z.stun=Math.max(0,z.stun-dt);
    if(z.stun||(!z.shock&&!armed&&dist(z,p)>19&&z.hp===z.maxHp))continue;
    const target=decoy&&decoy.hp>0&&dist(z,decoy)<10&&visible(z,decoy,walls)?decoy:p;
    if(z.type==='warden'&&warden(s,z,p,target,cfg,walls,visible,dt)){
      if(!p.hp)return finish(s,false,'O impacto do Vigia alcançou você.');
      continue;
    }
    const d=dist(z,target),sight=visible(z,target,walls);
    const shield=walls.find(b=>b.kind==='shield'&&inside(z.x,z.z,b,.85));
    if(z.wind>0){
      z.wind=Math.max(0,z.wind-dt);
      if(!z.wind){
        z.delay=z.type==='brute'?1.25:.82;
        if(shield&&!sight)shield.hp=Math.max(0,shield.hp-38);
        else if(sight&&d<1.65){
          target.hp=Math.max(0,target.hp-cfg.damage*(z.type==='brute'||z.type==='warden'?2:1));
          target.damageTick=s.tick;
          target.damageDirection=Math.round(Math.atan2(target.x-z.x,target.z-z.z)*4/Math.PI);
          if(!p.hp)return finish(s,false,'A horda alcançou você.');
        }
      }
      continue;
    }
    const goal=sight?target:steer(z,p,cost);
    let dx=goal.x-z.x,dz=goal.z-z.z;
    z.yaw=Math.atan2(dx,dz);
    if((sight&&d<1.29)||(shield&&!sight)){
      if(!z.delay)z.wind=z.type==='brute'||z.type==='warden'?.58:.32;
      continue;
    }
    const len=Math.hypot(dx,dz)||1;dx/=len;dz/=len;
    for(const other of m.enemies){
      if(z===other)continue;
      const gap=dist(z,other);
      if(gap<.85&&gap>0){
        dx+=(z.x-other.x)*(.85-gap)*1.6/gap;dz+=(z.z-other.z)*(.85-gap)*1.6/gap;
      }
    }
    const speed=z.speed*cfg.speed*dt/Math.max(1,Math.hypot(dx,dz));
    const x=z.x+dx*speed,y=z.z+dz*speed;
    if(clear(x,z.z,walls)&&Math.hypot(x-p.x,z.z-p.z)>.72)z.x=x;
    if(clear(z.x,y,walls)&&Math.hypot(z.x-p.x,y-p.z)>.72)z.z=y;
    z.stride+=speed*4;
  }
  s.effects=s.effects.filter(e=>e.hp!==0);
}
