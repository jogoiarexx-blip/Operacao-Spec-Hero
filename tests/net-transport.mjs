// This deterministic peer double exercises the browser adapter and room API together.
// ICE traversal, browser codecs, real RTT and TURN require independent browser playtests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomNet } from '../dist/client/net.js';
import { createMatch, publicState, step } from '../dist/client/sim.js';
import { CORE_BLAST, SITES } from '../dist/client/world.js';
import { api } from '../backend/worker.js';
import { localDatabase } from '../backend/local.mjs';

const nextTurn=()=>new Promise(done=>setImmediate(done));
class Channel {
  constructor(label,options={}) {
    this.label=label;this.options=options;this.bufferedAmount=0;this.readyState='connecting';
  }
  send(data) {
    assert.equal(this.readyState,'open');
    this.remote.onmessage?.({data});
  }
}
class Peer {
  static offers=new Map();
  constructor() {this.channels=[];this.signalingState='stable';this.connectionState='new';}
  createDataChannel(label,options) {
    const channel=new Channel(label,options);this.channels.push(channel);return channel;
  }
  async createOffer() {
    const sdp=crypto.randomUUID();Peer.offers.set(sdp,this);return {type:'offer',sdp};
  }
  async createAnswer() {return {type:'answer',sdp:this.remoteDescription.sdp};}
  async setLocalDescription(desc) {
    this.localDescription=desc;
    this.signalingState=desc.type==='offer'?'have-local-offer':'stable';
    this.onicecandidate?.({candidate:{toJSON:()=>({candidate:'test-candidate'})}});
  }
  async setRemoteDescription(desc) {
    this.remoteDescription=desc;
    if(desc.type==='offer') {
      this.signalingState='have-remote-offer';
      this.remote=Peer.offers.get(desc.sdp);this.remote.remote=this;
      for(const opposite of this.remote.channels) {
        const channel=new Channel(opposite.label,opposite.options);
        opposite.remote=channel;channel.remote=opposite;this.channels.push(channel);
        this.ondatachannel({channel});
      }
      return;
    }
    this.signalingState='stable';
    for(const pc of [this,this.remote]) {
      pc.connectionState='connected';pc.onconnectionstatechange?.();
      for(const ch of pc.channels) {ch.readyState='open';ch.onopen?.();}
    }
  }
  async addIceCandidate() {assert.ok(this.remoteDescription);}
  close() {
    if(this.connectionState==='closed') return;
    this.connectionState='closed';
    for(const ch of this.channels) {
      ch.readyState='closed';ch.onclose?.();
      if(ch.remote && ch.remote.readyState!=='closed') { ch.remote.readyState='closed';ch.remote.onclose?.(); }
    }
  }
}
for (const [teamSize,mode,winningScore] of [[2,'ruptura',4],[3,'ruptura',4],[3,'controle',120],[3,'extracao',3]]) {
test(teamSize+'v'+teamSize+' '+mode+' exchanges inputs, recovers a lost link and confirms ten results',async t=>{
  const db=localDatabase();
  const pending=new Set();
  t.mock.method(globalThis,'fetch',(path,init)=>{
    const req=api(new Request('https://game.test'+path,init),{DB:db});
    pending.add(req);req.finally(()=>pending.delete(req));return req;
  });
  const oldPeer=globalThis.RTCPeerConnection;globalThis.RTCPeerConnection=Peer;
  const logs=Array.from({length:2*teamSize}).map(()=>({starts:[],inputs:[],states:[],results:[],lost:[],back:[]}));
  const clients=logs.map(log=>new RoomNet({
    onStart:r=>log.starts.push(r),onInput:(id,i)=>log.inputs.push({id,i}),
    onState:s=>log.states.push(s),onResult:r=>log.results.push(r),
    onDisconnect:id=>log.lost.push(id),onRejoin:id=>log.back.push(id)
  }));
  t.after(async()=>{
    for(const c of clients) c.shutdown();
    while(pending.size) await Promise.allSettled([...pending]);
    globalThis.RTCPeerConnection=oldPeer;Peer.offers.clear();db.close();
  });
  async function pulse() {
    for(const c of clients) {
      clearTimeout(c.timer);await c.poll();clearTimeout(c.timer);
    }
    await nextTurn();
  }
  const [host,...guests]=clients;
  await host.create({name:'A',hero:'risco',teamSize,mode});clearTimeout(host.timer);
  for(const [i,c] of guests.entries()) {await c.join(host.code,{name:'P'+i,hero:'duna'});clearTimeout(c.timer);}
  for(let n=0;n<4;n++) await pulse();
  assert.equal(host.connectedPlayers.size,clients.length);
  const matchIds=new Set();
  for(let game=1;game<=10;game++) {
    for(const c of clients) await c.ready(true);
    await host.start();await pulse();matchIds.add(host.matchId);
    for(const log of logs) assert.equal(log.starts.length,game);
    host.broadcast(team=>({tick:7,round:1,phase:'prep',score:[0,0],privateTeam:team}));
    const past=logs[0].inputs.length;
    for(const c of guests) c.sendInput({seq:1,dx:0.25});
    assert.equal(logs[0].inputs.length,past+guests.length);
    for(const [i,c] of guests.entries()) {
      const team=host.room.players.find(p=>p.id===c.id).team;
      assert.equal(logs[i+1].states.at(-1).privateTeam,team);
      assert.equal(logs[0].inputs[past+i].id,c.id);
    }
    const link=host.links.get(guests[0].id);
    link.fast.remote.send(JSON.stringify({t:'input',match:host.matchId,round:1,seq:1,input:{seq:2}}));
    link.fast.remote.send(JSON.stringify({t:'input',match:'old match',round:1,seq:99,input:{seq:3}}));
    link.fast.remote.send(JSON.stringify({t:'input',match:host.matchId,round:0,seq:99,input:{seq:4}}));
    assert.equal(logs[0].inputs.length,past+guests.length);
    if(game===3) {
      link.pc.close();
      assert.deepEqual(logs[0].lost,[guests[0].id]);
      for(let n=0;n<5;n++) await pulse();
      assert.deepEqual(logs[0].back,[guests[0].id]);
      assert.equal(host.connectedPlayers.size,clients.length);
    }
    host.broadcast(team=>({tick:9,round:1,phase:'live',score:[0,0],privateTeam:team}));
    host.broadcast(team=>({tick:8,round:1,phase:'live',score:[0,0],privateTeam:team}));
    for(const log of logs.slice(1)) assert.equal(log.states.at(-1).tick,9);
    if (mode==='ruptura' && game<=2) {
      const sim=createMatch(host.room.players,host.room), site=SITES[game-1];
      // Start beyond the synthetic bootstrap snapshots above.
      sim.tick=10;
      sim.phase='armed';
      sim.timeLeft=1/60;
      sim.core={...site,site:site.id,carrier:null};
      const target=sim.players.find(p=>p.team!==sim.attackTeam);
      Object.assign(target,{x:site.x,z:site.z});
      const currentLinks=[...host.links.values()];
      // Drop the unreliable channel entirely at the phase transition.
      for (const peer of currentLinks) peer.fast.bufferedAmount=50000;
      step(sim);
      host.broadcast(team=>publicState(sim,team));
      for (const log of logs.slice(1)) {
        const snapshot=log.states.at(-1);
        assert.equal(snapshot.phase,'roundEnd');
        assert.equal(snapshot.detonation.site,site.id);
        assert.equal(snapshot.detonation.tick,sim.tick);
        assert.deepEqual(snapshot.score,sim.score);
        assert.equal(snapshot.players.find(p=>p.id===target.id).hp,0);
      }
      const eventTick=sim.tick;
      step(sim);
      host.broadcast(team=>publicState(sim,team));
      for (const log of logs.slice(1)) assert.equal(log.states.at(-1).tick,eventTick);
      for (const peer of currentLinks) peer.fast.bufferedAmount=0;
      step(sim,{},CORE_BLAST.aftermath);
      host.broadcast(team=>publicState(sim,team));
      for (const log of logs.slice(1)) {
        assert.equal(log.states.at(-1).phase,'prep');
        assert.equal(log.states.at(-1).detonation,null);
      }
    }
    const result=await host.finish({score:game%2?[winningScore,1]:[1,1],reason:'Fim de partida.'});
    await pulse();
    for(const log of logs) {assert.equal(log.results.length,game);assert.deepEqual(log.results.at(-1),result);}
    await host.rematch();await pulse();
    assert.ok(clients.every(c=>!c.room.started));
  }
  assert.equal(matchIds.size,10);
});
}
