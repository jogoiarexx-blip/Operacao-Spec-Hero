import { DirectVersus } from './direct-versus.js?v=cp09';
// Optional signaling only: PeerJS Cloud connects the browsers; game packets travel via WebRTC.
const ALPHABET='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const PREFIX='spec-hero-v3-';
export function shortCode(){let s='';while(s.length<7){for(const n of crypto.getRandomValues(new Uint8Array(12))){if(n<252&&s.length<7)s+=ALPHABET[n%36];}}return s;}
export function normalizeCode(raw){const code=String(raw||'').trim().toUpperCase();if(!/^[A-Z0-9]{7}$/.test(code))throw Error('Digite os 7 caracteres do código da sala.');return code;}
let loading;
export function loadPeer(){
 if(globalThis.Peer)return Promise.resolve(globalThis.Peer);
 if(!loading)loading=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js';script.async=true;
  const timer=setTimeout(()=>finish(Error('Serviço de sinalização indisponível. Use o convite manual.')),12000);
  function finish(err){clearTimeout(timer);script.onload=script.onerror=null;if(err){script.remove();reject(err);}else resolve(globalThis.Peer);}
  script.onload=()=>finish(globalThis.Peer?null:Error('Biblioteca P2P indisponível.'));script.onerror=()=>finish(Error('Não foi possível carregar a sinalização pública.'));document.head.append(script);
 }).catch(e=>{loading=null;throw e;});
 return loading;
}
export class ShortVersus extends DirectVersus{
 constructor(cb={}, {loader=loadPeer}={}){super(cb);this.short=true;this.loader=loader;}
 async register(id){
  const Peer=await this.loader();if(this.closed)throw Error('Conexão cancelada.');
  const peer=new Peer(id,{secure:true});
  this.peer=peer;
  await new Promise((resolve,reject)=>{
   let done=false;const finish=e=>{if(done)return;done=true;clearTimeout(timer);if(e)reject(e);else resolve();};
   const timer=setTimeout(()=>finish(Error('A sinalização não respondeu.')),12000);
   peer.on('open',()=>finish());
   peer.on('error',err=>{if(!done)finish(err);else if(this.recovering)return;
    else if(!this.closed&&!this.connected)this.fail(err.type==='peer-unavailable'?'Sala não encontrada ou fechada.':'Falha ao conectar à sala.');else if(!this.closed)this.cb.onStatus?.('Sinalização indisponível; a conexão direta pode continuar.');});
   peer.on('disconnected',()=>{if(!this.closed&&!peer.destroyed){try{peer.reconnect();}catch{}}
    if(!this.closed&&!this.connected&&!this.recovering)this.cb.onStatus?.('Tentando recuperar a sinalização…');});
   peer.on('connection',conn=>{if(this.closed||!this.isHost||this.conn||conn.label!=='spec-hero-room-v3'||(this.remotePeer&&conn.peer!==this.remotePeer)){conn.close();return;}this.bindConnection(conn);});
  }).catch(e=>{peer.destroy();if(this.peer===peer)this.peer=null;throw e;});
 }
 async hostCode(settings){
  for(let tries=0;tries<4;tries++){
   const code=shortCode();this.initRoom(true,settings,code);
   try{await this.register(PREFIX+code);return code;}catch(e){if(e.type!=='unavailable-id'||this.closed)throw e;}
  }
  throw Error('Não foi possível reservar um código. Tente novamente.');
 }
 async joinCode(raw,settings){
  const code=normalizeCode(raw);this.initRoom(false,settings,code);
  await this.register(PREFIX+'guest-'+crypto.randomUUID());
  if(this.closed)throw Error('Conexão cancelada.');
  if(!this.connectGuest())throw Error('Não foi possível conectar.');
 }
 connectGuest(){
  if(!this.peer?.open||this.conn)return false;
  const conn=this.peer.connect(PREFIX+this.code,{label:'spec-hero-room-v3',reliable:true,serialization:'binary'});
  if(!conn)return false;
  this.bindConnection(conn);return true;
 }
 bindConnection(conn){
  this.conn=conn;
  const timeout=setTimeout(()=>{
   if(this.conn!==conn||this.closed||this.connected)return;
   if(this.recovering){this.releaseConnection();return;}
   if(this.isHost){this.releaseConnection();this.cb.onStatus?.('Tentativa expirada. Sala ainda aberta.');}
   else this.fail('Sala não respondeu ou está cheia.');
  },this.recovering?4200:20000);
  this.connectionTimer=timeout;
  const valid=()=>!this.closed&&this.conn===conn;
  const receive=(packet,channel)=>{
   if(!valid()||typeof packet!=='string'||packet.length>160000)return;
   try{this.receive(JSON.parse(packet),channel);}catch{}
  };
  const opened=()=>{
   if(!valid()||this.connected)return;
   const recovered=this.recovering;
   clearTimeout(timeout);clearInterval(this.reconnectTimer);
   this.remotePeer=conn.peer;this.recovering=false;
   // A negotiated channel shares the established SCTP association with PeerJS control.
   try{
    this.rtcFast=conn.peerConnection?.createDataChannel('spec-hero-fast',{negotiated:true,id:9,ordered:false,maxRetransmits:0});
    if(this.rtcFast)this.rtcFast.onmessage=e=>receive(e.data,'fast');
   }catch{this.rtcFast=null;}
   this.control=this.fast={readyState:'open'};
   this.phase='';
   if(recovered){this.lastBuy=0;this.sent={};}
   this.opened();
   if(recovered)this.cb.onStatus?.('Conexão recuperada. A partida continua.');
  };
  conn.on('open',opened);
  conn.on('data',packet=>{
   if(!valid()||typeof packet!=='string'||packet.length>160000)return;
   try{const frame=JSON.parse(packet);if(frame.channel==='control'||frame.channel==='fast')this.receive(frame.message,frame.channel);}catch{}
  });
  const lost=()=>{
   if(!valid())return;
   if(!this.connected&&this.isHost&&!this.remotePeer){
    this.releaseConnection();this.cb.onStatus?.('Aguardando outro jogador.');return;
   }
   this.transportLost('Conexão interrompida.');
  };
  conn.on('close',lost);conn.on('error',lost);if(conn.open)opened();
 }
 releaseConnection(){
  clearTimeout(this.connectionTimer);
  const conn=this.conn;this.conn=null;
  this.rtcFast?.close();this.rtcFast=null;
  conn?.close();
 }
 transportLost(reason){
  if(this.closed)return;
  this.connected=false;this.setUnstable(true);
  this.releaseConnection();
  if(this.recovering)return;
  if(!this.remotePeer){this.fail(reason);return;}
  this.recovering=true;
  const until=performance.now()+26000;
  this.cb.onStatus?.('Reconectando à mesma sala…');
  const attempt=()=>{
   if(this.closed||!this.recovering)return;
   if(performance.now()>until){this.fail('Reconexão expirou. Abra uma nova sala.');return;}
   if(this.peer?.disconnected&&!this.peer.destroyed)try{this.peer.reconnect();}catch{}
   if(!this.isHost)try{this.connectGuest();}catch{}
  };
  this.reconnectTimer=setInterval(attempt,1250);
 }
 send(channel,message){
  const c=this.conn;if(this.closed||!c?.open)return false;
  if(channel==='fast'){
   if(this.rtcFast?.readyState==='open'){
    if(this.rtcFast.bufferedAmount>32000)return false;
    try{this.rtcFast.send(JSON.stringify(message));return true;}catch{return false;}
   }
   if((c.dataChannel?.bufferedAmount||0)>32000||(c.bufferSize||0)>2)return false;
  }
  try{c.send(JSON.stringify({channel,message}));return true;}catch{return false;}
 }

 close(){
  if(this.closed)return;this.closed=true;this.connected=false;clearInterval(this.heartbeat);clearInterval(this.reconnectTimer);
  this.releaseConnection();this.peer?.destroy();this.peer=null;
 }
}
