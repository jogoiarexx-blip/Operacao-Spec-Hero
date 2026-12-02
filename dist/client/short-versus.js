import { DirectVersus } from './direct-versus.js?v=3';
// Optional signaling only: PeerJS Cloud connects the browsers; game packets travel via WebRTC.
const ALPHABET='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const PREFIX='spec-hero-v2-';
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
  const peer=new Peer(id,{secure:true,config:{iceServers:[{urls:'stun:stun.l.google.com:19302'}]}});
  this.peer=peer;
  await new Promise((resolve,reject)=>{
   let done=false;const finish=e=>{if(done)return;done=true;clearTimeout(timer);if(e)reject(e);else resolve();};
   const timer=setTimeout(()=>finish(Error('A sinalização não respondeu.')),12000);
   peer.on('open',()=>finish());
   peer.on('error',err=>{if(!done)finish(err);else if(!this.closed&&!this.connected)this.fail(err.type==='peer-unavailable'?'Sala não encontrada ou fechada.':'Falha ao conectar à sala.');else if(!this.closed)this.cb.onStatus?.('Sinalização indisponível; a conexão direta pode continuar.');});
   peer.on('disconnected',()=>{if(!this.closed&&!this.connected)this.fail('Sinalização desconectada. Abra uma nova sala.');});
   peer.on('connection',conn=>{if(this.closed||!this.isHost||this.conn||conn.label!=='spec-hero-room-v2'){conn.close();return;}this.bindConnection(conn);});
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
  const conn=this.peer.connect(PREFIX+code,{label:'spec-hero-room-v2',reliable:true,serialization:'binary'});
  if(!conn)throw Error('Não foi possível conectar.');this.bindConnection(conn);
 }
 bindConnection(conn){
  this.conn=conn;
  const timeout=setTimeout(()=>{if(this.conn!==conn||this.closed||this.connected)return;if(this.isHost){this.conn=null;conn.close();this.cb.onStatus?.('Tentativa expirada. Sala ainda aberta.');}else this.fail('Sala não respondeu ou está cheia.');},20000);
  this.connectionTimer=timeout;
  const opened=()=>{if(this.closed||this.conn!==conn||this.connected)return;clearTimeout(timeout);this.control=this.fast={readyState:'open'};this.opened();};
  conn.on('open',opened);
  conn.on('data',packet=>{if(this.closed||this.conn!==conn||typeof packet!=='string'||packet.length>160000)return;try{const data=JSON.parse(packet);if(['control','fast'].includes(data.channel))this.receive(data.message,data.channel);}catch{}});
  const lost=()=>{clearTimeout(timeout);if(this.closed||this.conn!==conn)return;if(this.isHost&&!this.connected){this.conn=null;this.cb.onStatus?.('Aguardando outro jogador.');}else this.fail('O outro jogador saiu da sala.');};
  conn.on('close',lost);conn.on('error',lost);if(conn.open)opened();
 }
 send(channel,message){
  const c=this.conn;if(this.closed||!c?.open)return false;
  // Drop stale game snapshots under pressure; preserve control messages.
  if(channel==='fast'&&((c.dataChannel?.bufferedAmount||0)>96000||(c.bufferSize||0)>2))return false;
  try{c.send(JSON.stringify({channel,message}));return true;}catch{return false;}
 }
 close(){
  if(this.closed)return;this.closed=true;this.connected=false;clearTimeout(this.connectionTimer);clearInterval(this.heartbeat);
  this.conn?.close();this.peer?.destroy();this.conn=null;this.peer=null;
 }
}
