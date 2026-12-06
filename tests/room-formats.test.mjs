import test from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../backend/worker.js';
import { localDatabase } from '../backend/local.mjs';
import { RoomNet } from '../dist/client/net.js';

function service(t) {
  const DB=localDatabase();
  t.after(()=>DB.close());
  async function call(op, body={}, seat={}) {
    const path=op ? '/'+seat.room.code+'/'+op : '';
    const request=new Request('https://game.test/api/rooms'+path,{method:'POST',
      body:JSON.stringify(body),headers:seat.token ? {Authorization:'Bearer '+seat.token} : {}});
    const response=await api(request,{DB});
    return {status:response.status,...await response.json()};
  }
  return {call,DB};
}

for(const [mode,limit] of Object.entries({ruptura:4,controle:120,extracao:3,matamata:30})) {
  for(const teamSize of [2,3]) {
    test(mode+' '+teamSize+'v'+teamSize+' enforces capacity, allied hero uniqueness and score bounds',async t=>{
      const {call}=service(t);
      const host=await call('',{name:'A',hero:'risco',mode,teamSize});
      assert.equal(host.status,201);
      assert.equal(host.room.teamSize,teamSize);
      assert.equal(host.room.mode,mode);
      const seats=[host];
      for(let index=1;index<teamSize*2-1;index++) {
        const seat=await call('join',{name:'G'+index,hero:'risco'},host);
        assert.equal(seat.status,200);
        seats.push(seat);
      }
      for(const seat of seats) await call('ready',{ready:true},seat);
      assert.equal((await call('start',{},host)).status,409);
      const contenders=await Promise.all([1,2].map(n=>call('join',{name:'Final '+n,hero:'risco'},host)));
      assert.deepEqual(contenders.map(r=>r.status).sort(),[200,409]);
      const last=contenders.find(r=>r.status===200);
      for(const team of [0,1]) {
        const roster=last.room.players.filter(p=>p.team===team);
        assert.equal(roster.length,teamSize);
        assert.equal(new Set(roster.map(p=>p.hero)).size,teamSize);
      }
      assert.equal((await call('team',{team:0},last)).status,409);
      assert.equal((await call('hero',{hero:'risco'},last)).status,409);
      assert.equal((await call('start',{},host)).status,409);
      await call('ready',{ready:true},last);
      const started=await call('start',{},host);
      assert.equal(started.status,200);
      const matchId=started.room.matchId;
      for(const invalid of [[limit+1,0],[-1,limit],[1.5,0]]) {
        assert.equal((await call('finish',{score:invalid,matchId},host)).status,400);
      }
      const final=await call('finish',{score:[0,limit],matchId},host);
      assert.deepEqual(final.result.score,[0,limit]);
      const next=await call('rematch',{},host);
      assert.equal(next.room.teamSize,teamSize);
      assert.equal(next.room.mode,mode);
      assert.ok(next.room.players.every(p=>!p.ready));
    });
  }
}

test('creation validates formats and stored rooms without settings retain the original format',async t=>{
  const {call,DB}=service(t);
  for(const settings of [{teamSize:1},{teamSize:'3'},{mode:'unknown'},{mode:'toString'},{mode:null}])
    assert.equal((await call('',settings)).status,400);
  const host=await call('');
  const code=host.room.code;
  const record=DB.prepare('SELECT payload FROM limiar_rooms WHERE code=?').bind(code).first();
  const legacy=JSON.parse(record.payload);
  delete legacy.teamSize;
  delete legacy.mode;
  delete legacy.format;
  DB.prepare('UPDATE limiar_rooms SET payload=? WHERE code=?').bind(JSON.stringify(legacy),code).run();
  const poll=await call('poll',{},host);
  assert.equal(poll.room.teamSize,2);
  assert.equal(poll.room.mode,'ruptura');
  assert.equal(poll.room.format,'standard');
});

test('host waits for five guest connections in 3v3 and publishes the format at kickoff',async t=>{
  let lobby,start,status;
  const net=new RoomNet({onLobby:room=>lobby=room,onStart:(players,room)=>start={players,room},onStatus:message=>status=message});
  const players=Array.from({length:6},(_,i)=>({id:'seat'+i,team:i%2,ready:true}));
  net.isHost=true;
  net.id=players[0].id;
  net.acceptRoom({teamSize:3,mode:'controle',players,version:1,matchId:null});
  net.connectedPlayers=new Set(players.slice(0,5).map(p=>p.id));
  let starts=0;
  t.mock.method(net,'change',()=>{starts++;});
  await assert.rejects(net.start(),/conexão/);
  assert.equal(lobby.networkReady,false);
  net.routePendingSince.set(players[5].id,performance.now()-13000);
  net.watchLinks();
  assert.match(status,/TURN/);
  net.connectedPlayers.add(players[5].id);
  net.publishLobby();
  assert.equal(lobby.networkReady,true);
  await net.start();
  assert.equal(starts,1);
  net.acceptRoom({...net.room,version:2,matchId:'first'});
  assert.equal(start.players.length,6);
  assert.equal(start.room.mode,'controle');
  assert.equal(start.room.teamSize,3);
});
