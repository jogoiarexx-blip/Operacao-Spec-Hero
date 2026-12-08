import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, publicState, step } from '../dist/client/sim.js';
import { BLOCKS, CORE_BLAST, ECONOMY, SITES } from '../dist/client/world.js';
import { BLAST_BUDGET, BlastParticles, WebGLBlast, blastFeedback, corePulse } from '../dist/client/rupture-fx.js';

const roster = [
  { id: 'attack', team: 0, hero: 'risco' }, { id: 'ally', team: 0, hero: 'iris' },
  { id: 'defend', team: 1, hero: 'duna' }, { id: 'cover', team: 1, hero: 'iris' }
];
function arm(site, versus = false) {
  const s = createMatch(versus ? [roster[0], roster[2]] : roster,
    versus ? { format: 'versus' } : {});
  step(s, {}, s.timeLeft);
  const planter = s.players.find(p => p.id === 'attack');
  step(s, { attack: { interact: true } });
  assert.equal(s.core.carrier, planter.id);
  Object.assign(planter, { x: site.x, z: site.z });
  for (let i = 0; i < 180; i++) step(s, { attack: { interact: true } });
  assert.equal(s.phase, 'armed');
  assert.equal(s.timeLeft, CORE_BLAST.fuse);
  return s;
}
for (const site of SITES) {
  test('detona uma vez no reator ' + site.id + ' e sincroniza placar, PV e créditos', () => {
    const s = arm(site);
    const [near, far, mid, covered] = s.players;
    const inward = -Math.sign(site.x);
    Object.assign(mid, { x: site.x + inward * 8, z: site.z + 2.35 });
    Object.assign(covered, { x: site.x + inward * 8, z: site.z - 2.35 });
    near.weaponId = 'carbine';
    const credits = s.players.map(p => p.credits);
    for (let i = 0; i < CORE_BLAST.fuse * 60 - 1; i++) step(s);
    assert.equal(s.phase, 'armed');
    assert.equal(s.detonation, null);
    const initialHp = s.players.map(p => p.hp);
    step(s);
    assert.equal(s.detonation.tick, s.tick);
    assert.equal(s.detonation.site, site.id);
    assert.equal(s.lastWinner, 0);
    assert.equal(s.phase, 'roundEnd');
    assert.deepEqual(s.score, [1,0]);
    assert.equal(near.alive, false);
    assert.equal(near.deaths, 1);
    assert.equal(near.weaponId, 'service');
    assert.equal(far.hp, initialHp[1]);
    assert.ok(mid.hp < initialHp[2] && mid.hp > 0);
    assert.ok(initialHp[2] - mid.hp > initialHp[3] - covered.hp);
    assert.deepEqual(s.players.map(p => p.credits), credits.map((amount,i) =>
      amount + (i < 2 ? ECONOMY.win : ECONOMY.loss)));
    assert.ok(s.players.every(p => !p.kills && !p.assists));
    assert.deepEqual(s.feed.map(p => [p.cause, p.victim, p.killer]), [['core', near.id, undefined]]);
    const hosts = [0,1].map(team => JSON.parse(JSON.stringify(publicState(s,team))));
    assert.deepEqual(hosts[0].detonation, hosts[1].detonation);
    assert.deepEqual(...hosts.map(view=>view.players.map(({damageDirection,...player})=>player)));
    for(const [team,view] of hosts.entries()){
      assert.ok(view.players.filter(p=>p.team!==team).every(p=>!Object.hasOwn(p,'damageDirection')));
      assert.ok(view.players.some(p=>p.team===team&&Number.isFinite(p.damageDirection)));
    }
    assert.ok(hosts[1].detonation.impacts.every(impact => !('vx' in impact)));
    assert.equal(hosts[1].objective, null);
    assert.ok(blastFeedback(hosts[0],near).shake > blastFeedback(hosts[0],far).shake);
    assert.equal(blastFeedback(hosts[0],near,true).shake, 0);
    const first = mid.x;
    for (let i = 0; i < 419; i++) step(s);
    assert.notEqual(mid.x, first);
    assert.deepEqual(s.score,[1,0]);
    assert.equal(near.deaths,1);
    step(s);
    assert.equal(s.phase,'prep');
    assert.equal(s.round,2);
    assert.equal(s.detonation,null);
  });
}
test('o impulso usa colisão sólida mesmo quando começa junto de uma cobertura', () => {
  const s = arm(SITES[0]);
  const wall = BLOCKS.find(b => b.id === 'cobertura-site-a');
  const p = s.players[0];
  Object.assign(p, { x: wall.x - wall.w / 2 - .39, z: wall.z });
  const initialX = p.x, initialZ = p.z;
  s.timeLeft = 1/60;
  step(s);
  step(s, {}, .55);
  assert.ok(p.x >= initialX && p.x <= wall.x - wall.w/2 - .36 + 1e-8);
  assert.ok(p.z < initialZ);
});
test('um desarme no limite não produz detonação, dano ou crédito de eliminação', () => {
  const s = arm(SITES[0]), defender = s.players[2];
  Object.assign(defender, { x: s.core.x, z: s.core.z });
  s.timeLeft = 5;
  const previousCredits = defender.credits, previousHp = defender.hp;
  for (let i = 0; i < 300; i++) step(s, { defend: { interact: true } });
  assert.equal(s.detonation, null);
  assert.deepEqual(s.score,[0,1]);
  assert.equal(defender.hp, previousHp);
  assert.equal(defender.credits, previousCredits + ECONOMY.objective + ECONOMY.win);
  assert.equal(defender.defuses, 1);
});
test('bots Versus recebem o dano no host e continuam na próxima rodada', () => {
  const s = arm(SITES[1], true);
  const bot = s.players.find(p => p.bot && p.team === s.attackTeam);
  Object.assign(bot, { x: s.core.x, z: s.core.z });
  s.timeLeft = 1/60;
  step(s);
  assert.equal(bot.alive,false);
  assert.equal(publicState(s,1).players.find(p => p.id === bot.id).alive,false);
  step(s,{},CORE_BLAST.aftermath);
  assert.ok(bot.alive);
  assert.equal(s.players.filter(p => p.bot).length,4);
});
test('o relógio acelera pulsos e o pool mantém orçamento, LOD, determinismo e limpeza', () => {
  assert.ok(corePulse(3).index - corePulse(4).index > corePulse(33).index - corePulse(34).index);
  const s = arm(SITES[0]), pool = new BlastParticles();
  s.timeLeft = 1/60;
  step(s);
  const near = {x:s.core.x,z:s.core.z}, distant = {x:s.core.x,z:s.core.z+60};
  const records = [...pool.records];
  for (const [quality, max] of Object.entries(BLAST_BUDGET)) {
    for (let i=0; i<420; i++) {
      s.timeLeft=7-i/60;
      pool.sample(s,near,quality);
      assert.ok(pool.count<=max);
    }
    s.timeLeft=6.57;
    pool.sample(s,near,quality);
    const first = pool.active.slice(0,pool.count).map(p=>({...p}));
    pool.sample(s,distant,quality);
    assert.ok(pool.count < first.length);
    pool.sample(s,near,quality);
    assert.deepEqual(pool.active.slice(0,pool.count),first);
  }
  assert.ok(pool.records.every((p,i)=>p===records[i]));
  step(s,{},7);
  pool.sample(s,near,'ultra');
  assert.equal(pool.count,0);
});

test('closing an arena detaches blast objects with the bundled Three.js API',()=>{
  const detached=[], disposed=[];
  const object=name=>({name,parent:{remove:o=>detached.push(o.name)}});
  const resource=name=>({dispose:()=>disposed.push(name)});
  const sprites=Object.assign(object('sprites'),resource('instances'));
  const surface=Object.assign(object('surface'),{children:[{material:resource('surface material')}]});
  WebGLBlast.prototype.dispose.call({
    sprites,surface,light:object('light'),geometry:resource('particles'),
    material:resource('particle material'),scarGeometry:resource('scar')
  });
  assert.deepEqual(detached,['sprites','surface','light']);
  assert.deepEqual(disposed,['instances','particles','particle material','scar','surface material']);
});

test('um passo de simulação não dá tempo de desarme além do pavio',()=>{
 const s=createMatch([{id:'a',team:0,hero:'risco'},{id:'b',team:1,hero:'iris'}]);
 step(s,{},s.timeLeft);
 const [,b]=s.players,site=SITES[0];
 Object.assign(b,{x:site.x,z:site.z,y:0});
 s.phase='armed';s.core={...site,site:site.id,carrier:null};s.timeLeft=.08;
 s.interact={id:'b',kind:'defuse',site:site.id,progress:.98};
 step(s,{b:{interact:true}},.2);
 assert.equal(b.defuses,0);
 assert.equal(s.reason,'Núcleo detonado');
});
