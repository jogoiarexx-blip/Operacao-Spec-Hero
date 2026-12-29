import test from 'node:test';
import assert from 'node:assert/strict';
import {createOutbreak,step,publicState} from '../dist/client/sim.js';
import {EXIT,PLANT,MILL} from '../dist/client/outbreak.js';
import {HEROES} from '../dist/client/world.js';
const start=(hero='risco',level='normal')=>createOutbreak({id:'me',hero},level);
function ticks(s,n,input={}){for(let i=0;i<n;i++)step(s,{me:input});}
function quiet(){
  const s=start();
  s.outbreak.enemies=[];s.outbreak.next=Infinity;
  return s;
}
function arm(s){
  Object.assign(s.players[0],{x:PLANT.x,z:PLANT.z});
  ticks(s,180,{interact:true});
  assert.equal(s.phase,'armed');
}
test('Contágio solo usa apenas a usina, sem compra ou operadores adversários',()=>{
  const s=start();
  assert.equal(s.players.length,1);assert.equal(s.players[0].weaponId,'assault');
  assert.equal(publicState(s,0).objective.x,PLANT.x);
  const v=publicState(s,0);v.outbreak.enemies[0].hp=0;
  assert.ok(s.outbreak.enemies[0].hp>0);
  for(const z of s.outbreak.enemies)assert.ok(!MILL.some(b=>Math.abs(z.x-b.x)<b.w/2+.34&&Math.abs(z.z-b.z)<b.d/2+.34));
  ticks(s,90,{moveZ:-1});assert.ok(s.players[0].z<13);
});
test('instalação exige 3 segundos contínuos no forno e troca objetivo para o abrigo',()=>{
  const s=quiet(),p=s.players[0];
  ticks(s,190,{interact:true});assert.equal(s.outbreak.plant,0);
  p.z=PLANT.z;ticks(s,150,{interact:true});ticks(s,1,{fire:true,interact:true});
  assert.equal(s.outbreak.plant,0);
  ticks(s,179,{interact:true});assert.equal(s.phase,'live');
  ticks(s,1,{interact:true});assert.equal(s.phase,'armed');assert.equal(p.plants,1);
  assert.equal(s.timeLeft,26);assert.equal(publicState(s,0).objective.x,EXIT.x);
  Object.assign(p,{x:EXIT.x,z:EXIT.z});ticks(s,1);
  assert.equal(s.winner,0);assert.ok(s.detonation);assert.ok(p.alive);
  ticks(s,215);assert.equal(s.phase,'finished');
});
test('fora do abrigo a explosão é fatal, inclusive distante do forno',()=>{
  const s=quiet();arm(s);s.outbreak.enemies=[];s.outbreak.next=Infinity;
  Object.assign(s.players[0],{x:-4,z:10});ticks(s,26*60);
  assert.ok(s.detonation);assert.equal(s.winner,1);assert.equal(s.players[0].hp,0);
});
test('não instalar no prazo encerra sem disparar uma explosão',()=>{
  const s=quiet();s.timeLeft=.01;ticks(s,1);
  assert.equal(s.winner,1);assert.ok(!s.detonation);
});
test('os zumbis atacam, perseguem ao redor de máquinas e respeitam obstáculos',()=>{
  const s=start(),m=s.outbreak,p=s.players[0];
  m.enemies.length=1;m.next=Infinity;
  const z=m.enemies[0];z.x=0;z.z=-15;p.z=-5;
  for(let n=0;n<1200&&p.alive;n++){
    step(s);
    assert.ok(!MILL.some(b=>Math.abs(z.x-b.x)<b.w/2+.33&&Math.abs(z.z-b.z)<b.d/2+.33));
  }
  assert.ok(!p.alive);assert.equal(s.winner,1);
});
test('tiros críticos, carga e eliminação contam sem inflar o placar',()=>{
  const s=start(),p=s.players[0];
  ticks(s,12,{fire:true,aim:true});
  assert.equal(p.kills,1);assert.ok(p.crits&&p.charge>40);assert.deepEqual(s.score,[0,0]);
});
test('habilidades de suporte solo e distração dos zumbis',()=>{
  const iris=start('iris'),p=iris.players[0];p.hp-=70;
  ticks(iris,60,{skill1:true});assert.ok(p.hp>HEROES.iris.hp-70);
  const nexo=start('nexo');ticks(nexo,1,{skill1:true});assert.ok(nexo.effects.some(e=>e.kind==='ping'));
  const risco=start();ticks(risco,1,{skill2:true});
  const decoy=risco.effects.find(e=>e.kind==='hologram');
  risco.outbreak.enemies[0].z=decoy.z-1;
  ticks(risco,60);assert.ok(decoy.hp<55);assert.equal(risco.players[0].hp,HEROES.risco.hp);
});
test('os quatro níveis limitam a horda e reduzem o tempo de fuga',()=>{
  for(const [difficulty,cap,seconds] of [['easy',10,34],['normal',15,26],['hard',19,22],['expert',23,18]]){
    const s=start('duna',difficulty);s.players[0].hp=10000;arm(s);
    assert.equal(s.timeLeft,seconds);ticks(s,950);assert.ok(s.outbreak.enemies.length<=cap);
  }
});

test('rota completa no Normal sem teleporte ou alterações de vida, munição e tempo',()=>{
  const s=start(),p=s.players[0];
  // Move through the gaps in the production map and cover the closest threat.
  const path=[[0,1],[4.4,-6],[4.4,-13],[0,-15],[-1,-23],[-2.94,-30],
    [0,-39],[5.5,-32],[5.5,-15],[4.5,-10],[4.5,-2],[8,0],[12,8]];
  let waypoint=0;
  for(let i=0;i<3000&&s.phase!=='roundEnd';i++){
    const [x,z]=path[waypoint],dx=x-p.x,dz=z-p.z,d=Math.hypot(dx,dz);
    const planting=waypoint===6&&s.phase==='live'&&d<.3;
    if(d<.28&&!planting){waypoint++;continue;}
    const range=a=>Math.hypot(a.x-p.x,a.z-p.z);
    const target=[...s.outbreak.enemies].sort((a,b)=>range(a)-range(b))[0];
    const fire=!!target&&range(target)<9&&!planting&&p.ammo>0;
    const yaw=fire?Math.atan2(p.x-target.x,p.z-target.z):Math.atan2(-dx,-dz);
    const moveX=planting?0:(dx*Math.cos(yaw)-dz*Math.sin(yaw))/d;
    const moveZ=planting?0:(-dx*Math.sin(yaw)-dz*Math.cos(yaw))/d;
    step(s,{me:{yaw,moveX,moveZ,aim:fire,fire,reload:!p.ammo&&!planting,sprint:!fire,interact:planting}});
  }
  assert.ok(p.kills>0);assert.equal(p.plants,1);assert.equal(s.winner,0);
});

test('kits só são consumidos com dano e restauram até 60 PV uma vez',()=>{
  const s=quiet(),p=s.players[0],m=s.outbreak;
  const kit=m.supplies.find(a=>a.kind==='med');
  Object.assign(p,{x:kit.x,z:kit.z});ticks(s,1);
  assert.ok(m.supplies.includes(kit));
  p.hp-=80;ticks(s,2);
  assert.equal(p.hp,HEROES.risco.hp-20);assert.equal(m.pickup.amount,60);
  assert.ok(!m.supplies.includes(kit));
  const other=m.supplies.find(a=>a.kind==='med');
  Object.assign(p,{x:other.x,z:other.z});ticks(s,1);
  assert.equal(p.hp,HEROES.risco.hp);assert.equal(m.pickup.amount,20);
  const view=publicState(s,0).outbreak;
  view.supplies[0].x=200;view.pickup.amount=0;
  assert.notEqual(m.supplies[0].x,200);assert.equal(m.pickup.amount,20);
});

test('caixa só completa o fuzil com meio carregador ou menos, inclusive com a pistola na mão',()=>{
  for(const slot of [1,2]){
    const s=quiet(),p=s.players[0],m=s.outbreak;
    const ammo=m.supplies.find(a=>a.kind==='ammo');
    Object.assign(p,{x:ammo.x,z:ammo.z,ammo:16});ticks(s,1);
    assert.ok(m.supplies.includes(ammo));
    p.ammo=15;p.sidearmAmmo=4;ticks(s,1,{slot,reload:slot===1});
    assert.ok(!m.supplies.includes(ammo));assert.equal(m.pickup.amount,15);
    assert.equal(p.slot,slot);assert.equal(p.reloadLeft,0);
    if(slot===2){assert.equal(p.ammo,4);ticks(s,1,{slot:1});}
    assert.equal(p.ammo,30);
  }
});

function challenge(){
  const s=start('duna'),p=s.players[0],m=s.outbreak;
  const boss=m.enemies.find(a=>a.type==='warden');
  m.enemies=[boss];m.next=Infinity;
  Object.assign(p,{x:-2,z:-31});ticks(s,1);
  assert.ok(boss.shock);
  return {s,p,m,boss};
}
test('Vigia fixa o impacto, deixa tempo para esquiva e respeita o escudo da Duna',()=>{
  for(const action of ['stay','dodge','shield']){
    const {s,p,m,boss}=challenge();
    const view=publicState(s,0).outbreak;
    view.enemies[0].shock.left=0;
    assert.ok(boss.shock.left>1.6);
    ticks(s,44,{moveX:action==='dodge'?1:0,skill1:action==='shield'});
    assert.equal(p.hp,HEROES.duna.hp);
    ticks(s,57);
    assert.equal(m.impact.x,-2);assert.equal(m.impact.z,-31);
    assert.equal(p.hp,HEROES.duna.hp-(action==='stay'?45:0));
  }
});

test('dois críticos cancelam o impacto e a eliminação do Vigia deixa um kit',()=>{
  const {s,p,m,boss}=challenge(),shoot={fire:true,aim:true,pitch:.068,yaw:0};
  ticks(s,1,shoot);assert.equal(boss.shock.crits,1);
  ticks(s,11,shoot);assert.equal(boss.shock,null);assert.ok(boss.stun>0);
  const hp=boss.hp;
  ticks(s,10,shoot);assert.ok(boss.hp<hp);assert.ok(boss.stun>0);
  const count=m.supplies.length;
  ticks(s,100,shoot);
  assert.ok(!m.impact);assert.ok(m.wardenDown);assert.equal(p.kills,1);
  assert.equal(m.supplies.length,count+1);assert.equal(m.supplies.at(-1).kind,'med');
  assert.equal(s.phase,'live');
});

test('setas da fuga guiam o operador até o abrigo mesmo com desvio e escudo',()=>{
  for(const shield of [false,true]){
    const s=quiet(),p=s.players[0],m=s.outbreak;
    assert.equal(publicState(s,0).outbreak.route,null);
    arm(s);m.enemies=[];m.next=Infinity;
    const base=publicState(s,0).outbreak.route;
    assert.ok(base.points.length>2);
    base.points[1].x=99;
    if(shield)s.effects.push({kind:'shield',x:4.5,z:-10,w:2.9,d:.35,h:2,y:0,hp:200,ttl:20});
    const first=publicState(s,0).outbreak.route;
    assert.ok(first.points[1].x<18);
    if(shield)assert.ok(first.length>base.length);
    for(let i=0;i<1000&&s.phase==='armed';i++){
      const {points}=publicState(s,0).outbreak.route;
      const next=points[1];
      const yaw=Math.atan2(p.x-next.x,p.z-next.z);
      step(s,{me:{yaw,moveZ:1,sprint:true}});
    }
    assert.equal(s.winner,0);
    assert.equal(publicState(s,0).outbreak.route,null);
  }
});

test('rota é recalculada ao sair do caminho, remover ou reposicionar uma barreira',()=>{
  const s=quiet();arm(s);
  const pathOf=()=>publicState(s,0).outbreak.route;
  const direct=pathOf();
  const shield={kind:'shield',x:4.5,z:-10,w:2.9,d:.35,h:2,y:0,hp:200,ttl:5};
  s.effects.push(shield);assert.ok(pathOf().length>direct.length);
  s.effects[0]={...shield,x:-16};assert.deepEqual(pathOf(),direct);
  s.effects[0]=shield;shield.hp=0;assert.deepEqual(pathOf(),direct);
  for(const [x,z] of [[-16,-41],[16,-34],[-11,-12],[0,-14],[4,9]]){
    Object.assign(s.players[0],{x,z});
    const {points}=pathOf();
    assert.deepEqual(points[0],{x,z});
    const last=points.at(-1);
    assert.ok(Math.hypot(last.x-EXIT.x,last.z-EXIT.z)<EXIT.radius);
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      for(let k=0;k<=100;k++){
        const x=a.x+(b.x-a.x)*k/100,z=a.z+(b.z-a.z)*k/100;
        assert.ok(!MILL.some(o=>Math.abs(x-o.x)<o.w/2+.36&&Math.abs(z-o.z)<o.d/2+.36));
      }
    }
  }
});

test('pulso não dispara ao segurar a instalação, preserva carga sem alvo e só funciona uma vez',()=>{
  const s=quiet(),m=s.outbreak;
  arm(s);m.enemies=[];m.next=Infinity;
  ticks(s,10,{interact:true});assert.ok(!m.emptyTick&&!m.pulse);
  ticks(s,1);ticks(s,1,{interact:true});assert.ok(m.emptyTick&&!m.pulse);
  const boss=start().outbreak.enemies.at(-1);
  m.enemies=[boss];
  ticks(s,1);assert.ok(boss.shock);
  ticks(s,1,{interact:true});
  assert.equal(m.pulse.count,1);assert.ok(boss.stun>2.4);assert.equal(boss.shock,null);
  const fired=m.pulse.tick;
  publicState(s,0).outbreak.pulse.count=0;assert.equal(m.pulse.count,1);
  ticks(s,151);ticks(s,1,{interact:true});
  assert.equal(m.pulse.tick,fired);assert.equal(boss.stun,0);assert.ok(!m.impact);
});

test('pulso respeita raio e cobertura e tiros preservam o atordoamento',()=>{
  const s=quiet(),p=s.players[0],m=s.outbreak;
  arm(s);m.next=Infinity;
  const [a,b,c]=start().outbreak.enemies;
  m.enemies=[a,b,c];
  Object.assign(p,{x:0,z:-7});
  Object.assign(a,{x:0,z:-13});
  Object.assign(b,{x:0,z:.5});
  Object.assign(c,{x:0,z:-5});
  ticks(s,1);ticks(s,1,{interact:true});
  assert.equal(m.pulse.count,1);assert.ok(!a.stun&&!b.stun);
  ticks(s,1,{fire:true,yaw:Math.PI,pitch:-.15});
  assert.ok(c.hp<c.maxHp&&c.stun>2.4);assert.equal(p.kills,0);
});
