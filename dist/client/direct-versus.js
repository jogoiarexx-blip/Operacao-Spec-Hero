// Serverless, two-human training room. SDP is exchanged out of band.
// The host remains authoritative for all six players, including the four bots.
const MODES=['ruptura','controle','extracao'];
const VERSION=1, MAX_CODE=120000;
const encode=v=>btoa(unescape(encodeURIComponent(JSON.stringify(v))));
function decode(raw,type){
 const value=String(raw).trim();
 if(value.length>MAX_CODE)throw Error('Código muito longo.');
 let data;try{data=JSON.parse(decodeURIComponent(escape(atob(value))));}catch{throw Error('Código inválido. Copie o texto completo.');}
 if(data?.v!==VERSION||data.type!==type||typeof data.sdp!=='string'||data.sdp.length>90000||!/^v=0/.test(data.sdp)||typeof data.room!=='string'||!/^[-a-zA-Z0-9]{8,64}$/.test(data.room))throw Error('Convite incompatível.');
 return data;
}
const profileId=id=>typeof id==='string'&&/^[-a-zA-Z0-9]{8,64}$/.test(id)?id:null;
const player=(id,team,name,hero,identity)=>({id,team,name:String(name||'Operador').slice(0,18),hero,profileId:profileId(identity),ready:false});
export class DirectVersus {
 constructor(callbacks={}, {peerFactory=()=>new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]})}={}){
  this.cb=callbacks;this.peerFactory=peerFactory;this.closed=false;this.isHost=false;this.direct=true;this.seq=0;this.lastInput=0;this.tick=-1;this.round=1;
 }
 initRoom(host,settings,roomId){
  this.isHost=host;this.id=host?'host':'guest';this.code=roomId||crypto.randomUUID().replaceAll('-','');
  this.room={code:this.code,host:'host',format:'versus',teamSize:3,mode:MODES.includes(settings.mode)?settings.mode:'ruptura',players:[player(this.id,host?0:1,settings.name,settings.hero,settings.profileId)],matchId:null,closed:false,result:null};
 }
 init(host,settings,roomId){
  this.initRoom(host,settings,roomId);
  this.pc=this.peerFactory();
  this.pc.ondatachannel=e=>{if(['control','fast'].includes(e.channel.label))this.attach(e.channel);else e.channel.close();};
  this.pc.onconnectionstatechange=()=>{
   if(this.closed)return;
   if(['failed','closed'].includes(this.pc.connectionState))this.fail('Conexão P2P encerrada. Crie um novo convite.');
   else if(this.pc.connectionState==='disconnected')this.cb.onStatus?.('Conexão instável. Aguardando retorno…');
  };
  if(host){this.attach(this.pc.createDataChannel('control'));this.attach(this.pc.createDataChannel('fast',{ordered:false,maxRetransmits:0}));}
 }
 attach(channel){
  this[channel.label]=channel;
  channel.onopen=()=>this.opened();
  channel.onmessage=e=>{if(this.closed||typeof e.data!=='string'||e.data.length>160000)return;try{this.receive(JSON.parse(e.data),channel.label);}catch{}};
  channel.onclose=()=>{if(!this.closed)this.fail('O outro jogador desconectou.');};
 }
 opened(){
  if(this.closed||this.connected||this.control?.readyState!=='open'||this.fast?.readyState!=='open')return;
  this.connected=true;
  this.lastPong=performance.now();this.heartbeat=setInterval(()=>{if(this.closed)return;if(performance.now()-this.lastPong>25000){this.fail('Conexão P2P perdida. Gere um novo convite.');return;}this.send('control',{t:'ping',at:performance.now()});},5000);
  if(!this.isHost)this.send('control',{t:'hello',player:this.room.players[0]});
  else if(this.room.players.length===2)this.publish();
  this.cb.onStatus?.('Conexão direta estabelecida.');
 }
 send(channel,value){
  const c=this[channel];if(this.closed||c?.readyState!=='open'||c.bufferedAmount>256000)return false;
  try{c.send(JSON.stringify(value));return true;}catch{return false;}
 }
 async gather(desc){
  await this.pc.setLocalDescription(desc);
  if(this.pc.iceGatheringState!=='complete')await new Promise(resolve=>{
   const done=()=>{clearTimeout(timer);this.pc.removeEventListener('icegatheringstatechange',check);resolve();};
   const check=()=>{if(this.pc.iceGatheringState==='complete')done();};
   const timer=setTimeout(done,12000);this.pc.addEventListener('icegatheringstatechange',check);check();
  });
  if(this.closed)throw Error('Convite cancelado.');
  const sdp=this.pc.localDescription?.sdp;if(!sdp||!sdp.includes('a=candidate:'))throw Error('Nenhuma rota WebRTC encontrada.');
  return encode({v:VERSION,type:desc.type,room:this.code,mode:this.room.mode,sdp});
 }
 async offer(settings){this.init(true,settings);return this.gather(await this.pc.createOffer());}
 async answer(code,settings){
  if(this.pc)throw Error('Já existe uma tentativa de conexão. Feche e receba o convite novamente.');
  const data=decode(code,'offer');this.init(false,{...settings,mode:data.mode},data.room);
  await this.pc.setRemoteDescription({type:'offer',sdp:data.sdp});return this.gather(await this.pc.createAnswer());
 }
 async accept(code){
  if(!this.isHost||!this.pc||this.pc.signalingState!=='have-local-offer')throw Error('Nenhum convite pendente.');
  const data=decode(code,'answer');if(data.room!==this.code)throw Error('Resposta de outro convite.');
  await this.pc.setRemoteDescription({type:'answer',sdp:data.sdp});
 }
 publish(){if(this.closed)return;this.room.networkReady=!!this.connected;this.room.ping=this.ping??null;this.send('control',{t:'room',room:this.room});this.cb.onLobby?.({...this.room});}
 receive(m,channel){
  if(!m||typeof m!=='object')return;
  if(channel==='control'&&m.t==='ping'&&Number.isFinite(m.at)){this.send('control',{t:'pong',at:m.at});return;}
  if(channel==='control'&&m.t==='pong'&&Number.isFinite(m.at)){this.lastPong=performance.now();this.ping=Math.max(0,Math.round(this.lastPong-m.at));return;}
  if(this.isHost){
   if(channel==='control'&&m.t==='hello'&&!this.room.matchId&&this.room.players.length===1){
    const p=m.player;if(!p||typeof p.hero!=='string'||!this.heroes?.includes(p.hero))return;
    this.room.players.push(player('guest',1,p.name,p.hero,p.profileId));this.publish();return;
   }
   if(channel==='control'&&m.t==='choice'&&!this.room.matchId){
    const p=this.room.players.find(p=>p.id==='guest');if(!p)return;
    if(typeof m.ready==='boolean')p.ready=m.ready;
    if(!p.ready&&this.heroes?.includes(m.hero))p.hero=m.hero;
    this.publish();return;
   }
   if(channel==='fast'&&m.t==='input'&&this.room.matchId&&this.room.matchId===m.match&&m.round===this.round&&Number.isSafeInteger(m.seq)&&m.seq>this.lastInput&&m.input&&typeof m.input==='object'&&!Array.isArray(m.input)){
    this.lastInput=m.seq;this.cb.onInput?.('guest',m.input);
   }
  }else{
   if(channel==='control'&&m.t==='room'&&m.room?.code===this.code&&m.room.format==='versus'&&m.room.teamSize===3&&MODES.includes(m.room.mode)&&Array.isArray(m.room.players)&&m.room.players.length===2){
    const old=this.room.matchId,oldResult=this.room.result;this.room=m.room;
    if(this.room.matchId&&old!==this.room.matchId){this.tick=-1;this.round=1;this.seq=0;this.cb.onStart?.(this.room.players);}
    if(this.room.result&&!oldResult)this.cb.onResult?.(this.room.result);
    else if(!this.room.matchId)this.cb.onLobby?.({...this.room});
   }
   if(m.t==='state'&&this.room.matchId&&m.match===this.room.matchId&&Number.isSafeInteger(m.state?.tick)&&m.state.tick>this.tick){
    this.tick=m.state.tick;this.round=m.state.round;this.cb.onState?.(m.state);
   }
  }
 }
 chooseHero(hero){if(!this.heroes?.includes(hero))return;const p=this.room.players.find(p=>p.id===this.id);if(!p||p.ready||this.room.matchId)return;if(this.isHost){p.hero=hero;this.publish();}else this.send('control',{t:'choice',hero});}
 ready(ready){const p=this.room.players.find(p=>p.id===this.id);if(!p||this.room.matchId)return;if(this.isHost){p.ready=!!ready;this.publish();}else this.send('control',{t:'choice',ready:!!ready});}
 start(){
  if(!this.isHost||!this.connected||this.room.matchId||this.room.players.length!==2||!this.room.players.every(p=>p.ready))throw Error('Os dois jogadores precisam confirmar.');
  this.room.matchId=crypto.randomUUID();this.room.result=null;this.round=1;this.lastInput=0;this.tick=-1;this.phase='';
  this.publish();this.cb.onStart?.(this.room.players);
 }
 sendInput(input){if(!this.isHost&&this.room.matchId)this.send('fast',{t:'input',match:this.room.matchId,round:this.round,seq:++this.seq,input});}
 broadcast(getState){if(!this.isHost||!this.room.matchId)return;const s=typeof getState==='function'?getState(1):getState;if(!s)return;this.round=s.round;const phase=[s.round,s.phase,s.score].join('|');const channel=this.phase!==phase?'control':'fast';if(this.send(channel,{t:'state',match:this.room.matchId,state:s}))this.phase=phase;}
 async finish(result){if(!this.isHost||!this.room.matchId||this.room.result)return;this.room.result={...result,matchId:this.room.matchId};this.publish();this.cb.onResult?.(this.room.result);}
 rematch(){if(!this.isHost||!this.room.result)return;this.room.matchId=null;this.room.result=null;for(const p of this.room.players)p.ready=false;this.publish();}
 fail(reason){if(this.closed)return;this.close();this.cb.onEnd?.(reason);}
 close(){if(this.closed)return;this.closed=true;this.connected=false;clearInterval(this.heartbeat);for(const c of [this.control,this.fast]){if(c){c.onclose=null;c.close();}}if(this.pc){this.pc.onconnectionstatechange=null;this.pc.close();}}
}
