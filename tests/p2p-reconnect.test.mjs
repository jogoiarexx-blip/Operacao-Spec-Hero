import {EventEmitter} from 'node:events';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ShortVersus} from '../dist/client/short-versus.js';

class SignalingPeer extends EventEmitter{
 static peers=new Map();
 constructor(id){
  super();this.id=id;this.open=true;
  SignalingPeer.peers.set(id,this);queueMicrotask(()=>this.emit('open'));
 }
 connect(id,options){
  const other=SignalingPeer.peers.get(id);
  const links=[new EventEmitter(),new EventEmitter()];
  const fast=[];
  for(const [i,link] of links.entries()){
   const remote=links[1-i];
   Object.assign(link,{peer:i?this.id:id,label:options.label,open:false,
    send:data=>queueMicrotask(()=>{if(remote.open)remote.emit('data',data);}),
    close:()=>{for(const c of links)if(c.open){c.open=false;queueMicrotask(()=>c.emit('close'));}},
    peerConnection:{createDataChannel:(label,flags)=>{
     const c={label,...flags,readyState:'open',bufferedAmount:0,close(){c.readyState='closed';},
       send:data=>queueMicrotask(()=>fast[1-i]?.onmessage?.({data}))};
     fast[i]=c;return c;
    }}
   });
  }
  queueMicrotask(()=>{
   other.emit('connection',links[1]);
   for(const link of links){link.open=true;link.emit('open');}
  });
  return links[0];
 }
 destroy(){this.open=false;this.destroyed=true;SignalingPeer.peers.delete(this.id);}
}

async function until(condition){
 const end=performance.now()+3500;
 while(!condition()){
  if(performance.now()>end)throw Error('Conexão de teste expirou.');
  await new Promise(resolve=>setTimeout(resolve,10));
 }
}

test('sala curta separa canais e retoma a mesma partida após queda do transporte',async()=>{
 const inputs=[],commands=[],states=[],effects=[],starts=[];
 const options={loader:async()=>SignalingPeer};
 const host=new ShortVersus({onInput:(_,i)=>inputs.push(i),onCommand:(_,i)=>commands.push(i)},options);
 const guest=new ShortVersus({onState:s=>states.push(s),onEffects:e=>effects.push(e),onStart:r=>starts.push(r)},options);
 try{
  host.heroes=guest.heroes=['risco','iris'];
  const code=await host.hostCode({hero:'risco',mode:'matamata'});
  assert.match(code,/^[A-Z0-9]{7}$/);
  await guest.joinCode(code,{hero:'iris'});
  await until(()=>guest.room.players.length===2);
  host.ready(true);guest.ready(true);
  await until(()=>host.room.players.every(p=>p.ready));
  host.start();
  await until(()=>starts.length===1);
  assert.equal(host.rtcFast.ordered,false);
  assert.equal(host.rtcFast.maxRetransmits,0);
  const send=guest.rtcFast.send;
  guest.rtcFast.send=()=>{};
  guest.sendInput({seq:1,moveZ:1,skill2:true});
  await until(()=>commands.length===1);
  assert.equal(inputs.length,0);
  guest.rtcFast.send=send;
  guest.sendInput({seq:2,moveZ:1,skill2:true});
  await until(()=>inputs.length===1);
  assert.equal(commands.length,1);
  host.broadcast({round:1,tick:1,score:[0,0],phase:'live',effects:[{id:1,kind:'shot'}]});
  await until(()=>effects.length===1&&states.length===1);
  const match=host.room.matchId;
  guest.conn.close();
  await until(()=>host.recovering&&guest.recovering);
  await until(()=>guest.connected&&host.connected);
  assert.equal(host.room.matchId,match);
  assert.equal(guest.room.matchId,match);
  assert.equal(starts.length,1);
  guest.sendInput({seq:3,moveZ:-1,pickup:true});
  await until(()=>inputs.length===2&&commands.length===2);
  assert.equal(inputs.at(-1).moveZ,-1);
 }finally{host.close();guest.close();}
});
