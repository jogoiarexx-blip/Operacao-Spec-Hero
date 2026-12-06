// Room membership is updated using one versioned write. The same compare-and-swap
// arbitrates reservations, starting a match, and its first terminal decision.
const HEROES = ['risco', 'duna', 'iris', 'nexo'];
const SCORE_LIMITS = {ruptura:4, controle:120, extracao:3, matamata:30};
// Slots in the room are humans only; the host simulation creates the bots.
function humanSlots(room){return room.format==='versus'?1:room.teamSize;}
function validRoomFormat(format,teamSize){return (format==='standard'&&(teamSize===2||teamSize===3))||(format==='versus'&&teamSize===3);}
function balancedHumans(room){return [0,1].every(team=>room.players.filter(p=>p.team===team).length===humanSlots(room))&&room.players.length===2*humanSlots(room);}
const ROOM_TTL = 2 * 60 * 60 * 1000;
const RESERVATION = 30_000;
const HOST_TIMEOUT = 10_000;
const SIGNAL_TTL = 90_000;
const STUN = { urls: 'stun:stun.cloudflare.com:3478' };

class RoomError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function requireThat(value, status, message) {
  if (!value) throw new RoomError(status, message);
}
function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}
function cleanName(name) {
  return String(name ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 24) || 'Visitante';
}
function randomCode() {
  const symbols = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), n => symbols[n % 32]).join('');
}
async function tokenHash(token) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
}
async function iceServers(env, id) {
  const urls = String(env.TURN_URLS || '').split(',').map(s => s.trim()).filter(s => /^turns?:[^\s]+$/.test(s));
  if (!env.TURN_SECRET || !urls.length) return [STUN];
  const username = Math.floor(Date.now() / 1000 + 3600) + ':' + id;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(env.TURN_SECRET), {name:'HMAC', hash:'SHA-1'}, false, ['sign']);
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(username)));
  return [STUN, {urls, username, credential:btoa(String.fromCharCode(...digest))}];
}
function member(id, key, name, hero, team, now) {
  return {id, key, name:cleanName(name), hero, team, ready:false, seen:now, generation:1,
    tick:-1, lastAdvance:now, reportedAt:0, disconnectedAt:0, expired:false};
}
function publicRoom(room, now) {
  return {code:room.code, host:room.host, started:!!room.match, matchId:room.match?.id || null,
    teamSize:room.teamSize, mode:room.mode, format:room.format??'standard',
    result:room.match?.result || null, closed:!!room.closed, version:room.version,
    players:room.players.map(p => ({id:p.id, name:p.name, team:p.team, hero:p.hero, ready:p.ready,
      connected:!p.expired && !p.disconnectedAt && now-p.seen < HOST_TIMEOUT, generation:p.generation}))};
}
function active(room) { return room.match && !room.match.result; }
function settle(room, score, reason, now, status) {
  if (!room.match.result) {
    room.match.result = {matchId:room.match.id, score, reason, status, confirmedAt:now};
    room.history[room.match.id] = room.match.result;
    if (status === 'aborted') room.closed = true;
  }
  return room.match.result;
}
function maintain(room, now) {
  const host = room.players.find(p => p.id === room.host);
  if (!active(room)) {
    if (!room.match && now-host.seen >= RESERVATION) room.closed = true;
    if (!room.match) room.players = room.players.filter(p => p === host || now-p.seen < RESERVATION);
  } else {
    for (const p of room.players) {
      if (p.id !== room.host && p.disconnectedAt && now-p.disconnectedAt >= RESERVATION) p.expired = true;
    }
    const guests = room.players.filter(p => p.id !== room.host && !p.expired);
    const reporting = guests.filter(p => now-p.seen < HOST_TIMEOUT);
    // Service outages can make every stored heartbeat stale simultaneously.
    // Only decide on fresh reports; the poll applies the reporter's tick first.
    const stalled = reporting.length && reporting.every(p => p.reportedAt >= room.match.start &&
      now-p.reportedAt < HOST_TIMEOUT && now-p.lastAdvance >= HOST_TIMEOUT);
    if (now-(room.match.recoveredAt || room.match.start) >= HOST_TIMEOUT && stalled)
      settle(room, null, 'Conexão com o anfitrião perdida.', now, 'aborted');
  }
  for (const [id, decision] of Object.entries(room.history)) {
    if (id !== room.match?.id && now-decision.confirmedAt > 600_000) delete room.history[id];
  }
}
function updateReport(room, p, body, now) {
  if (!active(room) || body.matchId !== room.match.id || !Number.isSafeInteger(body.tick)) return;
  if (body.tick > p.tick) {
    p.tick = body.tick;
    const delay = Number.isFinite(body.tickAge) ? Math.min(RESERVATION, Math.max(0, body.tickAge)) : 0;
    p.lastAdvance = now-delay;
  }
  p.reportedAt = now;
}
function chooseFreeHero(room, team, preferred, self) {
  const free = HEROES.filter(hero => !room.players.some(p => p.id !== self && p.team === team && p.hero === hero));
  return free.includes(preferred) ? preferred : free[0];
}
async function load(db, code) {
  const row = await db.prepare('SELECT version,payload FROM limiar_rooms WHERE code=? AND expires>?').bind(code, Date.now()).first();
  requireThat(row, 404, 'Sala inexistente ou encerrada.');
  const room = JSON.parse(row.payload);
  // Rooms saved by the original 2v2 service predate the format fields.
  room.teamSize ??= 2;
  room.mode ??= 'ruptura';
  room.format ??= 'standard';
  room.version = row.version;
  return room;
}
async function mutate(db, code, fn) {
  for (let retry=0; retry<10; retry++) {
    const room = await load(db, code);
    const oldVersion = room.version++;
    const now = Date.now();
    const result = fn(room, now);
    const write = await db.prepare('UPDATE limiar_rooms SET version=?,expires=?,payload=? WHERE code=? AND version=?')
      .bind(room.version, now+ROOM_TTL, JSON.stringify(room), code, oldVersion).run();
    if (write.meta.changes === 1) return {room:publicRoom(room, now), ...result};
  }
  throw new RoomError(409, 'A sala está sendo atualizada. Tente novamente.');
}
function authenticate(room, key) {
  const player = room.players.find(p => p.key === key);
  requireThat(player, 403, 'Credencial de reconexão inválida.');
  return player;
}
function assertHost(room, p) {
  requireThat(room.host === p.id, 403, 'Apenas o anfitrião pode fazer isso.');
}
async function create(db, body, env) {
  const {format='standard',mode='ruptura',teamSize=format==='versus'?3:2}=body;
  requireThat(validRoomFormat(format,teamSize),400,'Formato inválido. O Treino Versus exige 3v3.');
  requireThat(typeof mode==='string' && Object.hasOwn(SCORE_LIMITS,mode),400,'Modo de jogo inválido.');
  const id = crypto.randomUUID(), token = crypto.randomUUID()+crypto.randomUUID();
  const key = await tokenHash(token), now = Date.now();
  await db.prepare('DELETE FROM limiar_rooms WHERE expires<?').bind(now).run();
  await db.prepare('DELETE FROM limiar_signals WHERE created<?').bind(now-SIGNAL_TTL).run();
  for (let i=0; i<5; i++) {
    const code = randomCode();
    const p = member(id,key,body.name,HEROES.includes(body.hero)?body.hero:'risco',0,now);
    const room = {code,host:id,teamSize,mode,format,players:[p],version:1,match:null,history:{},closed:false};
    const write = await db.prepare('INSERT OR IGNORE INTO limiar_rooms (code,version,expires,payload) VALUES(?,?,?,?)')
      .bind(code,1,now+ROOM_TTL,JSON.stringify(room)).run();
    if (write.meta.changes) return {id,token,room:publicRoom(room,now),iceServers:await iceServers(env,id)};
  }
  throw new RoomError(503,'Não foi possível abrir a sala. Tente novamente.');
}
async function join(db, code, body, env) {
  const id=crypto.randomUUID(), token=crypto.randomUUID()+crypto.randomUUID(), key=await tokenHash(token);
  const data=await mutate(db,code,(room,now) => {
    maintain(room,now);
    requireThat(!room.closed,410,'O convite foi encerrado.');
    requireThat(!room.match,409,'A partida já começou.');
    requireThat(room.players.length<2*humanSlots(room),409,'Sala cheia. Todas as vagas de jogadores estão ocupadas.');
    const team = room.players.filter(p=>p.team===0).length > room.players.filter(p=>p.team===1).length ? 1 : 0;
    const hero=chooseFreeHero(room,team,body.hero,id);
    room.players.push(member(id,key,body.name,hero,team,now));
  });
  return {...data,id,token,iceServers:await iceServers(env,id)};
}
function action(room, p, op, body, now) {
  if (op==='result') {
    const result=Object.hasOwn(room.history, body.matchId) ? room.history[body.matchId] : null;
    return {result:result || null};
  }
  if (op==='finish') {
    assertHost(room,p);
    const previous=Object.hasOwn(room.history, body.matchId) && room.history[body.matchId];
    if (previous) return {result:previous};
    requireThat(room.match && body.matchId===room.match.id,409,'Partida incorreta.');
    const score=body.score;
    const limit=SCORE_LIMITS[room.mode];
    requireThat(Array.isArray(score) && score.length===2 && score.every(n=>Number.isInteger(n)&&n>=0&&n<=limit),400,'Placar inválido.');
    return {result:settle(room,score,cleanNameResult(body.reason),now,'completed')};
  }
  if (op==='leave') {
    if (p.id===room.host) {
      if (active(room)) settle(room,null,'O anfitrião encerrou a sala.',now,'aborted');
      room.closed=true;
    } else if (room.match) { p.disconnectedAt ||= now; p.ready=false; }
    else room.players=room.players.filter(player=>player.id!==p.id);
    return;
  }
  if (op==='poll' || op==='resume') {
    const expired = p.expired || (active(room) && p.id!==room.host && p.disconnectedAt && now-p.disconnectedAt>=RESERVATION);
    requireThat(!expired || room.match?.result,410,'A reserva de 30 s expirou.');
    if (op==='resume') {
      requireThat(room.match?.result || !room.closed,410,'O convite foi encerrado.');
      if (active(room) && p.id===room.host) settle(room,null,'O anfitrião reiniciou a sessão.',now,'aborted');
      p.generation++;
    }
    if (active(room) && op==='poll') {
      const lastPoll=room.match.lastPoll || room.match.start;
      if (now-lastPoll >= HOST_TIMEOUT) room.match.recoveredAt=now;
      room.match.lastPoll=now;
    }
    p.seen=now;
    updateReport(room,p,body,now);
    maintain(room,now);
    return;
  }
  requireThat(!room.closed,410,'O convite foi encerrado.');
  if (op==='link') {
    assertHost(room,p);
    const peer=room.players.find(player=>player.id===body.peer && player.id!==p.id);
    requireThat(peer,404,'Participante indisponível.');
    if (active(room) && body.generation===peer.generation && Number.isSafeInteger(body.order) && body.order>(peer.linkOrder || 0)) {
      peer.linkOrder=body.order;
      if (body.connected) {
        requireThat(!peer.expired && (!peer.disconnectedAt || now-peer.disconnectedAt<RESERVATION),410,'A reserva de 30 s expirou.');
        peer.disconnectedAt=0;
      } else peer.disconnectedAt ||= now;
    }
    return;
  }
  if (op==='rematch') {
    assertHost(room,p);
    requireThat(room.match?.result,409,'A partida ainda está em andamento.');
    room.players=room.players.filter(peer=>peer.id===p.id || (!peer.expired && !peer.disconnectedAt && now-peer.seen<RESERVATION));
    room.match=null;
    for (const peer of room.players) peer.ready=false;
    return;
  }
  requireThat(!room.match,409,'As equipes estão travadas durante a partida.');
  if (op==='ready') p.ready=body.ready===true;
  else if (op==='hero') {
    requireThat(HEROES.includes(body.hero),400,'Herói inválido.');
    requireThat(chooseFreeHero(room,p.team,body.hero,p.id)===body.hero,409,'Herói já reservado nesta equipe.');
    if (p.hero !== body.hero) { p.hero=body.hero; p.ready=false; }
  } else if (op==='team') {
    requireThat(body.team===0 || body.team===1,400,'Equipe inválida.');
    if (body.team!==p.team) {
      requireThat(room.format!=='versus',409,'No Treino Versus, os jogadores ficam em equipes opostas.');
      requireThat(room.players.filter(peer=>peer.team===body.team).length<humanSlots(room),409,'Essa equipe já está completa.');
      p.team=body.team; p.hero=chooseFreeHero(room,p.team,p.hero,p.id); p.ready=false;
    }
  } else if (op==='start') {
    assertHost(room,p);
    requireThat(balancedHumans(room) && room.players.every(peer=>peer.ready && now-peer.seen<HOST_TIMEOUT),
      409,'São necessários '+(2*humanSlots(room))+' jogadores conectados e prontos.');
    room.match={id:crypto.randomUUID(),start:now,result:null};
    for(const peer of room.players) { peer.tick=-1; peer.reportedAt=0; peer.lastAdvance=now; peer.disconnectedAt=0; peer.linkOrder=0; }
  } else throw new RoomError(404,'Operação desconhecida.');
  p.seen=now;
}
function cleanNameResult(reason) {
  return String(reason || 'Partida concluída.').replace(/[\u0000-\u001f]/g,' ').slice(0,160);
}
async function signals(db, room, p, body) {
  const recipient=room.players.find(peer=>peer.id===body.to);
  requireThat(recipient && recipient.id!==p.id && (p.id===room.host || recipient.id===room.host),403,'Destino inválido.');
  requireThat(!room.closed && !p.expired,410,'O convite foi encerrado.');
  const signal=body.signal;
  requireThat(signal && ['offer','answer','candidate','retry'].includes(signal.type) && typeof signal.link==='string'
    && signal.link.length<=80 && Number.isSafeInteger(signal.generation),400,'Sinal inválido.');
  await db.prepare('INSERT INTO limiar_signals(code,recipient,sender,created,payload) VALUES(?,?,?,?,?)')
    .bind(room.code,recipient.id,p.id,Date.now(),JSON.stringify(signal)).run();
  return {ok:true};
}
export async function api(request, env) {
  try {
    requireThat(request.method==='POST',405,'Use POST.');
    const url = new URL(request.url);
    const sameOrigin=request.headers.get('origin');
    requireThat(!sameOrigin || sameOrigin===url.origin,403,'Origem inválida.');
    const match=/^\/api\/rooms(?:\/([A-Z2-9]{6})\/(join|resume|poll|signal|ready|team|hero|start|leave|link|result|finish|rematch))?\/?$/.exec(url.pathname);
    requireThat(match,404,'Recurso inexistente.');
    const db=env.DB;
    requireThat(db,503,'O serviço de salas está indisponível.');
    const raw=await request.text();
    requireThat(raw.length<=32_768,413,'Mensagem muito grande.');
    let body;
    try { body=JSON.parse(raw || '{}'); } catch { throw new RoomError(400,'JSON inválido.'); }
    requireThat(body && typeof body==='object' && !Array.isArray(body),400,'Mensagem inválida.');
    const [,code,op]=match;
    if (!code) return json(await create(db,body,env),201);
    if (op==='join') return json(await join(db,code,body,env));
    const auth=request.headers.get('authorization') || '';
    requireThat(auth.startsWith('Bearer ') && auth.length<180,401,'Credencial necessária.');
    const key=await tokenHash(auth.slice(7));
    if(op==='signal') {
      const room=await load(db,code);
      return json(await signals(db,room,authenticate(room,key),body));
    }
    const data=await mutate(db,code,(room,now)=>{
      const p=authenticate(room,key);
      const extra=action(room,p,op,body,now);
      const priorResult=op==='poll' && body.matchId && body.matchId!==room.match?.id && Object.hasOwn(room.history,body.matchId) ? room.history[body.matchId] : null;
      return {id:p.id,...(priorResult ? {priorResult} : {}),...extra};
    });
    if (op==='poll') {
      const after=Number.isSafeInteger(body.after) && body.after>=0 ? body.after : 0;
      const inbox=await db.prepare('SELECT seq,sender,payload FROM limiar_signals WHERE code=? AND recipient=? AND seq>? AND created>? ORDER BY seq LIMIT 64')
        .bind(code,data.id,after,Date.now()-SIGNAL_TTL).all();
      data.signals=inbox.results.map(row=>({seq:row.seq,from:row.sender,signal:JSON.parse(row.payload)}));
    }
    if (op==='resume') data.iceServers=await iceServers(env,data.id);
    return json(data);
  } catch(error) {
    if(!(error instanceof RoomError)) console.error('room service',error.message);
    return json({error:error instanceof RoomError ? error.message : 'Serviço de salas temporariamente indisponível.'},error.status || 503);
  }
}
