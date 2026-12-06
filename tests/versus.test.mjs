import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../backend/worker.js';
import {localDatabase} from '../backend/local.mjs';
import {RoomNet} from '../dist/client/net.js';
import {createMatch,selectHero,step,publicState} from '../dist/client/sim.js';

function service(t){
 const DB=localDatabase();t.after(()=>DB.close());
 return async function call(op,body={},seat={}){
  const path=op?'/'+seat.room.code+'/'+op:'';
  const response=await api(new Request('https://game.test/api/rooms'+path,{method:'POST',body:JSON.stringify(body),headers:seat.token?{Authorization:'Bearer '+seat.token}:{}}),{DB});
  return {status:response.status,...await response.json()};
 };
}
const roster=[{id:'host',team:0,hero:'iris',name:'A'},{id:'guest',team:1,hero:'risco',name:'B'}];
for(const mode of ['ruptura','controle','extracao','matamata']){
 test(mode+': Treino Versus cria uma sala de dois humanos e inicia somente após prontidão',async t=>{
  const call=service(t);
  const host=await call('',{name:'A',hero:'iris',format:'versus',mode});
  assert.equal(host.status,201);assert.equal(host.room.teamSize,3);assert.equal(host.room.format,'versus');
  assert.equal((await call('start',{},host)).status,409);
  assert.equal((await call('team',{team:1},host)).status,409);
  const guest=await call('join',{name:'B',hero:'iris'},host);
  assert.equal(guest.status,200);assert.equal(guest.room.players.length,2);
  assert.deepEqual(guest.room.players.map(p=>p.team),[0,1]);
  assert.equal((await call('join',{name:'C'},host)).status,409);
  assert.equal((await call('team',{team:0},guest)).status,409);
  await call('ready',{ready:true},host);
  assert.equal((await call('start',{},host)).status,409);
  await call('ready',{ready:true},guest);
  assert.equal((await call('start',{},guest)).status,403);
  const started=await call('start',{},host);
  assert.equal(started.status,200);
  assert.equal(started.room.players.length,2);assert.equal(started.room.format,'versus');
  const match=createMatch(started.room.players,started.room);
  assert.equal(match.players.length,6);
  assert.equal(match.players.filter(p=>p.bot).length,4);
  const finished=await call('finish',{matchId:started.room.matchId,score:[1,0]},host);
  assert.equal(finished.status,200);
  const next=await call('rematch',{},host);
  assert.equal(next.room.format,'versus');assert.equal(next.room.teamSize,3);
  assert.equal(next.room.players.length,2);assert.ok(next.room.players.every(p=>!p.ready));
 });
 test(mode+': quatro bots jogam com IA, dois por equipe, e aparecem no estado sincronizado',()=>{
  const match=createMatch(roster,{mode,format:'versus'});
  assert.equal(match.format,'versus');assert.equal(match.training,true);
  for(const team of [0,1]){
   const group=match.players.filter(p=>p.team===team);
   assert.equal(group.length,3);assert.equal(group.filter(p=>p.bot).length,2);
   assert.equal(new Set(group.map(p=>p.hero)).size,3);
   assert.equal(new Set(group.map(p=>p.x+','+p.z)).size,3);
  }
  const botStarts=new Map(match.players.filter(p=>p.bot).map(p=>[p.id,[p.x,p.z]]));
  match.timeLeft=1/60;step(match);
  for(let i=0;i<90;i++)step(match);
  assert.ok(match.players.filter(p=>p.bot).some(p=>Math.hypot(p.x-botStarts.get(p.id)[0],p.z-botStarts.get(p.id)[1])>.1));
  for(const team of [0,1])assert.equal(publicState(match,team).players.filter(p=>p.bot).length,4);
 });
}
test('Versus rejeita formatos e elencos incorretos',async t=>{
 const call=service(t);
 for(const body of [{format:'versus',teamSize:2},{format:'versus',teamSize:'3'},{format:'invalid',teamSize:3}])assert.equal((await call('',body)).status,400);
 assert.throws(()=>createMatch([roster[0]],{format:'versus'}),/jogador real/);
 assert.throws(()=>createMatch([roster[0],{...roster[1],team:0}],{format:'versus'}),/jogador real/);
 assert.throws(()=>createMatch(roster,{format:'versus',teamSize:2}),/3v3/);
});
test('na preparação o bot cede o operador ao jogador, sem duplicar heróis',()=>{
 const match=createMatch(roster,{format:'versus'});
 const host=match.players.find(p=>p.id==='host');
 const bot=match.players.find(p=>p.team===0&&p.bot);
 const previous=host.hero,next=bot.hero;
 assert.equal(selectHero(match,host.id,next),true);
 assert.equal(host.hero,next);assert.equal(bot.hero,previous);
 assert.equal(new Set(match.players.filter(p=>p.team===0).map(p=>p.hero)).size,3);
 match.phase='live';
 assert.equal(selectHero(match,host.id,previous),false);
});
test('RoomNet exige somente o vínculo de rede do outro humano',async t=>{
 let start;
 const net=new RoomNet({onStart:(players,room)=>start={players,room}});
 net.isHost=true;net.id='host';
 net.acceptRoom({teamSize:3,format:'versus',mode:'ruptura',players:roster.map(p=>({...p,ready:true})),version:1,matchId:null});
 net.connectedPlayers.add('host');
 let calls=0;t.mock.method(net,'change',()=>{calls++;});
 await assert.rejects(net.start(),/conexão/);
 net.connectedPlayers.add('guest');
 await net.start();assert.equal(calls,1);
 net.acceptRoom({...net.room,version:2,matchId:'versus-match'});
 assert.equal(start.players.length,2);assert.equal(start.room.format,'versus');
});
