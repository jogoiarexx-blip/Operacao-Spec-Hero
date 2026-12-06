import test from 'node:test';
import assert from 'node:assert/strict';
import { BOT_DIFFICULTIES, botDifficultyOf, createMatch, disconnect, step, publicState } from '../dist/client/sim.js';

import { ECONOMY, WEAPONS } from '../dist/client/world.js';

const roster=[{id:'local',team:0,hero:'iris'}];
test('dificuldades válidas, padrão e proteção do Versus',()=>{
  for(const level of Object.keys(BOT_DIFFICULTIES)){
    const m=createMatch(roster,{training:true,botDifficulty:level});
    assert.equal(m.botDifficulty,level);
    assert.equal(publicState(m,0).botDifficulty,level);
  }
  assert.equal(botDifficultyOf('invalid'),'normal');
  assert.equal(createMatch(roster,{training:true}).botDifficulty,'normal');
  assert.equal(createMatch([...roster,{id:'guest',team:1,hero:'nexo'}],{format:'versus',botDifficulty:'expert'}).botDifficulty,'normal');
  assert.ok(BOT_DIFFICULTIES.easy.reaction>BOT_DIFFICULTIES.expert.reaction);
  assert.ok(BOT_DIFFICULTIES.easy.error>BOT_DIFFICULTIES.expert.error);
  assert.ok(BOT_DIFFICULTIES.easy.burst<BOT_DIFFICULTIES.expert.burst);
});
for(const level of Object.keys(BOT_DIFFICULTIES)){
  test('Treino '+level+' avança sem valores inválidos',()=>{
    const m=createMatch(roster,{training:true,teamSize:3,botDifficulty:level});
    for(let i=0;i<6000;i++)step(m);
    assert.ok(m.players.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.z)&&Number.isFinite(p.hp)));
    assert.ok(m.players.some(p=>p.bot&&p.shots>0));
  });
}

const put=(p,x,z,y=0)=>Object.assign(p,{x,y,z});
function practice(roster,options={}){
  const state=createMatch(roster,{training:true,teamSize:3,...options});
  step(state,{},state.timeLeft);
  return state;
}
function run(state,frames){
  for(let i=0;i<frames;i++)step(state);
}
const humans=[{id:'h1',team:0,hero:'iris'},{id:'h2',team:0,hero:'nexo'}];

test('dois contatos confirmados fazem o flex rotacionar enquanto a defesa mantém os dois postos',()=>{
  const setup=observed=>{
    const state=practice(humans);
    const [one,two]=state.players, bots=state.players.filter(p=>p.team===1);
    state.players.find(p=>p.team===0&&p.bot).connected=false;
    const [duna,risco,nexo]=bots;
    put(duna,15,-24);put(risco,-15,-25);put(nexo,0,-41);
    if(observed){put(one,15,-18.5);put(two,13,-20);}
    else {put(one,-21,38);put(two,25,39);}
    run(state,105);
    return {duna,risco,nexo};
  };
  const quiet=setup(false), contact=setup(true);
  assert.ok(quiet.nexo.x<0,JSON.stringify(quiet.nexo.route));
  assert.ok(contact.nexo.x>2,JSON.stringify(contact.nexo.route));
  assert.ok(contact.duna.x>10);
  assert.ok(contact.risco.x< -10);
});

test('um rival que some atrás da manutenção deixa de receber tiros mesmo após contato',()=>{
  const state=practice([humans[0]],{teamSize:2});
  const rival=state.players[0],bot=state.players.find(p=>p.team===1);
  for(const p of state.players)if(p!==bot&&p!==rival)p.connected=false;
  put(bot,-15,-25);
  put(rival,-15,-20);
  run(state,1);
  const oldShots=bot.shots;
  put(rival,15,-22);
  run(state,65);
  assert.equal(bot.shots,oldShots);
  assert.equal(rival.hp,230);
});

test('Extração usa a mesma rota de interceptação para portadores ocultos em posições diferentes',()=>{
  function track(x,z){
    const state=practice([{...humans[0],team:1}],{mode:'extracao',teamSize:2});
    const enemy=state.players[0],bot=state.players.find(p=>p.team===0);
    for(const p of state.players)if(p!==bot&&p!==enemy)p.connected=false;
    put(bot,-15,-24);put(enemy,x,z);
    Object.assign(state.capsule,{carrier:enemy.id,status:'carried'});
    run(state,80);
    return [bot.x,bot.z,bot.yaw,bot.shots];
  }
  assert.deepEqual(track(15,-22),track(18,-25));
});

test('o esquadrão troca o responsável pelo desarme após desconexão',()=>{
  const state=practice([humans[0]]);
  const defenders=state.players.filter(p=>p.team===1);
  for(const p of state.players)if(p.team===0)p.connected=false;
  put(defenders[0],-15,-22);put(defenders[1],-15,-20.6);put(defenders[2],-11,-20);
  state.phase='armed';state.timeLeft=35;
  state.core={x:-15,z:-22,site:'A',carrier:null};
  run(state,60);
  assert.equal(state.interact?.id,defenders[0].id);
  disconnect(state,defenders[0].id);
  run(state,380);
  assert.equal(state.reason,'Núcleo neutralizado');
  assert.equal(defenders[1].defuses+defenders[2].defuses,1);
});

test('recuperação contorna um escudo ainda ativo sem abandonar o Núcleo',()=>{
  const state=practice([humans[0]],{teamSize:2});
  const bot=state.players.find(p=>p.team===0&&p.bot);
  for(const p of state.players)if(p!==bot)p.connected=false;
  put(bot,0,39);
  state.core={x:0,z:34,carrier:null,site:null};
  state.effects.push({id:70,kind:'shield',team:1,x:0,y:0,z:36,w:3.8,d:.42,h:2,hp:165,ttl:30});
  run(state,420);
  assert.ok(state.effects.some(e=>e.id===70));
  assert.equal(state.core.carrier,bot.id);
});

test('Duna cobre o portador e Íris cura um aliado ferido sob contato',()=>{
  const state=practice([
    {id:'carrier',team:0,hero:'risco'},{id:'rival',team:1,hero:'nexo'}
  ]);
  const [carrier,rival]=state.players;
  for(const p of state.players)if(p!==rival&&p.team===1)p.connected=false;
  const duna=state.players.find(p=>p.team===0&&p.hero==='duna');
  const iris=state.players.find(p=>p.team===0&&p.hero==='iris');
  put(carrier,0,43);put(duna,0,41.2);put(iris,-2.5,41.6);put(rival,0,35);
  duna.hp=180;state.core.carrier=carrier.id;
  run(state,22);
  assert.ok(state.effects.some(e=>e.kind==='shield'&&e.owner===duna.id));
  assert.ok(iris.healed>0);
  assert.equal(state.core.carrier,carrier.id);
});

test('Risco usa a passarela para flanquear enquanto Duna acompanha o portador',()=>{
  const state=practice([
    {id:'carrier',team:0,hero:'iris'},
    {id:'flank',team:0,hero:'risco',bot:true},
    {id:'escort',team:0,hero:'duna',bot:true}
  ]);
  for(const p of state.players)if(p.team===1)p.connected=false;
  const [carrier,flank,escort]=state.players;
  put(carrier,-4,36);put(flank,0,33.5);put(escort,-5,36);
  state.core.carrier=carrier.id;
  let climbed=false;
  for(let i=0;i<160;i++){
    step(state);
    climbed ||= flank.y>2.5;
  }
  assert.ok(climbed);
  assert.ok(Math.hypot(escort.x-carrier.x,escort.z-carrier.z)<4.5);
});

test('o reconhecimento de Nexo só marca rivais observados e compartilha o sinal com aliados',()=>{
  const setup=z=>{
    const state=practice([
      {id:'rival',team:0,hero:'iris'},{id:'scout',team:1,hero:'nexo',bot:true}
    ],{teamSize:2});
    const [rival,scout]=state.players;
    for(const p of state.players)if(p!==rival&&p!==scout)p.connected=false;
    put(scout,-15,-25);put(rival,-15,z);
    run(state,1);
    return state;
  };
  const front=setup(-20),back=setup(-30);
  assert.ok(publicState(front,1).effects.some(e=>e.kind==='ping'&&e.owner==='scout'));
  assert.equal(publicState(front,0).effects.some(e=>e.kind==='ping'),false);
  assert.equal(back.effects.some(e=>e.kind==='ping'),false);
});

function finishDefense(state,site){
  const guard=state.players.find(p=>p.id==='guard');
  put(guard,site==='A'?-15:15,-22);
  state.phase='armed';state.timeLeft=35;
  state.core={x:guard.x,z:guard.z,site,carrier:null};
  for(let j=0;j<302&&state.phase==='armed';j++)step(state,{guard:{interact:true}});
  assert.equal(state.reason,'Núcleo neutralizado');
  step(state,{},state.timeLeft);
  assert.equal(state.phase,'prep');
}

test('o ataque aprende com desarmes de rodadas anteriores e troca o reator escolhido',()=>{
  const pick=failed=>{
    const state=practice([
      {id:'attack',team:0,hero:'risco',bot:true},{id:'guard',team:1,hero:'iris'}
    ],{teamSize:2,botDifficulty:'expert'});
    const attacker=state.players.find(p=>p.id==='attack');
    for(const p of state.players)if(p.id!=='guard'&&p!==attacker)p.connected=false;
    finishDefense(state,failed);
    step(state,{},state.timeLeft);
    finishDefense(state,failed);
    step(state,{},state.timeLeft);
    state.players.find(p=>p.id==='guard').connected=false;
    put(attacker,0,11);
    state.core.carrier=attacker.id;
    for(let j=0;j<1400&&state.phase==='live';j++)step(state);
    assert.equal(state.phase,'armed');
    return state.core.site;
  };
  assert.equal(pick('A'),'B');
  assert.equal(pick('B'),'A');
});

test('em Ruptura a equipe preserva reserva quando a melhoria cabe apenas no limite',()=>{
  const state=practice([
    {id:'duna',team:0,hero:'duna',bot:true},{id:'guard',team:1,hero:'iris'}
  ],{teamSize:2,botDifficulty:'expert'});
  const duna=state.players.find(p=>p.id==='duna');
  for(const p of state.players)if(p.id!=='guard'&&p!==duna)p.connected=false;
  duna.credits=2150;
  finishDefense(state,'A');
  assert.equal(duna.weaponId,'fragment');
  assert.equal(duna.credits,3150);
  step(state,{},state.timeLeft);
  finishDefense(state,'A');
  assert.equal(duna.weaponId,'heavy');
  assert.equal(duna.credits,3150+ECONOMY.loss+ECONOMY.lossStep-WEAPONS.heavy.price);
});

test('ultimates de aliados são escalonadas e a cura urgente pode furar a espera',()=>{
  const encounter=(hp)=>{
    const state=practice([
      {id:'nexo',team:0,hero:'nexo'},
      {id:'iris',team:0,hero:'iris',bot:true}
    ],{teamSize:2});
    for(const p of state.players)if(p.team===1)p.connected=false;
    const [nexo,iris]=state.players;
    put(nexo,-12,29);put(iris,-11,30);
    Object.assign(nexo,{charge:100,hp});
    Object.assign(iris,{charge:100,cd1:12});
    state.core.carrier=nexo.id;
    step(state,{nexo:{ultimate:true}});
    return {state,iris};
  };
  const standard=encounter(100);
  assert.equal(standard.iris.ultimateUsed,false);
  run(standard.state,BOT_DIFFICULTIES.normal.ultimateGap+8);
  assert.equal(standard.iris.ultimateUsed,true);
  const urgent=encounter(35);
  assert.equal(urgent.iris.ultimateUsed,true);
});

test('a marcação de um humano desloca o flanqueador e preserva a escolta',()=>{
  const scenario=ping=>{
    const state=practice([
      {id:'lead',team:0,hero:'iris'},
      {id:'flank',team:0,hero:'risco',bot:true},
      {id:'escort',team:0,hero:'duna',bot:true}
    ]);
    for(const p of state.players)if(p.team===1)p.connected=false;
    const [lead,flank,escort]=state.players;
    put(lead,-10,24);put(flank,-9,24);put(escort,-10,26);
    state.core.carrier=lead.id;
    const mark={id:77,kind:'ping',team:0,owner:lead.id,x:-16,y:.1,z:25,ttl:4};
    if(ping)state.effects.push(mark);
    run(state,100);
    return {flank:Math.hypot(flank.x-mark.x,flank.z-mark.z),escort:Math.hypot(escort.x-lead.x,escort.z-lead.z)};
  };
  const ordered=scenario(true), defaultPath=scenario(false);
  assert.ok(ordered.flank<defaultPath.flank-2);
  assert.ok(ordered.escort<4);
});

test('dificuldade muda preparo de munição, ajuda e peso da memória',()=>{
  const levels=Object.values(BOT_DIFFICULTIES);
  for(const key of ['memory','assist','reload','ultimateGap']){
    assert.ok(levels.every((cfg,i)=>i===0||cfg[key]>levels[i-1][key]));
  }
});

test('Especialista prepara o carregador mais cedo quando a rota está tranquila',()=>{
  const reload=botDifficulty=>{
    const state=practice([{id:'operator',team:0,hero:'iris',bot:true}],{teamSize:2,botDifficulty});
    const bot=state.players.find(p=>p.id==='operator');
    for(const p of state.players)if(p!==bot)p.connected=false;
    put(bot,-11,23);
    Object.assign(bot,{weaponId:'service',ammo:4,reloadLeft:0});
    step(state);
    return bot.reloadLeft;
  };
  assert.equal(reload('easy'),0);
  assert.ok(reload('expert')>0);
});

test('Íris recua para trás de um portador ferido quando a equipe conhece a ameaça',()=>{
  function position(hp){
    const state=practice([
      {id:'lead',team:0,hero:'risco'},
      {id:'iris',team:0,hero:'iris',bot:true},
      {id:'duna',team:0,hero:'duna',bot:true},
      {id:'rival',team:1,hero:'nexo'}
    ]);
    const [lead,iris,duna,rival]=state.players;
    for(const p of state.players.slice(4))p.connected=false;
    put(lead,-1,40);put(iris,-3,46);put(duna,1,44);put(rival,0,34);
    lead.hp=hp;iris.cd1=12;state.core.carrier=lead.id;
    run(state,80);
    return iris.z-lead.z;
  }
  assert.ok(position(65)>1);
  assert.ok(position(210)<0);
});

test('atacantes saem do ponto de plantio e ocupam posições distintas',()=>{
  const s=practice([humans[0]]);
  const [planter,guard]=s.players.filter(p=>p.team===0&&p.bot);
  for(const p of s.players)if(p!==planter&&p!==guard)p.connected=false;
  put(planter,-15,-22);put(guard,-14,-21);
  s.phase='armed';s.timeLeft=35;
  s.core={x:-15,z:-22,site:'A',carrier:null};
  run(s,180);
  const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  assert.ok(gap(planter,s.core)>3,JSON.stringify([planter.x,planter.z]));
  assert.ok(gap(guard,s.core)>3,JSON.stringify([guard.x,guard.z]));
  assert.ok(gap(planter,guard)>3.5);
});
test('defensor desarma mesmo após eliminar o último rival, ou recua se faltam menos de cinco segundos',()=>{
  function scenario(time){
    const s=practice([humans[0]],{teamSize:2});
    const defender=s.players.find(p=>p.team===1);
    for(const p of s.players)if(p!==defender){p.connected=false;p.alive=false;}
    put(defender,-15,-22);
    s.phase='armed';s.timeLeft=time;s.core={x:-15,z:-22,site:'A',carrier:null};
    return {s,defender};
  }
  const ready=scenario(7);
  run(ready.s,320);
  assert.equal(ready.defender.defuses,1);
  assert.equal(ready.s.reason,'Núcleo neutralizado');
  const late=scenario(4.5);
  run(late.s,100);
  assert.equal(late.s.interact,null);
  assert.ok(Math.hypot(late.defender.x+15,late.defender.z+22)>3);
  run(late.s,190);
  assert.equal(late.s.reason,'Núcleo detonado');
});
