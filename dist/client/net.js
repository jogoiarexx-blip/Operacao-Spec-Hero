const STORAGE='limiar.room.v1.';
const STORE = {
  get(code) { try { return JSON.parse(sessionStorage.getItem(STORAGE+code)); } catch { return null; } },
  put(code, value) { try { sessionStorage.setItem(STORAGE+code,JSON.stringify(value)); } catch {} },
  remove(code) { try { sessionStorage.removeItem(STORAGE+code); } catch {} }
};
async function post(code, op, data, token, keepalive=false) {
  const path='/api/rooms'+(code?'/'+encodeURIComponent(code)+'/'+op:'');
  const headers={'Content-Type':'application/json'};
  if(token) headers.Authorization='Bearer '+token;
  const response=await fetch(path,{method:'POST',headers,body:JSON.stringify(data),keepalive,cache:'no-store',
    signal:AbortSignal.timeout(9000)});
  const result=await response.json().catch(()=>({}));
  if(!response.ok) {
    const err=new Error(result.error || 'O serviço de salas está indisponível.');
    err.status=response.status;
    throw err;
  }
  return result;
}
function canSend(channel) { return channel?.readyState==='open'; }
function send(channel, packet, maxQueue=160000) {
  if(!canSend(channel) || channel.bufferedAmount>maxQueue) return false;
  try { channel.send(JSON.stringify(packet)); return true; } catch { return false; }
}
const now=()=>performance.now();
function newLinkId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), n=>n.toString(16).padStart(2,'0')).join('');
}
export class RoomNet {
  constructor(callbacks={}) {
    this.callbacks=callbacks; this.id=''; this.code=''; this.isHost=false;
    this.room=null; this.token=''; this.iceServers=[];
    this.links=new Map(); this.earlyCandidates=new Map(); this.linkOrder=0;
    this.lost=new Map(); this.connectedPlayers=new Set(); this.routePendingSince=new Map();
    this.closed=false; this.cursor=0; this.matchId=null; this.resultId=null;
    this.tick=-1; this.tickAt=now(); this.round=0; this.inputSeq=0; this.ping=null; this.receivedPhase='';
    this.lastStatus=''; this.lastLobby=''; this.signalFailures=0;
  }
  emit(name,...args) { this.callbacks[name]?.(...args); }
  status(message) { if(message!==this.lastStatus) { this.lastStatus=message; this.emit('onStatus',message); } }
  request(op,data={}) { return post(this.code,op,data,this.token); }
  async create(profile) { this.checkBrowser(); return this.attach(await post('','',profile)); }
  async join(value,profile) {
    this.checkBrowser();
    const code=String(value).trim().toUpperCase();
    if(!/^[A-Z2-9]{6}$/.test(code)) throw new Error('Digite o código de seis caracteres.');
    const saved=STORE.get(code);
    if(saved) {
      try {return await this.attach({...await post(code,'resume',{},saved.token),token:saved.token});}
      catch(error) { if(error.status!==403 && error.status!==404) throw error; STORE.remove(code); }
    }
    return this.attach(await post(code,'join',profile));
  }
  checkBrowser() {
    if(typeof RTCPeerConnection!=='function') throw new Error('Este navegador precisa oferecer suporte a WebRTC para entrar na sala.');
  }
  attach(data) {
    this.code=data.room.code; this.id=data.id; this.token=data.token;
    this.isHost=this.id===data.room.host; this.iceServers=data.iceServers;
    this.connectedPlayers.add(this.id);
    STORE.put(this.code,{token:this.token});
    this.acceptRoom(data.room);
    this.timer=setTimeout(()=>this.poll(),0);
    return data.room;
  }
  acceptRoom(room) {
    if(this.closed || (this.room && this.room.version>room.version)) return;
    room={teamSize:2,mode:'ruptura',format:'standard',...room};
    this.room=room;
    const changing=room.matchId!==this.matchId;
    if(changing) {
      this.matchId=room.matchId; this.tick=-1; this.tickAt=now(); 
      this.inputSeq=0; this.round=0; this.receivedPhase=''; this.resultId=null;
      for(const link of this.links.values()) {link.lastInput=-1;link.phase='';link.needsFull=true;}
    }
    this.publishLobby();
    if(room.matchId && changing && !room.result) this.emit('onStart',room.players.map(p=>({...p})),room);
    if(room.result && this.resultId!==room.result.matchId) {
      this.resultId=room.result.matchId;
      this.emit('onResult',room.result);
      if(room.result.status==='aborted') this.status(room.result.reason);
    }
    if(room.closed && !this.endNotified) {
      this.endNotified=true;
      this.emit('onEnd',room.result?.reason || 'O anfitrião encerrou a sala.');
    }
  }
  publishLobby() {
    if(!this.room) return;
    const pings=Object.fromEntries([...this.links].filter(([,link])=>link.ping!=null).map(([id,l])=>[id,l.ping]));
    const networkReady=this.isHost ? this.room.players.every(p=>this.connectedPlayers.has(p.id)) :
      this.connectedPlayers.has(this.room.host);
    const data={...this.room, ping:this.ping, pings, networkReady};
    const key=JSON.stringify([data.teamSize,data.mode,data.format,data.players,data.matchId,data.closed,data.result,networkReady,Math.round((this.ping || 0)/20)]);
    if(key!==this.lastLobby) {this.lastLobby=key;this.emit('onLobby',data);}
  }
  async change(op,data={}) {
    const response=await this.request(op,data);
    this.acceptRoom(response.room); return response;
  }
  ready(flag) {return this.change('ready',{ready:!!flag});}
  chooseTeam(team) {return this.change('team',{team});}
  chooseHero(hero) {return this.change('hero',{hero});}
  async start() {
    if(this.isHost) {
      const count=this.room.format==='versus'?2:2*this.room.teamSize;
      if(this.room.players.length!==count) throw new Error('Aguarde a entrada de '+count+' jogadores.');
      if(!this.room.players.every(p=>this.connectedPlayers.has(p.id)))
        throw new Error('Aguarde a conexão de rede de todos os jogadores.');
    }
    return this.change('start');
  }
  async finish({score,reason}) {
    const response=await this.change('finish',{score,reason,matchId:this.matchId});
    return response.result;
  }
  async result(matchId=this.matchId) { return (await this.request('result',{matchId})).result; }
  rematch() {return this.change('rematch');}
  async poll() {
    if(this.closed || this.room.closed) return;
    try {
      const data=await this.request('poll',{after:this.cursor,matchId:this.matchId,tick:this.tick,tickAge:now()-this.tickAt});
      if(this.closed) return;
      if(data.priorResult && this.resultId!==data.priorResult.matchId) {
        this.resultId=data.priorResult.matchId;this.emit('onResult',data.priorResult);
      }
      this.acceptRoom(data.room);
      if(this.room.closed) return;
      if(this.signalFailures) {this.signalFailures=0;this.status('Serviço de sala reconectado.');}
      await this.syncLinks();
      for(const message of data.signals) {
        try {await this.handleSignal(message.from,message.signal);}
        catch {this.status('Reconectando o vínculo de jogo…');}
        this.cursor=Math.max(this.cursor,message.seq);
      }
      this.watchLinks();
    } catch(error) {
      if(this.closed) return;
      if([403,404,410].includes(error.status)) {
        this.endNotified=true; this.emit('onEnd',error.message); this.shutdown(); return;
      }
      this.signalFailures++; this.status('Reconectando ao serviço de salas…');
    }
    if(!this.closed && !this.room.closed) {
      const joining=[...this.links.values()].some(l=>!l.up) || (!this.isHost && !this.links.size);
      this.timer=setTimeout(()=>this.poll(),this.signalFailures?1600:joining?340:this.matchId?1400:900);
    }
  }
  async syncLinks() {
    if(!this.isHost) return;
    const guests=this.room.players.filter(p=>p.id!==this.id);
    for(const [id,link] of this.links) if(!guests.some(p=>p.id===id)) this.dispose(link);
    await Promise.all(guests.map(async peer=>{
      let link=this.links.get(peer.id);
      if(link && (link.generation!==peer.generation || (!link.up && now()-link.created>14500))) {
        this.markLost(link);
        this.dispose(link);link=null;
      }
      if(!link && (peer.connected || this.matchId))
        await this.offer(peer).catch(()=>this.status('Aguardando uma rota direta ou TURN…'));
    }));
  }
  async offer(peer) {
    const link=this.makeLink(peer.id,peer.generation,newLinkId());
    this.bindChannel(link,link.pc.createDataChannel('controle',{ordered:true}));
    this.bindChannel(link,link.pc.createDataChannel('estado',{ordered:false,maxRetransmits:0}));
    const offer=await link.pc.createOffer();
    await link.pc.setLocalDescription(offer);
    if(this.links.get(peer.id)===link) await this.signal(link,'offer',{sdp:offer.sdp});
  }
  makeLink(id,generation,key) {
    const pc=new RTCPeerConnection({iceServers:this.iceServers});
    if(!this.routePendingSince.has(id)) this.routePendingSince.set(id,now());
    const link={id,pc,key,generation,created:now(),up:false,needsFull:true,lastInput:-1,
      lastPing:0,lastMessage:now(),ping:null,phase:''};
    this.links.set(id,link);
    pc.ondatachannel=e=>this.bindChannel(link,e.channel);
    pc.onicecandidate=e=>{
      if(e.candidate && this.links.get(id)===link)
        this.signal(link,'candidate',{candidate:e.candidate.toJSON()}).catch(()=>{});
    };
    pc.onconnectionstatechange=()=>{
      if(this.links.get(id)!==link) return;
      if(pc.connectionState==='failed' || pc.connectionState==='closed') this.failLink(link);
      else if(pc.connectionState==='disconnected') link.unstableAt ||= now();
      else if(pc.connectionState==='connected') link.unstableAt=0;
    };
    return link;
  }
  signal(link,type,data={}) {
    return this.request('signal',{to:link.id,signal:{type,link:link.key,generation:link.generation,...data}});
  }
  async handleSignal(id,signal) {
    const peer=this.room.players.find(p=>p.id===id);
    const me=this.room.players.find(p=>p.id===this.id);
    if(!peer || !me || (!this.isHost && id!==this.room.host) || signal.generation!==(this.isHost?peer.generation:me.generation)) return;
    let link=this.links.get(id);
    if(signal.type==='offer' && !this.isHost) {
      if(link?.key===signal.link) return;
      if(link) {this.markLost(link);this.dispose(link);}
      link=this.makeLink(id,me.generation,signal.link);
      await link.pc.setRemoteDescription({type:'offer',sdp:signal.sdp});
      await this.flushCandidates(link);
      const answer=await link.pc.createAnswer(); await link.pc.setLocalDescription(answer);
      await this.signal(link,'answer',{sdp:answer.sdp});
    } else if(signal.type==='candidate') {
      if(!link || link.key!==signal.link || !link.pc.remoteDescription) {
        const queue=this.earlyCandidates.get(signal.link) || [];
        if(queue.length<40) queue.push(signal.candidate);
        this.earlyCandidates.set(signal.link,queue);
        if(this.earlyCandidates.size>12) this.earlyCandidates.delete(this.earlyCandidates.keys().next().value);
      } else await link.pc.addIceCandidate(signal.candidate).catch(()=>{});
    } else if(link && link.key===signal.link) {
      if(signal.type==='answer' && this.isHost && link.pc.signalingState==='have-local-offer') {
        await link.pc.setRemoteDescription({type:'answer',sdp:signal.sdp});
        await this.flushCandidates(link);
      } else if(signal.type==='retry' && this.isHost) {this.markLost(link);this.dispose(link);}
    }
  }
  async flushCandidates(link) {
    const pending=this.earlyCandidates.get(link.key) || [];
    this.earlyCandidates.delete(link.key);
    for(const candidate of pending) await link.pc.addIceCandidate(candidate).catch(()=>{});
  }
  bindChannel(link,channel) {
    if(channel.label!=='controle' && channel.label!=='estado') {channel.close();return;}
    const field=channel.label==='controle'?'control':'fast';link[field]=channel;
    channel.onmessage=e=>{
      if(this.closed || this.links.get(link.id)!==link || typeof e.data!=='string' || e.data.length>(this.isHost?8192:196608)) return;
      let message;
      try {message=JSON.parse(e.data);} catch {return;}
      if(message && typeof message==='object') this.receive(link,message,field);
    };
    channel.onclose=()=>{if(!this.closed && this.links.get(link.id)===link) this.failLink(link);};
    channel.onopen=()=>this.opened(link);
    this.opened(link);
  }
  opened(link) {
    if(this.closed || this.links.get(link.id)!==link || link.up || !canSend(link.control) || !canSend(link.fast)) return;
    link.up=true;link.lastMessage=now();this.connectedPlayers.add(link.id);
    this.routePendingSince.delete(link.id);
    const reconnect=this.lost.has(link.id);
    if(this.isHost && this.matchId && reconnect) {
      this.request('link',{peer:link.id,connected:true,generation:link.generation,order:++this.linkOrder}).then(response=>{
        if(this.closed || this.links.get(link.id)!==link) return;
        this.acceptRoom(response.room);this.lost.delete(link.id);
        this.emit('onRejoin',link.id);link.needsFull=true;
      }).catch(error=>this.status(error.message));
    } else this.lost.delete(link.id);
    this.status(this.isHost?'Vínculo de jogo conectado.':'Conectado ao anfitrião.');
    this.publishLobby();
  }
  receive(link,m,field) {
    link.lastMessage=now();
    if(m.t==='ping' && Number.isFinite(m.at)) {send(link.control,{t:'pong',at:m.at});return;}
    if(m.t==='pong' && Number.isFinite(m.at)) {
      link.ping=Math.max(0,Math.round(now()-m.at)); if(!this.isHost) this.ping=link.ping;
      return;
    }
    if(!this.matchId || m.match!==this.matchId) return;
    if(this.isHost) {
      if(m.t!=='input' || field!=='fast' || !Number.isSafeInteger(m.seq) || m.seq<=link.lastInput ||
        m.round!==this.round || !m.input || typeof m.input!=='object' || Array.isArray(m.input) || this.lost.has(link.id)) return;
      link.lastInput=m.seq;
      this.emit('onInput',link.id,m.input);
    } else if(m.t==='state' && m.state && Number.isSafeInteger(m.state.tick) && m.state.tick>this.tick) {
      this.tick=m.state.tick;this.tickAt=now();this.round=m.state.round;this.receivedPhase=m.state.phase;
      this.emit('onState',m.state);
    }
  }
  watchLinks() {
    for(const [id,since] of this.routePendingSince) {
      if(!this.room.players.some(p=>p.id===id)) this.routePendingSince.delete(id);
      else if(now()-since>=12000) this.status('Sem rota WebRTC. Verifique a conexão dos jogadores e a configuração TURN do servidor.');
    }
    for(const link of this.links.values()) {
      if(!link.up) continue;
      const stalled=!this.isHost && this.matchId && !this.room.result && this.receivedPhase!=='finished' &&
        now()-Math.max(this.tickAt,link.created)>8000;
      if(stalled || (link.unstableAt && now()-link.unstableAt>2200) || now()-link.lastMessage>8500) {
        this.failLink(link);continue;
      }
      if(now()-link.lastPing>1800) {link.lastPing=now();send(link.control,{t:'ping',at:link.lastPing});}
    }
  }
  markLost(link) {
    const wasUp=this.connectedPlayers.delete(link.id);
    if(wasUp && !this.matchId) this.publishLobby();
    if(!wasUp || !this.matchId || this.lost.has(link.id)) return;
    this.lost.set(link.id,now());
    if(this.isHost) {
      this.emit('onDisconnect',link.id);
      this.request('link',{peer:link.id,connected:false,generation:link.generation,order:++this.linkOrder}).catch(()=>{});
    } else this.status('Reconectando ao anfitrião…');
  }
  failLink(link) {
    this.markLost(link);
    if(!this.isHost) this.signal(link,'retry').catch(()=>{});
    this.dispose(link);
  }
  dispose(link) {
    this.links.delete(link.id);this.connectedPlayers.delete(link.id);
    link.pc.onconnectionstatechange=link.pc.ondatachannel=link.pc.onicecandidate=null;
    if(link.control) link.control.onclose=null;
    if(link.fast) link.fast.onclose=null;
    link.pc.close();
  }
  sendInput(input) {
    if(this.isHost || !this.matchId || !this.room) return;
    const link=this.links.get(this.room.host);
    if(link?.up) send(link.fast,{t:'input',match:this.matchId,round:this.round,seq:++this.inputSeq,input},32000);
  }
  broadcast(stateOrFunction) {
    if(!this.isHost || !this.matchId) return;
    const byTeam=new Map();
    for(const peer of this.room.players) {
      if(peer.id===this.id) continue;
      let state=byTeam.get(peer.team);
      if(!state) {
        state=typeof stateOrFunction==='function'?stateOrFunction(peer.team):stateOrFunction;
        if(!state) continue;
        byTeam.set(peer.team,state);
      }
      if(this.tick!==state.tick) {this.tick=state.tick;this.tickAt=now();}
      this.round=state.round;
      const link=this.links.get(peer.id); if(!link?.up || this.lost.has(peer.id)) continue;
      const packet={t:'state',match:this.matchId,state};
      const phase=[state.round,state.phase,state.score].join('|');
      if(link.needsFull || link.phase!==phase) {
        if(send(link.control,packet)) {link.phase=phase;link.needsFull=false;}
      } else send(link.fast,packet,48000);
    }
  }
  shutdown() {
    this.closed=true;clearTimeout(this.timer);
    for(const link of Array.from(this.links.values())) this.dispose(link);
  }
  close() {
    if(!this.closed && this.code) {
      post(this.code,'leave',{},this.token,true).catch(()=>{});STORE.remove(this.code);
    }
    this.shutdown();
  }
}
