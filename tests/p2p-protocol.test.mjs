import assert from 'node:assert/strict';
import {test} from 'node:test';
import {cleanInput,reliableEdges,InputRate,PacketMeter} from '../dist/client/p2p-protocol.js';
import {createMatch,publicState,predictWalk,step} from '../dist/client/sim.js';
import {readSocial,saveSocial,rememberOpponent,toggleFriend,inviteLink,unpackInvite} from '../dist/client/p2p-social.js';

test('o anfitrião aceita só intenções compatíveis e limita o fluxo de mensagens',()=>{
 assert.deepEqual(cleanInput({seq:4,x:50,hp:9999,fire:true,aim:1,moveX:9,pitch:Infinity,skill1:true,slot:6,
  buy:{round:3,seq:1,id:'heavy'}},2),{seq:4,moveX:1,fire:true,skill1:true});
 assert.deepEqual(cleanInput({moveZ:-7,skill1:true,fire:true},1,{commands:false}),{moveZ:-1,fire:true});
 const limiter=new InputRate();
 for(let i=0;i<40;i++)assert.equal(limiter.accept(10),true);
 assert.equal(limiter.accept(10),false);
 assert.equal(limiter.accept(40),true);
});

test('comandos discretos seguem uma vez e a perda rejeita sequências antigas',()=>{
 const buy={round:1,seq:7,id:'arc'};
 const edge={jump:true,slot:2,fire:true,buy};
 assert.deepEqual(reliableEdges(edge,{},0),{jump:true,slot:2,buy});
 assert.deepEqual(reliableEdges(edge,edge,7),{});
 const meter=new PacketMeter();
 for(const seq of [1,2,4,5,7,8])assert.equal(meter.accept(seq),true);
 assert.equal(meter.accept(6),false);
 assert.ok(meter.loss>0);
 meter.reset();
 assert.equal(meter.loss,null);
});

test('predição tem colisão e preserva o estado usado pelo anfitrião',()=>{
 const s=createMatch([{id:'a',team:0,hero:'risco'},{id:'b',team:1,hero:'iris'}]);
 step(s,{},s.timeLeft);
 const visible=publicState(s,0),source=visible.players[0];
 Object.assign(source,{x:-6.2,z:12.0,y:0});
 let p=source;
 for(let i=0;i<25;i++)p=predictWalk(visible,p,{yaw:0,moveZ:1},1/30);
 assert.ok(p.z>=11.3&&p.z<source.z);
 assert.equal(source.z,12);
 assert.equal(source.hp,p.hp);
});

test('lista de amigos sobrevive a releitura local e o convite recupera o código',()=>{
 let raw=null;
 const storage={getItem:()=>raw,setItem:(_key,value)=>{raw=value;}};
 const data=rememberOpponent(readSocial(storage),{profileId:'opponent-123',name:'Aliado'},'matamata');
 const saved=toggleFriend(data,'opponent-123');
 saveSocial(saved,storage);
 assert.deepEqual(readSocial(storage).friends,[{id:'opponent-123',name:'Aliado'}]);
 assert.deepEqual(toggleFriend(readSocial(storage),'opponent-123').friends,[]);
 assert.equal(unpackInvite(inviteLink('KXP618Q','code','https://example.invalid/play/?foo=bar'),'code'),'KXP618Q');
});
