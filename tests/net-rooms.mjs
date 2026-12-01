import test from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../backend/worker.js';
import { localDatabase } from '../backend/local.mjs';

function harness(t,bindings={}) {
  const DB=localDatabase();
  t.after(()=>DB.close());
  async function call(op, body={}, credential={}) {
    const path=op ? '/'+credential.code+'/'+op : '';
    const req=new Request('https://limiar.test/api/rooms'+path,{method:'POST',
      headers:credential.token?{Authorization:'Bearer '+credential.token}:{},body:JSON.stringify(body)});
    const res=await api(req,{DB,...bindings});
    return {status:res.status,...await res.json()};
  }
  async function players(count) {
    const host=await call('',{name:'Anfitrião',hero:'risco'});
    assert.equal(host.status,201);
    const code=host.room.code, seats=[{...host,code}];
    for(let i=1;i<count;i++) {
      const guest=await call('join',{name:'P'+i,hero:'risco'},{code});
      assert.equal(guest.status,200);seats.push({...guest,code});
    }
    return seats;
  }
  async function start(seats) {
    for(const p of seats) assert.equal((await call('ready',{ready:true},p)).status,200);
    const res=await call('start',{},seats[0]);assert.equal(res.status,200);
    return res.room;
  }
  return {call,players,start};
}
test('last slot and allied hero reservations are atomic; changes cancel readiness',async t=>{
  const {call,players}=harness(t), [h,p1,p2]=await players(3);
  const claims=await Promise.all(['A','B','C'].map(name=>call('join',{name},{code:h.code})));
  assert.deepEqual(claims.map(x=>x.status).sort(),[200,409,409]);
  const roster=claims.find(x=>x.status===200).room.players;
  assert.deepEqual(roster.map(p=>p.team),[0,1,0,1]);
  assert.equal(roster[0].hero,roster[1].hero);
  assert.notEqual(roster[0].hero,roster[2].hero);
  const claimsHero=await Promise.all([h,p2].map(p=>call('hero',{hero:'iris'},p)));
  assert.deepEqual(claimsHero.map(x=>x.status).sort(),[200,409]);
  assert.equal((await call('team',{team:0},p1)).status,409);
  assert.equal((await call('start',{},h)).status,409);
  assert.equal((await call('ready',{ready:true},p1)).status,200);
  assert.equal((await call('hero',{hero:'iris'},p1)).room.players.find(p=>p.id===p1.id).ready,false);
  assert.equal((await call('poll',{},{code:h.code,token:h.code})).status,403);
});
test('offers and candidates reach only the intended seat; TURN secret stays server-side',async t=>{
  const secret='development-test-key', {call,players}=harness(t,{TURN_URLS:'turn:relay.test:3478',TURN_SECRET:secret});
  const [h,p1,p2]=await players(3),signal={type:'offer',generation:1,link:'123',sdp:'example'};
  assert.equal(h.iceServers.length,2);
  assert.ok(h.iceServers[1].credential); assert.ok(!JSON.stringify(h).includes(secret));
  assert.equal((await call('signal',{to:p2.id,signal},p1)).status,403);
  assert.equal((await call('signal',{to:p1.id,signal},h)).status,200);
  const inbox=await call('poll',{},p1);
  assert.deepEqual(inbox.signals[0].signal,signal);assert.equal(inbox.signals[0].from,h.id);
  assert.equal((await call('poll',{after:inbox.signals[0].seq},p1)).signals.length,0);
  assert.equal((await call('poll',{},p2)).signals.length,0);
});
test('concurrent results produce one archived decision; rematch has a new match ID',async t=>{
  const {call,players,start}=harness(t), seats=await players(4), [h,p1]=seats;
  const {matchId}=await start(seats);
  assert.equal((await call('join',{},{code:h.code})).status,409);
  assert.equal((await call('finish',{matchId,score:[4,1]},p1)).status,403);
  const finishes=await Promise.all([[4,1],[3,3]].map(score=>call('finish',{matchId,score,reason:'Fim da série.'},h)));
  assert.deepEqual(finishes[0].result,finishes[1].result);
  await call('rematch',{},h);
  assert.deepEqual((await call('poll',{matchId},p1)).priorResult,finishes[0].result);
  assert.deepEqual((await call('result',{matchId},p1)).result,finishes[0].result);
  const next=await start(seats);assert.notEqual(next.matchId,matchId);
  assert.equal((await call('finish',{matchId,score:[1,4]},h)).result.matchId,matchId);
  assert.equal((await call('poll',{},h)).room.result,null);
});
test('isolated P2P loss reserves 30 seconds; resuming keeps player identity',async t=>{
  let clock=Date.now();t.mock.method(Date,'now',()=>clock);
  const {call,players,start}=harness(t),seats=await players(4),[h,p1,p2]=seats;
  const {matchId}=await start(seats);
  async function presence(p,tick){return call('poll',{matchId,tick,tickAge:0},p);}
  await call('link',{peer:p1.id,generation:1,order:1,connected:false},h);
  clock+=12000;
  assert.equal((await presence(p2,680)).room.result,null);
  const resumed=await call('resume',{},p1);
  assert.equal(resumed.id,p1.id);
  assert.equal(resumed.room.players.find(p=>p.id===p1.id).generation,2);
  await call('link',{peer:p1.id,generation:2,order:2,connected:true},h);
  await call('link',{peer:p1.id,generation:2,order:1,connected:false},h);
  assert.ok((await presence(p1,684)).room.players.find(p=>p.id===p1.id).connected);
  await call('link',{peer:p1.id,generation:2,order:3,connected:false},h);
  clock+=30001;await presence(p2,2400);
  assert.equal((await call('resume',{},p1)).status,410);
  assert.equal((await presence(p2,2401)).room.result,null);
});
test('collective 10 s stall aborts once; an already confirmed result survives host departure',async t=>{
  let clock=Date.now();t.mock.method(Date,'now',()=>clock);
  const {call,players,start}=harness(t),seats=await players(4),[h,...guests]=seats;
  const {matchId}=await start(seats);
  for(const p of guests) await call('poll',{matchId,tick:15,tickAge:0},p);
  for(let i=1;i<=11;i++){
    clock+=1000;
    for(const p of guests)await call('poll',{matchId,tick:15,tickAge:i*1000},p);
  }
  const lost=await call('result',{matchId},h);
  assert.equal(lost.result.status,'aborted');
  assert.deepEqual((await call('finish',{score:[4,0],matchId},h)).result,lost.result);
  const seats2=await players(4), second=await start(seats2);
  const finished=await call('finish',{score:[4,0],matchId:second.matchId},seats2[0]);
  await call('leave',{},seats2[0]);clock+=600000;
  assert.deepEqual((await call('result',{matchId:second.matchId},seats2[1])).result,finished.result);
});
test('signaling outage with advancing P2P peers preserves a match even if the first returning peer stalled',async t=>{
  let clock=Date.now();t.mock.method(Date,'now',()=>clock);
  const {call,players,start}=harness(t),seats=await players(4),[h,...guests]=seats;
  const {matchId}=await start(seats);
  for(const p of seats) await call('poll',{matchId,tick:60,tickAge:0},p);
  clock+=42000;
  assert.equal((await call('poll',{matchId,tick:60,tickAge:42000},guests[0])).room.result,null);
  assert.equal((await call('poll',{matchId,tick:2500,tickAge:0},h)).room.result,null);
  for(const guest of guests.slice(1)) {
    const recovered=await call('poll',{matchId,tick:2490,tickAge:16},guest);
    assert.equal(recovered.status,200);assert.equal(recovered.room.result,null);
  }
});
