import { MILL, SUPPLY_INK, PULSE_RADIUS, IMPACT_RADIUS } from './outbreak.js?v=cp14';
import { cleanInput } from './p2p-protocol.js?v=cp09';
import { RuptureAudio } from './rupture-audio.js?v=cp12';
import { blastAge, blastFeedback } from './rupture-fx.js?v=cp12';
import { Arena } from './arena.js?v=cp14';
import { updateHudFX, clearHudFX, progress as interactionProgress } from './specfx.js?v=nexo01';
import { weaponArt, WEAPON_MOTION } from './weapon-art.js?v=cp09';
import { createOutbreak, createMatch, createRange, step, predictWalk, publicState, selectHero, disconnect as dropPlayer, rejoin as restorePlayer  , buyWeapon } from './sim.js?v=cp14';
import { HEROES, SITES, TERMINAL, CORE_BLAST, WEAPONS, ECONOMY, weaponOf, canBuy, combatOf, combatSpread, BOUNDS, BLOCKS, GATE, MAP_SECTORS, mapSector, tacticalMapPlayers, INTERIORS, interiorAt, CATWALK, STAIR_REACH, walkSurface, itemDistance } from './world.js?v=cp09';

const STEP = 1 / 60;
const SEND_RATE = 1 / 30;
const SNAPSHOT_RATE = 1 / 20;
const HERO_KEYS = Object.keys(HEROES);
export const MODE_NAMES = { contagio:'Contágio', ruptura: 'Ruptura', controle: 'Controle de Setor', extracao: 'Extração', matamata:'Mata-Mata' };
export const RETICLES={cross:'Cruz dinâmica',dot:'Ponto',gap:'Vazado'};
export const RETICLE_COLORS={white:'#f7fff8',mint:'#94ffb6',cyan:'#7deaff',amber:'#ffdb85'};
export function hudOptions(value={}){
  value ||= {};
  const number=(key,otherwise,min,max)=>typeof value[key]==='number'&&Number.isFinite(value[key])?
    Math.max(min,Math.min(max,value[key])):otherwise;
  return {
    hudScale:number('hudScale',1,.85,1.15),reticleSize:number('reticleSize',1,.7,1.5),
    volume:number('volume',1,0,1),reticle:Object.hasOwn(RETICLES,value.reticle)?value.reticle:'cross',
    reticleColor:Object.hasOwn(RETICLE_COLORS,value.reticleColor)?value.reticleColor:'white',
    highContrast:value.highContrast===true,reduceMotion:value.reduceMotion===true
  };
}
const DIRECTIONS = ['↑','↗','→','↘','↓','↙','←','↖'];
export const DEFAULT_BINDINGS = Object.freeze({
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space',
  fire: 'Mouse0', aim: 'Mouse2', reload: 'KeyR', inspect:'KeyT', interact: 'KeyE', skill1: 'ShiftLeft', skill2: 'KeyQ', ultimate:'KeyX', ping: 'Mouse1', primary:'Digit1', secondary:'Digit2', pickup:'KeyF', sprint:'KeyV', crouch:'KeyC', quiet:'KeyZ'
});
const ACTIONS = ['fire', 'reload', 'interact', 'skill1', 'skill2', 'ultimate', 'ping', 'jump'];
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function bearing(from, to, yaw, meters=Math.round(distance(from,to))) {
  const dx = to.x - from.x, dz = to.z - from.z;
  const angle = Math.atan2(dx * Math.cos(yaw) - dz * Math.sin(yaw), -dx * Math.sin(yaw) - dz * Math.cos(yaw));
  return DIRECTIONS[(Math.round(angle / (Math.PI / 4)) + 8) % 8] + ' ' + meters + ' m';
}
const clock = seconds => {
  const total = Math.max(0, Math.ceil(seconds-1e-7));
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
};
function keyName(code) {
  const names = { Space:'Espaço', ShiftLeft:'Shift', ShiftRight:'Shift D', Mouse0:'Mouse 1', Mouse1:'Mouse 3', Mouse2:'Mouse 2', ControlLeft:'Ctrl', ArrowUp:'↑', ArrowDown:'↓', ArrowLeft:'←', ArrowRight:'→' };
  return escape(names[code] || String(code).replace(/^(Key|Digit)/,''));
}
const tones = {
  growl:[114,39,.38,'sawtooth'],
  footWalk:[105,53,.055,'triangle'],footRun:[128,49,.075,'triangle'],footLand:[82,32,.12,'triangle'],footSlide:[150,48,.24,'sawtooth'],
  smg:[360,120,0.065,"square"],assault:[240,65,0.09,"sawtooth"],marksman:[110,36,0.23,"triangle"],heavy:[180,48,0.1,"sawtooth"],
  service:[430,125,.08,'triangle'], arc:[780,190,.12,'triangle'], fragment:[125,39,.16,'sawtooth'], carbine:[290,75,.075,'square'],
  duna:[147,44,.13,'sawtooth'], risco:[360,95,.065,'square'], iris:[680,160,.11,'triangle'],
  hit:[950,1410,.075,'sine'], coverHit:[680,1030,.13,'triangle'], equip:[390,260,.095,'triangle'], harm:[160,68,.14,'triangle'], reload:[440,700,.1,'triangle'],
  vector:[920,145,.26,'triangle'], skill:[320,970,.19,'sine'], ping:[840,1200,.13,'sine'], round:[380,690,.28,'triangle'],
  armed:[640,930,.11,'square'], distant:[155,65,.045,'triangle'],
  crit:[1760,2350,.09,'sine'], kill:[520,1040,.22,'triangle'], ready:[440,1320,.42,'sine'], ult:[180,620,.5,'sawtooth']
};
const reloadTones={
  service:[510,610,.08,'triangle'],arc:[290,920,.15,'sine'],fragment:[180,66,.14,'triangle'],
  carbine:[570,360,.10,'triangle'],smg:[790,460,.07,'square'],assault:[440,245,.12,'triangle'],
  marksman:[260,535,.17,'triangle'],heavy:[155,74,.19,'sawtooth']
};
const HERO_INK = { duna:'#f1a465', risco:'#8af7cf', iris:'#c5a7f6', nexo:'#76daff' };

export class Game {
  constructor({ onMenu, onFinish, onNotice, settings = () => ({}), onPause } = {}) {
    Object.assign(this, {onMenu, onFinish, onNotice, settings, onPause});
    this.ui = Object.fromEntries(['game','arena','score','status','cross','interaction','brief','vitals','skills','loadout','ult','feed','banner','hitmark','pauseBtn','coreAlert','coreFlash','boardBtn','matchBoard','allies','damageDirection'].map(id => [id,document.getElementById(id)]));
    this.running = false;
    this.paused = false;
    this.keys = new Set();
    this.taps = new Set();
    this.peers = new Map();
    this.peerCommands=new Map();this.extraEffects=new Map();
    this.hud = new Map();
    this.seq = 0;
    this.ads = 0;this.shopping=false;this.buySeq=0;this.pendingBuy=null;
  }

  training(hero = 'risco', name = 'Operador', options = {}) {
    this.start([{id:'local',team:0,hero,name}], null, 'local', options);
  }

  online(roster, net, localId = net.id) {
    this.start(roster, net, localId, net.room);
  }

  start(roster, net, localId, options) {
    this.stop();
    this.net = net;
    this.localId = localId;
    this.host = !net || net.isHost;
    this.state = !net&&options?.mode==='contagio'?createOutbreak(roster[0],options.botDifficulty):options?.range&&!net?createRange(roster[0]):createMatch(roster, {training:!net, format:options?.format??'standard',mode:options?.mode,teamSize:options?.teamSize,botDifficulty:options?.botDifficulty});
    this.ui.arena.setAttribute('aria-label', this.state.outbreak?'Contágio · Usina Cinza':this.state.range?'Campo de tiro':'Estação Maré Alta · '+(MODE_NAMES[this.state.mode] || MODE_NAMES.ruptura));
    this.running = true;
    this.gotSnapshot = this.host;
    this.paused = false;
    this.finished = false;
    this.finishing = false;
    this.retryFinishAt = 0;
    this.round = 0;
    this.wasAlive = false;
    this.seq = 0;this.buySeq=0;this.pendingBuy=null;this.lastShopRound=0;
    this.phase = '';
    this.feedback = {};
    this.peers.clear();this.peerCommands.clear();this.extraEffects.clear();this.prediction=null;this.unacked=[];
    this.hud.clear();
    this.ui.game.hidden = false;
    this.events = new AbortController();
    this.bindEvents();
    this.createShop();
    this.refreshSettings();
    this.syncRound();
    this.unlockSound();
    this.accum = 0;
    this.sendAccum = SEND_RATE;
    this.snapAccum = SNAPSHOT_RATE;
    this.beginAt = performance.now();
    this.ui.arena.focus({preventScroll:true});
    try {
      this.renderer = new Arena(this.ui.arena,{quality:this.quality,mill:!!this.state.outbreak});
      this.draw(0);
    } catch (error) {
      this.stop();
      this.onNotice?.('Falha ao abrir a arena neste navegador.');
      throw error;
    }
    this.lastPulse = this.lastFrame = performance.now();
    this.timer = setInterval(() => this.pulse(), 1000 / 60);
    const animate = now => {
      if (!this.running) return;
      const elapsed = clamp((now-this.lastFrame)/1000, 0, .25);
      this.lastFrame = now;
      if (!this.paused || this.net) this.draw(elapsed);
      this.frame = requestAnimationFrame(animate);
    };
    this.frame = requestAnimationFrame(animate);
  }

  refreshSettings() {
    const config = this.settings?.() || {};
    this.bindings = {...DEFAULT_BINDINGS,...config.bindings};
    this.bindingKeys = new Set(Object.values(this.bindings));
    this.sensitivity = clamp(Number(config.sensitivity) || 1, .1, 5);
    this.adsSensitivity = clamp(Number(config.adsSensitivity) || .60, .2, 1);
    this.hudPrefs=hudOptions(config);
    this.reduceMotion=this.hudPrefs.reduceMotion||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const root=this.ui.game;
    root.dataset.reticle=this.hudPrefs.reticle;
    root.classList.toggle('contrast-hud',this.hudPrefs.highContrast);
    root.classList.toggle('reduce-hud-motion',!!this.reduceMotion);
    root.style.setProperty('--hud-scale',this.hudPrefs.hudScale);
    root.style.setProperty('--reticle-scale',this.hudPrefs.reticleSize);
    root.style.setProperty('--reticle-color',RETICLE_COLORS[this.hudPrefs.reticleColor]);
    this.quality = config.quality || 'alto';
    this.renderer?.setQuality?.(this.quality);
  }

  bindEvents() {
    const on = (target, name, fn, options) => target.addEventListener(name, fn, {...options,signal:this.events.signal});
    const canvas = this.ui.arena;
    on(this.ui.pauseBtn,'click',() => this.pause());
    on(this.ui.boardBtn,'click',()=>this.showBoard(this.ui.matchBoard.hidden));
    on(window,'keydown', e => {
      if (this.paused || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
      if(e.code==='KeyB'&&!e.repeat){e.preventDefault();this.shopping?this.closeShop(true):this.openShop();return;}
      if(this.shopping){
        if(e.code==='Escape'){e.preventDefault();this.closeShop(true);}
        if(e.code==='Tab'){
          const items=[...this.shop.querySelectorAll('button:not([disabled]), label:not([hidden]) input')];
          const index=items.indexOf(document.activeElement);
          if(items.length&&(index<0||(e.shiftKey?index===0:index===items.length-1))){
            e.preventDefault();(e.shiftKey?items.at(-1):items[0]).focus();
          }
        }
        return;
      }
      if(e.code==='Tab'&&e.target===canvas&&this.locked&&!e.shiftKey){e.preventDefault();this.showBoard(true);return;}
      if(e.code==='Escape'){e.preventDefault();if(!this.ui.matchBoard.hidden)this.showBoard(false);else this.pause();return;}
      const pick = /^Digit([1-9])$/.exec(e.code);
      if (pick && HERO_KEYS[Number(pick[1])-1] && this.state.phase === 'prep') {e.preventDefault(); if (!e.repeat) this.chooseHero(HERO_KEYS[Number(pick[1])-1]); return;}
      if (!this.bindingKeys.has(e.code) && !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter','KeyG','ShiftRight'].includes(e.code)) return;
      e.preventDefault();
      this.press(e.code);
      this.unlockSound();
    });
    on(window,'keyup',e=>{
      this.keys.delete(e.code);
      if(e.code==='Tab'&&document.activeElement===canvas)this.showBoard(false);
    });
    on(canvas,'pointerdown', e => {
      if (this.paused||this.shopping) return;
      e.preventDefault(); canvas.focus({preventScroll:true}); this.unlockSound();
      this.press('Mouse'+e.button);
      if (e.button === 0 || e.button === 2) {
        this.drag = true;
        this.lastPointer = {x:e.clientX,y:e.clientY};
        if (!document.pointerLockElement && e.pointerType !== 'touch') this.lockPointer();
        if (!document.pointerLockElement) {
          try {canvas.setPointerCapture(e.pointerId);} catch {}
        }
      }
    });
    // Mouse events also fire when a second button is pressed while another is held.
    // Pointerdown/up alone only report the first and last button in a chord.
    on(window,'mousedown', e => {
      if(this.paused || this.shopping || !this.running || (!this.locked && e.target!==canvas && !this.drag))return;
      if(e.button>=0 && e.button<=2){e.preventDefault();this.press('Mouse'+e.button);}
    });
    on(window,'mouseup', e => {
      this.keys.delete('Mouse'+e.button);
      if(!e.buttons){this.drag=false;this.lastPointer=null;}
    });
    on(window,'pointermove', e => {
      if (this.paused || this.shopping || (!this.locked && !this.drag)) return;
      const dx = this.locked ? e.movementX : this.lastPointer ? e.clientX-this.lastPointer.x : 0;
      const dy = this.locked ? e.movementY : this.lastPointer ? e.clientY-this.lastPointer.y : 0;
      this.lastPointer = {x:e.clientX,y:e.clientY};
      const sense=this.aimSensitivity();
      this.aim(-dx*.0022*sense, -dy*.0022*sense);
    });
    on(window,'pointerup', e => {
      this.keys.delete('Mouse'+e.button);
      if (!e.buttons) {this.drag = false; this.lastPointer = null;}
    });
    on(window,'pointercancel', () => this.clearInput());
    on(canvas,'contextmenu', e => e.preventDefault());
    on(canvas,'auxclick',e => e.preventDefault());
    on(document,'pointerlockchange',() => {
      const previous = this.locked;
      this.locked = document.pointerLockElement === canvas;
      if (previous && !this.locked && !this.paused && !this.shopping && !this.finished) this.pause();
    });
    on(window,'blur',() => {this.clearInput(); if (!this.net) this.pause();});
    on(document,'visibilitychange',() => {if (document.hidden) {this.clearInput(); if (!this.net) this.pause();}});
  }

  lockPointer() {
    if (!this.running || this.paused || this.shopping || !this.ui.arena.requestPointerLock || document.pointerLockElement) return;
    try { this.ui.arena.requestPointerLock()?.catch?.(() => {}); } catch {}
  }

  aim(yaw, pitch) {
    if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) return;
    this.yaw = (this.yaw+yaw) % (2*Math.PI);
    this.pitch = clamp(this.pitch+pitch,-1.48,1.48);
  }

  aiming(me=this.state?.players.find(p=>p.id===this.localId)) {
    return !!(this.running && !this.paused && !this.shopping && !this.finished && me?.alive && !me.reloadLeft && !(me.sprintBlend>.25) && !me.slideLeft && !me.vaultLeft &&
      !['roundEnd','finished'].includes(this.state.phase) && this.keys.has(this.bindings?.aim));
  }

  aimSensitivity() {
    return this.sensitivity*(this.aiming()?this.adsSensitivity:1);
  }

  press(code) {
    if(code===this.bindings.inspect&&!this.keys.has(code)){
      const me=this.state?.players.find(p=>p.id===this.localId);
      if(me?.alive&&!me.reloadLeft&&me.moveMode==='normal'&&!this.aiming(me)&&['live','armed'].includes(this.state.phase)){
        this.inspection={remaining:1.4,weapon:me.weaponId,shot:me.shotTick};
      }
    }
    if([this.bindings.fire,this.bindings.aim,this.bindings.reload,this.bindings.interact,this.bindings.primary,this.bindings.secondary,'Enter'].includes(code))
      this.inspection=null;
    if (!this.keys.has(code)) this.taps.add(code);
    this.keys.add(code);
  }

  showBoard(open){
    this.ui.matchBoard.hidden=!open;
    this.ui.boardBtn.setAttribute('aria-expanded',String(open));
    if(open)this.drawBoard(this.state,this.state.players.find(p=>p.id===this.localId));
  }

  clearInput() {
    this.keys.clear(); this.taps.clear();
    this.inspection=null;
    this.showBoard(false);
    this.ui.damageDirection.hidden=true;
    this.ads=0;this.ui.game.classList.remove('ads-active','scope-active','sprint-active');
    this.drag = false; this.lastPointer = null;
  }

  pause() {
    if (!this.running || this.paused) return;
    this.closeShop(false);
    this.paused = true;
    this.coreAudio?.update(this.state, null, true, true);
    this.clearInput();
    if (this.net && !this.host) this.net.sendInput(this.input());
    if (document.pointerLockElement === this.ui.arena) document.exitPointerLock?.();
    (this.onPause || this.onMenu)?.();
  }

  resume() {
    if (!this.running || !this.paused) return;
    this.clearInput(); this.refreshSettings(); this.paused = false;
    this.lastPulse = performance.now(); this.accum = 0;
    this.ui.arena.focus({preventScroll:true});
    this.unlockSound(); this.lockPointer();
  }

  stop() {
    this.closeShop(false);this.shop?.remove();this.shopButton?.remove();this.shop=null;this.shopButton=null;this.pendingBuy=null;
    this.running = false;
    this.events?.abort();
    clearInterval(this.timer);
    cancelAnimationFrame(this.frame);
    if (document.pointerLockElement === this.ui.arena) document.exitPointerLock?.();
    this.locked = false; this.paused = false;
    this.clearInput();
    clearHudFX(this);
    this.coreAudio?.dispose();
    this.coreAudio = null;
    this.ui.coreFlash.style.opacity = '0';
    this.ui.coreAlert.hidden = true;
    this.renderer?.dispose();
    this.renderer = null;
    this.tacticalMap?.panel.remove();this.tacticalMap=null;
    this.ui.game.hidden = true;
    this.ui.game.querySelector('.game-ui').style.boxShadow = '';
    this.ui.cross.classList.remove('hit');
    for (const id of ['feed','banner','hitmark','ult']) if (this.ui[id]) this.ui[id].innerHTML='';
    this.net = null;
    this.pendingHero = null;
    this.previousSnapshot = null;
  }

  unlockSound() {
    if (this.settings()?.muted) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      this.audio ||= new Audio();
      this.coreAudio ||= new RuptureAudio(this.audio);
      if (this.audio.state === 'suspended' && navigator.userActivation?.isActive) this.audio.resume().catch(()=>{});
    } catch {}
  }

  tone(name, volume=.055, pan=0) {
    if (!this.audio || this.audio.state !== 'running' || this.settings()?.muted || !this.hudPrefs.volume) return;
    const [from,to,length,wave] = Array.isArray(name)?name:tones[name]||tones.distant;
    if((this.activeTones||0)>=16)return;
    this.activeTones=(this.activeTones||0)+1;
    const ctx = this.audio, t = ctx.currentTime;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = wave; osc.frequency.setValueAtTime(from,t);
    osc.frequency.exponentialRampToValueAtTime(to,t+length);
    gain.gain.setValueAtTime(.001,t);
    gain.gain.exponentialRampToValueAtTime(volume,t+.008);
    gain.gain.exponentialRampToValueAtTime(.001,t+length);
    osc.connect(gain);
    const stereo=typeof ctx.createStereoPanner==='function'?ctx.createStereoPanner():null;
    const output=this.coreAudio?.world||ctx.destination;
    if(stereo){stereo.pan.value=clamp(pan,-1,1);gain.connect(stereo);stereo.connect(output);}
    else gain.connect(output);
    osc.onended = () => {osc.disconnect(); gain.disconnect();stereo?.disconnect();this.activeTones=Math.max(0,(this.activeTones||1)-1);};
    osc.start(t); osc.stop(t+length+.01);
  }

  input() {
    const held = action => this.keys.has(this.bindings[action]);
    const used = code => this.keys.has(code) || this.taps.has(code);
    const data = {seq:++this.seq, yaw:this.yaw, pitch:this.pitch, moveX:+held('right')-held('left'), moveZ:+held('forward')-held('back')};
    for (const action of ACTIONS) data[action] = used(this.bindings[action]);
    data.fire ||= used('Enter');
    if(used(this.bindings.primary))data.slot=1;
    else if(used(this.bindings.secondary))data.slot=2;
    data.pickup=used(this.bindings.pickup);data.inspect=used(this.bindings.inspect)&&!!this.inspection;
    data.sprint=held('sprint');data.crouch=held('crouch');data.quiet=held('quiet');
    data.aim=held('aim')&&!this.paused&&!this.shopping;
    data.ping ||= used('KeyG') && !this.bindingKeys.has('KeyG');
    data.skill1 ||= this.bindings.skill1 === 'ShiftLeft' && used('ShiftRight');
    if (this.pendingHero) data.hero = this.pendingHero;
    if(this.pendingBuy)data.buy=this.pendingBuy;
    this.taps.clear();
    return data;
  }

  syncRound() {
    if (!this.state) return;
    const p = this.state.players.find(p=>p.id===this.localId);
    const respawned = p?.alive && !this.wasAlive;
    this.wasAlive = !!p?.alive;
    if (this.round === this.state.round && !this.needsAim) {
      if (respawned) {
        this.yaw = p.yaw; this.pitch = p.pitch;
        this.clearInput();
      }
      return;
    }
    this.round = this.state.round;this.pendingBuy=null;
    this.yaw = p?.yaw || 0; this.pitch = p?.pitch || 0;
    this.needsAim = false;
    this.pendingHero = null;
    this.clearInput(); this.peers.clear();this.peerCommands.clear();this.extraEffects.clear();this.prediction=null;this.unacked=[];
    this.feedback = {};this.footMemory=new Map();this.footRound=null;
  }

  chooseHero(hero) {
    if (!this.running || !Object.hasOwn(HEROES,hero)) return false;
    const state = this.state, me = state.players.find(p=>p.id===this.localId);
    if (state.phase !== 'prep' || !me?.connected) {
      this.onNotice?.('Troque de operador durante a preparação.'); return false;
    }
    if (state.players.some(p=>p.id!==me.id && p.team===me.team && p.hero===hero && !(state.format==='versus'&&p.bot))) {
      this.onNotice?.('Seu aliado está usando este operador.'); return false;
    }
    if (me.hero===hero) {this.pendingHero=null;return true;}
    if (this.host) return selectHero(state,me.id,hero);
    this.pendingHero=hero;
    this.net.sendInput(this.input());
    return true;
  }

  receiveInput(id, input) {
    if (!this.running || !this.host || !input || id===this.localId) return;
    const p = this.state.players.find(p=>p.id===id);
    if (!p?.connected || p.bot) return;
    const clean=cleanInput(input,this.state.round);
    if(!clean)return;
    if(clean.hero&&this.state.phase==='prep'&&p.hero!==clean.hero)selectHero(this.state,id,clean.hero);
    this.peers.set(id,{input:clean,at:performance.now()});
  }

  receiveCommand(id,command) {
    if(!this.running||!this.host||!this.state.players.some(p=>p.id===id&&p.connected&&!p.bot))return;
    if(command.hero&&this.state.phase==='prep')selectHero(this.state,id,command.hero);
    // One tick per edge. The latest held movement is received independently.
    const old=this.peerCommands.get(id);
    this.peerCommands.set(id,{input:{...old?.input,...command},at:performance.now()});
  }

  peerLink(healthy) {
    if(healthy)return;
    this.peers.clear();this.peerCommands.clear();this.unacked=[];this.prediction=null;
  }

  submitInput() {
    const input=this.input();
    this.net.sendInput(input);
    if(!this.net.direct||!this.net.connected||this.net.unstable||!['live','armed'].includes(this.state.phase))return;
    const player=this.state.players.find(p=>p.id===this.localId);
    if(!player?.alive)return;
    const sentAt=performance.now();
    this.unacked=this.unacked.filter(frame=>sentAt-frame.at<=170).slice(-4);
    this.unacked.push({input,at:sentAt});
    this.reconcileWalk(player);
  }

  reconcileWalk(player) {
    this.unacked=this.unacked.filter(frame=>frame.input.seq>(player.lastSeq??0)&&performance.now()-frame.at<=170);
    this.prediction=this.unacked.reduce((p,frame)=>predictWalk(this.state,p,frame.input,SEND_RATE),player);
  }

  receiveEffects(packet) {
    if(!this.running||this.host||packet.round!==this.state.round||packet.tick<this.state.tick)return;
    const now=performance.now();
    for(const effect of packet.effects){
      if(!Number.isSafeInteger(effect?.id)||!Number.isFinite(effect.ttl)||effect.ttl<=0)continue;
      this.extraEffects.set(effect.id,{effect,tick:packet.tick,until:now+1000*Math.min(effect.ttl,.4)});
    }
    while(this.extraEffects.size>96)this.extraEffects.delete(this.extraEffects.keys().next().value);
  }

  receiveState(state) {
    if (!this.running || this.host || !state?.players?.some(p=>p.id===this.localId)) return;
    if (this.gotSnapshot && state.tick<=this.state.tick) return;
    this.needsAim = !this.gotSnapshot;
    this.previousSnapshot = this.gotSnapshot && this.state.round===state.round && this.state.phase===state.phase ? this.state : null;
    const receivedAt=performance.now();
    const spacing=this.snapshotAt?receivedAt-this.snapshotAt:50;
    this.snapshotSpan=this.previousSnapshot?clamp((this.snapshotSpan||50)*.8+clamp(spacing,25,100)*.2,25,100):50;
    this.snapshotAt=receivedAt;
    this.state = state; this.gotSnapshot=true;
    this.syncRound();
    const me = state.players.find(p=>p.id===this.localId);
    if(this.net?.direct&&this.previousSnapshot&&me.alive)this.reconcileWalk(me);
    else{this.unacked=[];this.prediction=null;}
    if(this.pendingBuy&&(me.buySeq>=this.pendingBuy.seq||this.pendingBuy.round!==state.round)){this.pendingBuy=null;this.shopKey='';}
    if (state.phase!=='prep' || me.hero===this.pendingHero) this.pendingHero=null;
    if (this.pendingHero && state.players.some(p=>p.team===me.team && p.id!==me.id && p.hero===this.pendingHero && !(state.format==='versus'&&p.bot))) {
      this.pendingHero=null;
      this.onNotice?.('Seu aliado selecionou este operador.');
    }
  }

  disconnect(id) {
    if (this.running && this.host) { this.peers.delete(id); return dropPlayer(this.state,id); }
    return false;
  }

  rejoin(id) {
    if (this.running && this.host) { this.peers.delete(id); return restorePlayer(this.state,id); }
    return false;
  }

  pulse() {
    if (!this.running) return;
    const now = performance.now(), dt = clamp((now-this.lastPulse)/1000,0,2);
    this.lastPulse = now;
    if (this.paused && !this.net) return;
    if (!this.paused) {
      const sense=this.aimSensitivity();
      this.aim((+this.keys.has('ArrowLeft')-this.keys.has('ArrowRight'))*dt*1.75*sense,
        (+this.keys.has('ArrowUp')-this.keys.has('ArrowDown'))*dt*1.45*sense);
    }
    if (this.state.phase==='finished') {this.finish(now); return;}
    if (this.host) {
      this.accum += dt;
      while (this.accum+1e-8>=STEP && this.state.phase!=='finished') {
        const inputs = Object.create(null);
        for (const [id,packet] of this.peers) {
          if (now-packet.at>400) this.peers.delete(id);
          else inputs[id]=packet.input;
        }
        for(const [id,packet] of this.peerCommands){
          if(now-packet.at<=240)inputs[id]={...inputs[id],...packet.input};
        }
        this.peerCommands.clear();
        inputs[this.localId]=this.input();
        step(this.state,inputs,STEP);
        this.accum=Math.max(0,this.accum-STEP);
        this.syncRound();
      }
      if (this.net) {
        this.snapAccum+=dt;
        const phase=this.state.round+'-'+this.state.phase;
        if (this.snapAccum>=SNAPSHOT_RATE || this.lastSentPhase!==phase) {
          this.snapAccum%=SNAPSHOT_RATE; this.lastSentPhase=phase;
          this.net.broadcast(team => publicState(this.state,team));
        }
      }
    } else if (this.gotSnapshot) {
      this.sendAccum+=dt;
      if (this.sendAccum>=SEND_RATE) {this.sendAccum%=SEND_RATE; this.submitInput();}
    }
    if (this.state.phase==='finished') this.finish(now);
  }

  finish(now) {
    if (!this.finished) {
      this.finished=true;
      this.clearInput();
      if (document.pointerLockElement===this.ui.arena) document.exitPointerLock?.();
      if (!this.net) {this.onFinish?.(this.state); return;}
    }
    if (!this.net || !this.host || this.finishing || now<this.retryFinishAt) return;
    const net=this.net;
    const result={score:[...this.state.score],reason:this.state.message};
    this.finishing=true;
    Promise.resolve().then(()=>net.finish(result)).catch(()=>{
      if (this.net!==net || !this.running) return;
      this.finishing=false; this.retryFinishAt=performance.now()+2200;
      this.onNotice?.('Reconectando para confirmar o resultado…');
    });
  }

  renderState(me) {
    const state = this.host ? publicState(this.state,me.team) : this.state;
    const previous=this.previousSnapshot;
    if(this.host)return state;
    const now=performance.now();
    const factor=previous?clamp((now-this.snapshotAt)/(this.snapshotSpan||50),0,1):1;
    const supplemental=[];
    for(const [id,extra] of this.extraEffects){
      if(extra.tick<=state.tick||extra.until<=now){this.extraEffects.delete(id);continue;}
      if(!state.effects.some(e=>e.id===id))supplemental.push({...extra.effect,ttl:(extra.until-now)/1000});
    }
    const effects=supplemental.length?[...state.effects,...supplemental].sort((a,b)=>a.id-b.id):state.effects;
    return {...state,effects,players:state.players.map(p=>{
      if(p.id===me.id&&this.net?.direct&&this.prediction&&p.alive&&!this.net.unstable){
        const q=this.prediction;
        return {...p,x:q.x,y:q.y,z:q.z,crouchAmount:q.crouchAmount,sprintBlend:q.sprintBlend};
      }
      if(factor>=1)return p;
      const old=previous.players.find(q=>q.id===p.id);
      if(!old||old.alive!==p.alive||distance(p,old)>2)return p;
      const yawDelta=Math.atan2(Math.sin(p.yaw-old.yaw),Math.cos(p.yaw-old.yaw));
      return {...p,x:old.x+(p.x-old.x)*factor,y:old.y+(p.y-old.y)*factor,z:old.z+(p.z-old.z)*factor,
        yaw:old.yaw+yawDelta*factor,crouchAmount:(old.crouchAmount||0)+((p.crouchAmount||0)-(old.crouchAmount||0))*factor,
        sprintBlend:(old.sprintBlend||0)+((p.sprintBlend||0)-(old.sprintBlend||0))*factor};
    })};
  }

  createShop(){
    const root=this.ui.game;
    this.shopButton=document.createElement('button');this.shopButton.type='button';this.shopButton.className='buy-open';this.shopButton.textContent=this.state.range?'B · ARMAS':'B · COMPRAR';this.shopButton.hidden=true;root.append(this.shopButton);
    this.shopButton.onclick=()=>this.openShop();
    this.shop=document.createElement('section');this.shop.className='buy-menu';this.shop.hidden=true;this.shop.setAttribute('role','dialog');this.shop.setAttribute('aria-modal','true');this.shop.setAttribute('aria-label','Mercado de armas');
    this.shop.innerHTML='<div class="buy-panel"><header><div><small>SUPRIMENTOS / ECONOMIA</small><h2>MERCADO DE ARMAS</h2></div><button type="button" data-close-shop class="secondary">B / ESC · FECHAR</button></header><div class="buy-summary"></div><label class="buy-filter"><input type="checkbox" data-affordable> Mostrar apenas armas que posso comprar</label><div class="buy-grid"></div><p class="buy-feedback" role="status"></p><footer>Arma gratuita sempre disponível. Compras substituem a arma atual, sem reembolso.</footer></div>';
    root.append(this.shop);
    this.shop.querySelector('[data-affordable]').onchange=()=>{
      this.shopKey='';this.updateShop(this.state.players.find(p=>p.id===this.localId));
    };
    this.shop.querySelector('[data-close-shop]').onclick=()=>this.closeShop(true);
    this.shop.addEventListener('click',e=>{const b=e.target.closest('[data-buy]');if(b&&!b.disabled)this.purchase(b.dataset.buy);});
    this.shopKey='';
  }
  openShop(){
    const me=this.state?.players.find(p=>p.id===this.localId);
    if(!this.running||this.paused||!this.shop||!canBuy(this.state,me)){this.onNotice?.('Compras disponíveis na preparação ou antes de renascer.');return;}
    this.shopping=true;this.clearInput();
    if(document.pointerLockElement===this.ui.arena)document.exitPointerLock?.();
    this.shop.hidden=false;this.shopKey='';this.updateShop(me);this.shop.querySelector('[data-close-shop]').focus({preventScroll:true});
  }
  closeShop(lock=false){
    if(!this.shopping)return;
    this.shopping=false;this.clearInput();if(this.shop)this.shop.hidden=true;
    if(this.running)this.ui.arena.focus({preventScroll:true});
    if(lock)this.lockPointer();
  }
  purchase(id){
    const me=this.state?.players.find(p=>p.id===this.localId);
    if(!this.shopping||!canBuy(this.state,me)||!Object.hasOwn(WEAPONS,id)||this.pendingBuy)return;
    const seq=++this.buySeq;
    if(this.host)buyWeapon(this.state,this.localId,id,seq);
    else {this.pendingBuy={id,seq,round:this.state.round};this.net.sendInput(this.input());}
    this.shopKey='';this.updateShop(me);
  }
  updateShop(me){
    if(!this.shop)return;
    if(!me)return;
    const allowed=canBuy(this.state,me);
    this.shopButton.hidden=!allowed||this.shopping;
    if(!allowed&&this.shopping)this.closeShop(false);
    if(!this.shopping)return;
    const range=this.state.range;
    const seconds=Math.ceil(this.state.phase==='prep'?this.state.timeLeft:me.respawnLeft);
    const primary=me.slot===2?me.holsteredWeapon:me.weaponId;
    const filter=this.shop.querySelector('[data-affordable]');
    const onlyAffordable=!range&&filter.checked;
    filter.closest('label').hidden=!!range;
    const key=[me.credits,primary,me.buyResult,!!this.pendingBuy,onlyAffordable].join('|');
    if(key===this.shopKey){
      const clock=this.shop.querySelector('[data-buy-clock]');
      const time=range?'Armas livres':seconds+' s';
      if(clock.textContent!==time)clock.textContent=time;
      return;
    }
    this.shopKey=key;
    this.shop.querySelector('.buy-summary').innerHTML=range?'<div><small>CAMPO DE TIRO</small><strong data-buy-clock>Armas livres</strong></div>':'<div><small>CRÉDITOS DISPONÍVEIS</small><strong>'+me.credits+' CR</strong></div><div><small>JANELA DE COMPRA</small><strong data-buy-clock>'+seconds+' s</strong></div>';
    const grid=this.shop.querySelector('.buy-grid');
    const current=grid.contains(document.activeElement)?document.activeElement.dataset.buy:null;
    grid.innerHTML=Object.entries(WEAPONS).filter(([id,w])=>!onlyAffordable||w.price<=me.credits||id===primary)
      .sort(([,a],[,b])=>a.price-b.price).map(([id,w])=>{
      const equipped=primary===id, remaining=range?0:me.credits-w.price,affordable=remaining>=0;
      const profile=combatOf({weaponId:id});
      const damage=w.pellets>1?w.damage+' × '+w.pellets:w.burst>1?w.damage+' × '+w.burst+' por rajada':String(w.damage);
      const balance=range?'':equipped?'Em uso':affordable?'Saldo após compra '+remaining+' CR':'Faltam '+(-remaining)+' CR';
      return '<button type="button" class="buy-card'+(equipped?' equipped':'')+'" data-buy="'+id+'" '+((equipped&&!range)||!affordable||this.pendingBuy?'disabled':'')+'>'+weaponArt(id)+'<small>'+w.category+'</small><strong>'+escape(w.name)+'</strong><span>'+damage+' dano · '+w.ammo+' munições</span><span>'+WEAPON_MOTION[id].optic+' · '+w.range+' m · '+w.reload+' s de recarga</span><span>'+profile.label+(profile.cover?' · Perfura caixas':'')+'</span><b>'+(range?(equipped?'REABASTECER':'EQUIPAR'):equipped?'EQUIPADA':w.price?w.price+' CR':'GRÁTIS')+'</b>'+(balance?'<span>'+balance+'</span>':'')+'</button>';
    }).join('');
    if(current){
      const next=[...grid.querySelectorAll('button:not([disabled])')].find(button=>button.dataset.buy===current);
      (next||this.shop.querySelector('[data-close-shop]')).focus({preventScroll:true});
    }
    this.shop.querySelector('.buy-feedback').textContent=this.pendingBuy?'Aguardando confirmação da compra…':me.buyResult||(range?'Escolha uma arma para praticar.':'Escolha uma arma de acordo com seu saldo.');
  }

  draw(frameTime) {
    const dt=Math.min(frameTime,.1);
    const state=this.state, me=state.players.find(p=>p.id===this.localId);
    if (!me) return;
    if(this.state.phase==='prep'&&this.gotSnapshot&&this.lastShopRound!==this.state.round){this.lastShopRound=this.state.round;this.openShop();}
    this.updateShop(me);
    const viewState=this.renderState(me);
    const target=this.aiming(me)?1:0;
    this.ads=this.reduceMotion?target:this.ads+(target-this.ads)*(1-Math.exp(-Math.max(0,dt)*18));
    if(Math.abs(target-this.ads)<.005)this.ads=target;
    this.ui.game.classList.toggle('ads-active',this.ads>.65);
    this.ui.game.classList.toggle('sprint-active',me.alive&&me.moveMode==='sprint');
    this.ui.game.classList.toggle('scope-active',me.alive&&me.weaponId==='marksman'&&this.ads>=.85&&!this.shopping&&!this.paused);
    if(this.inspection){
      this.inspection.remaining-=dt;
      if(!me.alive||me.reloadLeft||me.moveMode!=='normal'||me.weaponId!==this.inspection.weapon||
        me.shotTick!==this.inspection.shot||this.inspection.remaining<=0||target||
        !['live','armed'].includes(state.phase))this.inspection=null;
    }
    const inspection=this.inspection?1-this.inspection.remaining/1.4:0;
    this.renderer.render(viewState,this.localId,{yaw:this.yaw,pitch:this.pitch,reduceMotion:this.reduceMotion,ads:this.ads,inspection},frameTime);
    const local=viewState.players.find(p=>p.id===me.id);
    this.coreAudio?.update(viewState,local,this.settings()?.muted,this.paused,this.hudPrefs.volume);
    const blast = blastFeedback(viewState,local,this.reduceMotion);
    const opacity=blast.flash.toFixed(3);
    if (this.hud.get('flash')!==opacity) {
      this.ui.coreFlash.style.opacity=opacity;
      this.hud.set('flash',opacity);
    }
    this.effects(viewState,local);
    this.drawHud(viewState,local);
    updateHudFX(this,viewState,local,dt);
  }

  effects(s,p) {
    const f=this.feedback;
    if (f.hero!==p.hero || f.round!==s.round) {
      Object.assign(f,{hero:p.hero,round:s.round,shot:p.shotTick,equip:p.equipTick,hit:p.hitTick,crit:p.critTick,harm:p.damageTick,reload:p.reloadLeft,weapon:p.weaponId,cd1:p.cd1,cd2:p.cd2,effect:s.effects.at(-1)?.id??0,
        ready:(p.charge??0)>=100 && !p.ultimateUsed});
      f.feed ??= s.feed?.at(-1)?.id ?? 0;
    }
    if (!this.paused) {
      this.footAudio(s,p);
      if(s.outbreak){
        if(this.phase==='live'&&s.phase==='armed'){this.tone('armed');this.announce('BOMBA ATIVA · SIGA AS SETAS VERDES','escape');}
        const {pickup,interruptTick,impact,enemies,pulse,emptyTick}=s.outbreak;
        if(pulse&&pulse.tick!==f.rescue){
          this.tone([960,72,.45,'triangle'],.11);
          this.announce('PULSO · '+pulse.count+(pulse.count===1?' ATORDOADO':' ATORDOADOS'),'escape');
          f.rescue=pulse.tick;
        }else if(emptyTick&&emptyTick!==f.emptyTick){
          this.announce('SEM ALVO · PULSO DISPONÍVEL','escape');f.emptyTick=emptyTick;
        }
        const zone=enemies.find(z=>z.shock)?.shock;
        if(zone&&zone.tick!==f.zone){
          this.tone([274,830,.46,'triangle'],.08);f.zone=zone.tick;
        }
        if(impact&&impact.tick!==f.slam){
          this.tone([130,31,.34,'sawtooth'],.07);f.slam=impact.tick;
        }
        if(interruptTick&&interruptTick!==f.interrupt){
          this.announce('VIGIA ATORDOADO','ready');f.interrupt=interruptTick;
        }
        if(pickup&&pickup.tick!==f.pickup){
          this.tone('ready',.04);f.pickup=pickup.tick;
          this.announce(pickup.kind==='med'?'KIT MÉDICO · +'+pickup.amount+' PV':'FUZIL RECARREGADO','ready');
        }
        if(s.tick>=(f.growl||0)){
          const close=s.outbreak.enemies.find(z=>distance(z,p)<5);
          if(close){
            const side=((close.x-p.x)*Math.cos(this.yaw)-(close.z-p.z)*Math.sin(this.yaw))/Math.max(1,distance(close,p));
            this.tone('growl',.053,clamp(side,-1,1));f.growl=s.tick+50;
          }
        }
      }
      if(s.gate?.remaining>0 && Math.ceil(s.gate.remaining)!==f.gateSecond)this.tone('armed',.035);
      f.gateSecond=Math.ceil(s.gate?.remaining||0);
      if (p.shotTick>f.shot) this.tone(combatOf(p).sound);
      if(p.equipTick>(f.equip??-1000))this.tone('equip',.038);
      if(p.hitTick>f.hit&&p.coverHitTick===p.hitTick){
        this.tone('coverHit',.06);this.marker('cover');
      }else if (p.critTick>f.crit) {this.tone('crit',.07); this.marker('crit');}
      else if (p.hitTick>f.hit) {this.tone('hit'); this.marker('hit');}
      const ready=(p.charge??0)>=100 && !p.ultimateUsed;
      if (ready && !f.ready) {this.tone('ready',.05); this.announce('ULTIMATE PRONTA','ready');}
      if (!ready && f.ready && p.alive) this.tone('ult',.06);
      f.ready=ready;
      for (const k of s.feed||[]) {
        if (k.id<=f.feed) continue;
        if (k.killer===p.id) {
          const victim=s.players.find(a=>a.id===k.victim);
          this.tone('kill',.08); this.marker('kill');
          this.announce((k.crit?'CRÍTICO · ':'')+'ELIMINOU '+escape(k.infected||victim?.name||'rival').toUpperCase(),'kill');
        } else if (k.assists?.some(a=>a.id===p.id)) {
          const assist=k.assists.find(a=>a.id===p.id);
          const reason={scan:'VARREDURA',heal:'CURA',shield:'COBERTURA',hologram:'ENGANO',damage:'DANO'};
          this.announce('ASSISTÊNCIA · '+(reason[assist.kind]||'EQUIPE'),'ready');
        } else if (k.victim===p.id) {
          const killer=s.players.find(a=>a.id===k.killer);
          this.announce(k.cause==='core'?'ELIMINADO PELA DETONAÇÃO':'ELIMINADO POR '+escape(killer?.name||'rival').toUpperCase(),'dead');
        }
      }
      if (p.damageTick>f.harm && s.detonation?.tick!==p.damageTick) this.tone('harm');
      if(p.reloadLeft>f.reload+.1)this.tone(reloadTones[p.weaponId]||tones.reload,.033);
      const seat=weaponOf(p).reload*(1-(WEAPON_MOTION[p.weaponId]||WEAPON_MOTION.service).in);
      if(p.weaponId===f.weapon&&f.reload>seat&&p.reloadLeft>0&&p.reloadLeft<=seat)this.tone('reload',.034);
      if(p.hero==='risco'&&p.cd1>f.cd1+.1)this.tone('vector',.07);
      else if (p.cd1>f.cd1+.1 || p.cd2>f.cd2+.1) this.tone('skill');
      if (this.phase!==s.phase && (s.phase==='live' || s.phase==='roundEnd'&&!s.detonation)) this.tone('round');
      for (const e of s.effects) {
        if (e.id<=f.effect) continue;
        if (e.kind==='ping') this.tone('ping',.035);
        if(e.kind==='shot'&&e.owner!==p.id){
          const d=distance(e,p);
          if(d<42){
            const yaw=p.id===this.localId?this.yaw:p.yaw||0;
            const pan=clamp(((e.x-p.x)*Math.cos(yaw)-(e.z-p.z)*Math.sin(yaw))/Math.max(1,d),-1,1);
            const volume=.037*Math.pow(1-d/42,1.7)+.004;
            this.tone(combatOf({weaponId:e.weaponId}).sound,volume,pan);
          }
        }
      }
    }
    f.feed=Math.max(f.feed||0,s.feed?.at(-1)?.id??0);
    Object.assign(f,{shot:p.shotTick,equip:p.equipTick,hit:p.hitTick,crit:p.critTick,harm:p.damageTick,reload:p.reloadLeft,weapon:p.weaponId,cd1:p.cd1,cd2:p.cd2,effect:Math.max(f.effect,s.effects.at(-1)?.id??0)});
    this.phase=s.phase;
    this.ui.cross.classList.toggle('hit',p.alive && s.tick-p.hitTick<9);
    this.drawFeed(s,p);
    const age=s.tick-p.damageTick,hurt=p.alive&&age>=0&&age<22;
    this.ui.game.classList.toggle('taking-damage',hurt);
    const arrow=this.ui.damageDirection,hasDirection=hurt&&Number.isFinite(p.damageDirection);
    arrow.hidden=!hasDirection;
    if(hasDirection){
      const heading=p.id===this.localId?this.yaw:p.yaw;
      arrow.style.setProperty('--damage-angle',((heading||0)-p.damageDirection*Math.PI/4)+'rad');
      arrow.style.opacity=String(this.reduceMotion?1:1-age/26);
    }
  }

  footAudio(s,listener){
    this.footMemory ||= new Map();
    if(this.footRound!==s.round){this.footMemory.clear();this.footRound=s.round;}
    for(const p of s.players){
      const tick=p.footTick??-1000,old=this.footMemory.get(p.id)??-1000;
      this.footMemory.set(p.id,tick);
      if(tick<=old||s.tick-tick>12||!p.alive)continue;
      const own=p.id===listener.id,d=distance(p,listener),range=p.footKind==='walk'?12:18;
      if(!own&&d>=range)continue;
      const yaw=listener.id===this.localId?this.yaw:listener.yaw||0;
      const pan=own?0:clamp(((p.x-listener.x)*Math.cos(yaw)-(p.z-listener.z)*Math.sin(yaw))/Math.max(1,d),-1,1);
      const key={walk:'footWalk',run:'footRun',land:'footLand',slide:'footSlide'}[p.footKind]||'footWalk';
      this.tone(key,own?.027:Math.max(.003,.032*(1-d/range)),pan);
    }
  }

  // Hit markers restart their animation on every confirmed hit; crits and eliminations look distinct.
  marker(kind) {
    const el=this.ui.hitmark;
    if (!el) return;
    el.className=''; void el.offsetWidth; el.className=kind;
  }

  announce(text,kind) {
    const el=this.ui.banner;
    if (!el) return;
    clearTimeout(this.bannerTimer);
    el.innerHTML='<span class="'+kind+'">'+text+'</span>';
    this.bannerTimer=setTimeout(()=>{el.innerHTML='';},kind==='escape'?1400:kind==='ready'?1600:2200);
  }

  drawFeed(s,me) {
    const find=id=>s.players.find(p=>p.id===id);
    const rows=(s.feed||[]).slice(-5).reverse().map(k=>{
      const a=find(k.killer),b=find(k.victim);
      if (k.cause==='core' && b) return '<div><b class="core-cause">NÚCLEO</b><i>›</i><b class="'+
        (b.team===me.team?'ally':'rival')+'">'+escape(b.name)+'</b></div>';
      if(k.infected)return '<div class="mine"><b class="ally">VOCÊ</b><i>'+(k.crit?'✛':'›')+'</i><b class="rival">'+escape(k.infected)+'</b></div>';
      if (!a || !b) return '';
      const side=p=>p.team===me.team?'ally':'rival', mine=k.killer===me.id||k.victim===me.id;
      return '<div class="'+(mine?'mine':'')+'"><b class="'+side(a)+'" style="--hero:'+HERO_INK[a.hero]+'">'+escape(a.name)+'</b>'+
        '<i title="'+(k.crit?'Crítico':'Eliminação')+'">'+(k.crit?'✛':'›')+'</i><b class="'+side(b)+'" style="--hero:'+HERO_INK[b.hero]+'">'+escape(b.name)+'</b>'+(WEAPONS[k.weaponId]?'<small>'+escape(WEAPONS[k.weaponId].name)+'</small>':'')+'</div>';
    }).join('');
    this.write('feed',rows);
  }

  drawBoard(s,me){
    if(!s||!me||this.ui.matchBoard.hidden)return;
    if(s.outbreak){
      this.write('matchBoard','<h2>CONTÁGIO · USINA CINZA</h2><p>'+me.kills+' eliminações · '+me.crits+' críticos · '+me.shots+' disparos</p>');
      return;
    }
    const team=side=>s.players.filter(p=>p.team===side).sort((a,b)=>b.kills-a.kills||a.deaths-b.deaths);
    const render=side=>'<section><h3>'+(side===me.team?'Sua equipe':'Rivais')+' <b>'+s.score[side]+'</b></h3>'+
      '<table><thead><tr><th scope="col">Operador</th><th scope="col" title="Eliminações">E</th><th scope="col" title="Mortes">M</th><th scope="col" title="Assistências">A</th></tr></thead><tbody>'+
      team(side).map(p=>'<tr'+(p.id===me.id?' class="own"':'')+'><th scope="row">'+escape(p.name)+(p.bot?' <small>BOT</small>':'')+'</th>'+
        '<td>'+p.kills+'</td><td>'+p.deaths+'</td><td>'+p.assists+'</td></tr>').join('')+'</tbody></table></section>';
    this.write('matchBoard','<h2>'+(s.range?'Campo de tiro':MODE_NAMES[s.mode])+'</h2>'+render(me.team)+(s.range?'':render(1-me.team)));
  }

  drawAllies(s,me){
    this.write('allies',s.players.filter(p=>p.team===me.team&&p.id!==me.id).map(p=>{
      const hp=Math.max(0,Math.ceil(p.hp)),capacity=HEROES[p.hero].hp;
      const status=!p.connected?'OFF':p.alive?String(hp):p.respawnLeft>0?Math.ceil(p.respawnLeft)+' s':'FORA';
      return '<div class="squad-row'+(!p.alive?' down':'')+'" style="--agent:'+HERO_INK[p.hero]+';--hp:'+Math.round(hp/capacity*100)+'%">'+
        '<span title="'+escape(p.name)+'">'+escape(p.name)+'</span><b>'+status+'</b></div>';
    }).join(''));
  }

  write(id,html) {
    if (this.hud.get(id)===html) return;
    this.hud.set(id,html); this.ui[id].innerHTML=html;
  }

  drawTacticalMap(s,me,sector){
    const parent=this.ui.game.querySelector('.game-ui');
    if(!this.tacticalMap){
      const panel=document.createElement('div');panel.className='tactical-map';
      const heading=document.createElement('span'),canvas=document.createElement('canvas');
      canvas.width=204;canvas.height=300;canvas.setAttribute('aria-label','Mapa tático: somente aliados e objetivos públicos');
      heading.textContent='MARÉ ALTA';panel.append(heading,canvas);parent.querySelector('.squad-hud').prepend(panel);
      const base=document.createElement('canvas');base.width=204;base.height=300;
      const ctx=base.getContext('2d'),sx=x=>(x+BOUNDS.x)*3,sz=z=>(z+BOUNDS.z)*3;
      if(s.outbreak&&ctx){
        ctx.fillStyle='#16171d';ctx.fillRect(0,0,204,300);
        for(const b of MILL){
          ctx.fillStyle=b.kind==='furnace'?'#ce7044':'#61585a';
          ctx.fillRect(102+(b.x-b.w/2)*4.8,228+(b.z-b.d/2)*4.8,b.w*4.8,b.d*4.8);
        }
        canvas.setAttribute('aria-label','Usina Cinza, objetivo e zumbis próximos');
      }else if(ctx){
        ctx.fillStyle='#111f2a';ctx.fillRect(0,0,204,300);
        const colors={lime:'#8dbb62',coral:'#c88a6d',aqua:'#6ca9b5'};
        for(const a of MAP_SECTORS){
          ctx.globalAlpha=.13;ctx.fillStyle=colors[a.ink];ctx.fillRect(sx(a.x-a.w/2),sz(a.z-a.d/2),a.w*3,a.d*3);
          ctx.globalAlpha=.3;ctx.strokeStyle=colors[a.ink];ctx.strokeRect(sx(a.x-a.w/2),sz(a.z-a.d/2),a.w*3,a.d*3);
        }
        ctx.globalAlpha=1;
        for(const hall of INTERIORS){ctx.strokeStyle='#9bb6bb';ctx.strokeRect(sx(hall.x-hall.w/2),sz(hall.z-hall.d/2),hall.w*3,hall.d*3);}
        for(const b of BLOCKS){ctx.fillStyle=b.kind==='barrier'?'#78909a':'#3e5360';ctx.fillRect(sx(b.x-b.w/2),sz(b.z-b.d/2),b.w*3,b.d*3);}
        ctx.fillStyle='#996b42';ctx.fillRect(sx(CATWALK.x-CATWALK.w/2),sz(CATWALK.z-STAIR_REACH),CATWALK.w*3,STAIR_REACH*6);
        ctx.fillStyle='#efb47c';ctx.fillRect(sx(CATWALK.x-CATWALK.w/2),sz(CATWALK.z-CATWALK.d/2),CATWALK.w*3,CATWALK.d*3);
        ctx.strokeStyle='#f1d6a3';ctx.strokeRect(sx(CATWALK.x-CATWALK.w/2),sz(CATWALK.z-CATWALK.d/2),CATWALK.w*3,CATWALK.d*3);
        ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 12px sans-serif';
        ctx.fillStyle='#b7ccd2';ctx.font='10px sans-serif';ctx.fillText('N',102,10);ctx.strokeStyle='#75909b';ctx.strokeRect(.5,.5,203,299);
      }
      this.tacticalMap={panel,heading,canvas,base,ctx:canvas.getContext('2d'),last:-Infinity};
    }
    const m=this.tacticalMap;
    m.panel.hidden=!me.alive||s.phase==='finished'||s.phase==='roundEnd';
    const label=s.outbreak?'Usina Cinza':walkSurface(me.x,me.z,me.y)>.18?CATWALK.name:interiorAt(me)?.name||sector?.name||'Maré Alta';
    if(m.heading.textContent!==label)m.heading.textContent=label;
    const now=performance.now();
    if(m.panel.hidden||!m.ctx||now-m.last<100)return;
    m.last=now;const g=m.ctx,x=v=>s.outbreak?102+v*4.8:(v+BOUNDS.x)*3,z=v=>s.outbreak?228+v*4.8:(v+BOUNDS.z)*3;
    g.clearRect(0,0,204,300);g.drawImage(m.base,0,0);
    if(s.outbreak){
      if(s.outbreak.route){
        g.save();g.beginPath();
        for(const pt of s.outbreak.route.points)g.lineTo(x(pt.x),z(pt.z));
        g.strokeStyle='#b9ff62';g.lineWidth=3;g.setLineDash([6,4]);g.stroke();
        g.restore();
      }
      for(const item of s.outbreak.supplies){
        const u=x(item.x),v=z(item.z);
        g.fillStyle=SUPPLY_INK[item.kind];
        if(item.kind==='med'){
          g.fillRect(u-5,v-1.5,10,3);g.fillRect(u-1.5,v-5,3,10);
        }else for(const offset of [-4,0,4])g.fillRect(u+offset-1,v-4,2,8);
      }
      for(const enemy of s.outbreak.enemies)if(distance(me,enemy)<14||enemy.shock){
        if(enemy.shock){
          const a=enemy.shock;
          g.beginPath();g.arc(x(a.x),z(a.z),IMPACT_RADIUS*4.8,0,Math.PI*2);
          g.fillStyle='#ff553575';g.fill();g.strokeStyle='#ffb35c';g.stroke();
        }
        if(enemy.type==='warden'){
          g.fillStyle=enemy.pulseUntil>s.tick?'#59edff':'#ff7d34';g.fillRect(x(enemy.x)-5,z(enemy.z)-5,10,10);
          g.strokeStyle='#fff4cd';g.strokeRect(x(enemy.x)-5,z(enemy.z)-5,10,10);
          continue;
        }
        g.fillStyle=enemy.pulseUntil>s.tick?'#59edff':enemy.wind?'#fff2a9':'#ff5949';
        g.beginPath();g.arc(x(enemy.x),z(enemy.z),3.6,0,Math.PI*2);g.fill();
      }
    }
    if(!s.gate?.open){g.fillStyle='#f0b878';g.fillRect(x(GATE.x-GATE.w/2),z(GATE.z-GATE.d/2),GATE.w*3,GATE.d*3);}
    if(s.mode==='ruptura'&&!s.range){
      g.textAlign='center';g.textBaseline='middle';g.font='bold 12px sans-serif';
      for(const site of SITES){
        g.strokeStyle=g.fillStyle=site.id==='A'?'#b9f279':'#ff987a';
        g.lineWidth=1.7;g.beginPath();g.arc(x(site.x),z(site.z),7,0,Math.PI*2);g.stroke();
        g.fillText(site.id,x(site.x),z(site.z));
      }
    }
    if(s.objective&&Number.isFinite(s.objective.x)&&Number.isFinite(s.objective.z)){
      g.strokeStyle=s.outbreak?(s.phase==='armed'?'#b9ff62':'#ff9861'):s.phase==='armed'?'#ff997c':'#ffe49b';g.lineWidth=2;g.beginPath();
      g.arc(x(s.objective.x),z(s.objective.z),Math.max(5,(s.objective.radius||2)*(s.outbreak?4.8:3)),0,Math.PI*2);g.stroke();}
    for(const e of s.effects||[])if(e.kind==='ping'&&e.team===me.team){
      g.strokeStyle='#83e4ff';g.lineWidth=1.5;g.save();g.translate(x(e.x),z(e.z));g.rotate(Math.PI/4);g.strokeRect(-3.5,-3.5,7,7);g.restore();}
    // No rival positions or hidden objective coordinates are drawn.
    for(const p of tacticalMapPlayers(s,me)){
      g.save();g.translate(x(p.x),z(p.z));g.rotate(-(p.self?this.yaw:p.yaw));
      g.fillStyle=p.self?'#ffffff':'#b9f279';
      if(p.y>.18){g.strokeStyle='#ffe2aa';g.lineWidth=1.4;g.strokeRect(-5.5,-6.5,11,13);}
      g.beginPath();g.moveTo(0,-6);g.lineTo(3.5,4);g.lineTo(0,2);g.lineTo(-3.5,4);g.closePath();g.fill();g.restore();
    }
  }

  drawHud(s,me) {
    const attack=me.team===s.attackTeam, role=attack?'ATAQUE':'DEFESA', enemy=1-me.team;
    const mode=s.mode || 'ruptura', rupture=mode==='ruptura';
    const phase=s.phase;
    if(this.ui.game.dataset.phase!==phase)this.ui.game.dataset.phase=phase;
    const imminent=(rupture||s.outbreak) && phase==='armed' && s.timeLeft<=CORE_BLAST.warning;
    const teamCard=(team,label,side)=>{
      const members=s.players.filter(p=>p.team===team);
      const alive=members.filter(p=>p.alive && p.connected!==false).length;
      const pips=members.map(p=>'<i class="'+(p.alive&&p.connected!==false?'alive':'out')+'"></i>').join('');
      return '<div class="team-score '+side+'"><div><span>'+label+'</span><span class="team-life" aria-label="'+
        alive+' de '+members.length+' vivos">'+pips+'</span></div><b>'+s.score[team]+'</b></div>';
    };
    const timerLabel=s.outbreak?(phase==='armed'?'EXPLOSÃO':phase==='live'?'INSTALAÇÃO':'FIM'):{prep:'PREPARAÇÃO',live:rupture?(attack?'ATAQUE':'DEFESA'):'EM DISPUTA',
      armed:'NÚCLEO '+(s.core?.site||''),roundEnd:'FIM DA RODADA',finished:'ENCERRADA'}[phase]||'INICIANDO';
    const clockClass=imminent?' danger':phase==='armed'?' armed':'';
    const timerBar=phase==='armed'?'<i class="timer-bar" aria-hidden="true" style="--fill:'+
      Math.ceil(clamp(s.timeLeft/(s.outbreak?.fuse||CORE_BLAST.fuse),0,1)*100)+'%"></i>':'';
    const range=s.range;
    const accuracy=(hits,shots)=>shots?Math.round(100*hits/shots)+'%':'—';
    if(range)this.write('score','<div class="team-score allies"><span>ACERTOS</span><b>'+me.hits+'</b></div>'+
      '<div class="match-clock"><span>PRECISÃO</span><strong>'+accuracy(me.hits,me.shots)+'</strong></div>'+
      '<div class="team-score rivals"><span>DISPAROS</span><b>'+me.shots+'</b></div>');
    else if(s.outbreak)this.write('score','<div class="team-score allies"><span>ABATES</span><b>'+me.kills+'</b></div>'+
      '<div class="match-clock'+clockClass+'"><span>'+timerLabel+'</span><strong>'+(phase==='roundEnd'?'—':clock(s.timeLeft))+'</strong>'+timerBar+'</div>'+
      '<div class="team-score rivals"><span>HORDA</span><b>'+s.outbreak.enemies.length+'</b></div>');
    else this.write('score',teamCard(me.team,'ALIADOS','allies')+'<div class="match-clock'+clockClass+'"><span>'+
      escape(timerLabel)+'</span><strong>'+clock(s.timeLeft)+'</strong>'+timerBar+'</div>'+teamCard(enemy,'RIVAIS','rivals'));
    const teamSize=s.teamSize || s.players.filter(p=>p.team===me.team).length;
    const matchInfo=rupture?'RODADA '+s.round+'/6':mode==='controle'?'120 PONTOS':mode==='matamata'?'30 ELIMINAÇÕES':'3 ENTREGAS';
    const sector=mapSector(me);
    const boss=s.outbreak?.enemies.find(z=>z.type==='warden');
    const bossVisible=boss&&(boss.shock||distance(boss,me)<19||s.tick-boss.damageTick<90);
    if(s.outbreak){
      const health=bossVisible?Math.ceil(boss.hp/boss.maxHp*100):0;
      this.write('status',bossVisible&&me.alive?
        '<span class="warden">VIGIA <i style="--life:'+health+'%"></i> '+health+'%</span>':
        '<span>CONTÁGIO</span><span>USINA CINZA</span><span>SOLO</span>');
    }
    else if(range)this.write('status','<span>CAMPO DE TIRO</span><span>'+me.crits+' críticos</span>');
    else {
      const net=this.net,lag=net?.unstable?'Reconectando':Number.isFinite(net?.ping)?net.ping+' ms'+
        (Number.isFinite(net.loss)?' · '+net.loss+'% de perda':''):'';
      this.write('status','<span>'+(s.format==='versus'?'VERSUS · ':'')+MODE_NAMES[mode].toUpperCase()+
        '</span><span>'+teamSize+'v'+teamSize+'</span><span>'+matchInfo+'</span>'+(lag?'<span>'+lag+'</span>':''));
    }
    this.drawTacticalMap(s,me,sector);
    this.drawAllies(s,me);
    this.drawBoard(s,me);
    const mate=s.players.find(p=>p.id!==me.id && p.team===me.team && p.alive && p.connected!==false);
    const p=!me.alive && mate ? mate : me, hero=HEROES[p.hero], weapon=weaponOf(p);
    const key=action=>keyName(this.bindings[action]);
    const hp=Math.max(0,Math.ceil(p.hp)), color=HERO_INK[p.hero];
    const pips=Math.ceil(hero.hp/25), full=clamp(hp,0,hero.hp);
    const bar=Array.from({length:pips},(_,i)=>{
      const size=Math.min(25,hero.hp-i*25);
      return '<i style="--f:'+clamp((full-i*25)/size,0,1)+';flex:'+size+'"></i>';
    }).join('');
    const low=hp/hero.hp<.35?' low':'';
    this.write('vitals','<div class="vitals-box'+low+'" style="--hero:'+color+'">'+
      (p.id!==me.id?'<span class="observing" title="'+escape(p.name)+'">OBSERVANDO · '+escape(p.name)+'</span>':'')+
      '<div class="vitals-meta"><b>'+hero.name.toUpperCase()+'</b><span class="credit-label">'+(s.outbreak?'SOLO':(me.credits??0)+' CR')+'</span></div>'+
      '<div class="vitals-value"><strong>'+hp+'</strong><span>/ '+hero.hp+' PV</span></div>'+
      '<div class="pips" aria-hidden="true">'+bar+'</div></div>');
    const skill=(i,label)=>{
      const left=p['cd'+i]||0,total=hero.cooldowns[i-1];
      const fill=Math.round((1-clamp(left/total,0,1))*20)*5;
      return '<div class="skill'+(left>0?' cooling':'')+'" title="'+escape(label)+'" style="--fill:'+fill+
        '%;--hero:'+color+'"><div><kbd>'+key('skill'+i)+'</kbd><b>'+(left>0?Math.ceil(left)+'s':'PRONTA')+
        '</b></div><span>'+escape(label)+'</span></div>';
    };
    this.write('skills',range?'':skill(1,s.outbreak&&p.hero==='iris'?'Autocura':hero.skills[0])+skill(2,hero.skills[1]));
    const reloading=p.reloadLeft>0, ammo=Number(p.ammo)||0;
    const ammoState=reloading?' reloading':!ammo?' empty':ammo<=Math.ceil(weapon.ammo*.25)?' low':'';
    const ammoFill=Math.round((reloading?1-clamp(p.reloadLeft/weapon.reload,0,1):clamp(ammo/weapon.ammo,0,1))*20)*5;
    const ammoLabel=reloading?'RECARREGANDO':!ammo?'SEM MUNIÇÃO':'';
    this.write('loadout','<div class="ammo'+ammoState+'"><small>'+escape(weapon.name.toUpperCase())+
      '</small><div class="ammo-value"><strong>'+ammo+'</strong><span>/ '+weapon.ammo+
      '</span></div><i aria-hidden="true" class="ammo-bar" style="--fill:'+ammoFill+'%"></i>'+
      (ammoLabel?'<span class="ammo-state">'+ammoLabel+'</span>':'')+'</div>'+(p.slot===2||p.weaponId!=='service'?'<div class="weapon-slots"><span class="'+(p.slot!==2?'active':'')+'">1 · '+escape(WEAPONS[p.slot===2?p.holsteredWeapon:p.weaponId]?.name||'Principal')+'</span><span class="'+(p.slot===2?'active':'')+'">2 · Pistola de serviço</span></div>':''));
    const charge=Math.floor(p.charge??0),ready=charge>=100 && !p.ultimateUsed;
    const ultText=p.ultimateUsed?'Usada':ready?'Pronta':charge+'%';
    this.write('ult','<div class="ultring'+(ready?' ready':'')+(p.ultimateUsed?' spent':'')+
      '" style="--u:'+(p.ultimateUsed?0:charge)+';--hero:'+color+'" title="'+escape(hero.ultimate||'Ultimate')+
      '" aria-label="'+escape(hero.ultimate||'Ultimate')+' · '+ultText+'"><div><b>'+ultText+'</b><kbd>'+
      key('ultimate')+'</kbd></div></div><small>'+escape(hero.ultimate||'Ultimate')+'</small>');
    const use='<kbd>'+key('interact')+'</kbd>';
    const site=SITES.find(site=>distance(site,me)<=2);
    const detonated=phase==='roundEnd' && !!s.detonation;
    const showResult=detonated && blastAge(s)>=.88;
    const alert=imminent?'DETONAÇÃO IMINENTE':showResult?(s.outbreak?'USINA DESTRUÍDA':'NÚCLEO DETONADO'):'';
    this.ui.coreAlert.hidden=!alert;
    this.write('coreAlert',alert);
    let interaction='',brief='';
    const held=this.keys.has(this.bindings.interact);
    const value=s.outbreak?(phase==='live'&&s.outbreak.plant>0?s.outbreak.plant/3:null):interactionProgress(s,me,held);
    const progress=value===null?null:Math.round(value*100);
    if(s.outbreak){
      if(!s.objective)interaction=escape(s.reason);
      else if(phase==='armed'){
        const {route,pulse}=s.outbreak;
        interaction=route?'<strong>EXTRAÇÃO</strong> · '+bearing(me,route.points[1],this.yaw,Math.ceil(route.length)):
          '<strong>ROTA BLOQUEADA</strong> · Procure outra passagem';
        brief=pulse?'Entre no círculo verde antes da explosão':
          use+' Pulso · Atordoa em '+PULSE_RADIUS+' m · 1 uso';
      }else{
        const near=distance(me,s.objective)<=s.objective.radius;
        interaction=near?'Segure '+use+' por 3 s para plantar a bomba':'<strong>VÁ AO FORNO 03</strong> · '+bearing(me,s.objective,this.yaw);
        brief=near?'Fique no círculo, sem atirar nem recarregar':bossVisible?'Dois críticos durante a carga interrompem o Vigia':'Elimine os zumbis e plante a bomba no círculo laranja';
      }
      if(s.objective&&boss?.shock){
        const danger=distance(me,boss.shock)<=IMPACT_RADIUS;
        brief='<b class="impact-warning">'+(danger?'SAIA DO CÍRCULO VERMELHO':'FORA DO ALCANCE')+' · '+boss.shock.left.toFixed(1).replace('.',',')+' s</b>';
      }
    }else if(range){
      const stats=range.byWeapon[me.weaponId];
      interaction='<kbd>B</kbd> Trocar ou reabastecer arma · <kbd>'+key('inspect')+'</kbd> Inspecionar';
      brief=stats?escape(weapon.name)+' · '+stats.hits+'/'+stats.shots+' · '+accuracy(stats.hits,stats.shots):'Acerte os alvos móveis';
    }else if (!this.gotSnapshot) interaction='Conectando à arena…';
    else if (phase==='finished') interaction=this.net?'Confirmando resultado da partida…':escape(s.message);
    else if (detonated) {
      if (showResult) interaction='<strong>VITÓRIA DOS ATACANTES</strong> · REATOR '+escape(s.detonation.site)+
        ' · '+(s.lastWinner===me.team?'RODADA VENCIDA':'RODADA PERDIDA');
    } else if (phase==='roundEnd') interaction='<strong>'+(s.lastWinner===me.team?'RODADA VENCIDA':'RODADA PERDIDA')+'</strong><br>'+escape(s.reason);
    else if (!me.alive) interaction=rupture?'ELIMINADO · Aguarde a próxima rodada':'RETORNO À BASE · '+Math.ceil(me.respawnLeft || 0)+' s';
    else if (phase==='prep') {
      const mission=mode==='controle'?'Ocupe a zona ativa':mode==='extracao'?'Traga a cápsula à sua base':mode==='matamata'?'Elimine os rivais':attack?'Instale o Núcleo em A ou B':'Defenda os reatores A e B';
      interaction='<strong>PREPARAÇÃO</strong> · '+mission;
      const available=HERO_KEYS.map((hero,i)=>hero===me.hero||s.players.some(a=>a.id!==me.id && a.team===me.team && a.hero===hero && !(s.format==='versus'&&a.bot))?null:(i+1)+' '+HEROES[hero].name).filter(Boolean);
      if(available.length>1)brief='Trocar operador · '+available.join(' · ');
    } else if (mode==='controle') {
      const zone=s.control;
      const owner=zone.occupancy==='contested'?'EM DISPUTA':zone.occupancy===me.team?'SOB CONTROLE ALIADO':zone.occupancy===enemy?'SOB CONTROLE RIVAL':'LIVRE';
      interaction='<strong>SETOR '+escape(zone.zone.toUpperCase())+'</strong> · '+owner;
      if (s.objective) brief='Ocupe o setor · '+bearing(me,s.objective,this.yaw);
      if (zone.next && zone.rotationLeft<=10) brief+=' · Próximo setor '+escape(zone.next)+' em '+Math.ceil(zone.rotationLeft)+' s';
    } else if (mode==='extracao') {
      const capsule=s.capsule;
      if (capsule.status==='waiting') interaction='NOVA CÁPSULA EM '+Math.ceil(capsule.returnLeft)+' s';
      else if (capsule.status==='carried') {
        if (capsule.carrier===me.id) interaction='<strong>CÁPSULA COM VOCÊ</strong> · Entregue na sua base';
        else if (capsule.carrier) interaction='Proteja '+escape(s.players.find(p=>p.id===capsule.carrier)?.name || 'o portador');
        else interaction='Cápsula com os rivais · Intercepte a entrega';
        if (capsule.carrier && s.base) brief='Base aliada · '+bearing(me,s.base,this.yaw);
      } else {
        const near=itemDistance(me,capsule)<=2;
        interaction=near?use+' Recolher cápsula':'CÁPSULA LIVRE · '+bearing(me,capsule,this.yaw);
        if (capsule.status==='dropped') brief='Retorno ao terminal em '+Math.ceil(capsule.returnLeft)+' s';
      }
    } else if(mode==='matamata'){
      brief=me.protectedUntil>s.tick?'Proteção de renascimento · termina ao atacar':'Cada eliminação soma um ponto para a equipe.';
    } else if (s.interact?.id===me.id) {
      interaction=use+' '+(s.interact.kind==='plant'?'Instalando Núcleo':'Neutralizando Núcleo');
      if(s.interact.kind==='defuse'){
        const needed=CORE_BLAST.defuse*(1-s.interact.progress);
        brief='Desarme em '+needed.toFixed(1).replace('.',',')+' s';
      }
    } else if (phase==='armed') {
      if(!attack&&itemDistance(me,s.core)<=2)
        interaction=s.timeLeft>=CORE_BLAST.defuse?'Segure '+use+' por 5 s para neutralizar':'Tempo insuficiente para desarmar · recue';
      else {
        interaction='NÚCLEO ATIVO · REATOR '+escape(s.core.site);
        if(!attack)brief=s.timeLeft<CORE_BLAST.defuse?'Tempo insuficiente para desarmar · recue':
          'Reator '+escape(s.core.site)+' · '+bearing(me,s.core,this.yaw)+' · desarme de 5 s';
      }
    } else if (attack && s.core.carrier===me.id) {
      interaction=site?'Segure '+use+' para instalar no reator '+site.id:'<strong>NÚCLEO COM VOCÊ</strong> · Alcance A ou B';
    } else if (attack && !s.core.carrier && itemDistance(me,s.core)<=2) interaction=use+' Recolher Núcleo';
    if (!range && rupture && !brief && phase==='live' && me.alive) {
      if (!attack) brief='Defenda os reatores A e B.';
      else if (s.core.carrier && s.core.carrier!==me.id) brief='Seu aliado leva o Núcleo. Acompanhe-o até A ou B.';
      else if (!s.core.carrier) brief='Núcleo livre · '+Math.round(distance(me,s.core))+' m';
    }
    if(!range && rupture && me.alive && ['live','armed'].includes(phase)){
      const gate=s.gate;
      if(gate?.remaining)brief='ALARME · Comporta abrindo em '+Math.ceil(gate.remaining)+' s';
      else if(gate && !gate.open && distance(me,TERMINAL)<=1.85 && !s.interact){
        interaction='Segure '+use+' para abrir a comporta';
      }
    }
    if (me.alive && !p.ammo && !p.reloadLeft && ['live','armed'].includes(phase)) {
      const reloadHint='<kbd>'+key('reload')+'</kbd> Recarregar';
      if (!interaction||range) interaction=reloadHint+(range?' · '+interaction:'');
      else brief+=(brief?' · ':'')+reloadHint;
    }
    const intro=performance.now()-this.beginAt<18000 && s.round===1;
    if (intro && !s.outbreak && me.alive && !['finished','roundEnd'].includes(phase)) {
      const movement=['forward','left','back','right'].map(key).join('');
      const aim=this.locked?'Mouse para mirar':'Clique para mirar · Arraste ou use as setas';
      brief+=(brief?'<br>':'')+movement+' move · '+aim+' · '+key('aim')+' mira de precisão · Esc menu';
    }
    this.write('brief',brief);
    if(progress!==null && interaction)interaction+='<div class="objective-meter" role="progressbar" aria-label="Progresso da interação" aria-valuenow="'+
      progress+'"><i style="--fill:'+progress+'%"></i><b>'+progress+'%</b></div>';
    const dropped=me.alive&&['live','armed'].includes(phase)&&s.effects.find(e=>e.kind==='weapon-drop'&&itemDistance(e,me)<=1.7);
    if(dropped&&WEAPONS[dropped.weaponId])interaction+=(interaction?'<br>':'')+'<kbd>'+key('pickup')+'</kbd> Recolher '+escape(WEAPONS[dropped.weaponId].name)+' · '+dropped.ammo+' munições';
    this.write('interaction',interaction);
    const stamina=Math.round(clamp(me.stamina??100,0,100)),motion=me.moveMode||'normal';
    this.ui.game.dataset.moveMode=motion;
    let meter=this.ui.game.querySelector('.movement-meter');
    if(!meter){meter=document.createElement('div');meter.className='movement-meter';meter.setAttribute('aria-hidden','true');this.ui.game.querySelector('.game-ui').append(meter);}
    const moveKey=stamina+'|'+motion;
    if(this.hud.get('movementMeter')!==moveKey){
      this.hud.set('movementMeter',moveKey);
      meter.innerHTML='<span>'+({normal:'ENERGIA',sprint:'CORRIDA',quiet:'SILENCIOSO',crouch:'AGACHADO',slide:'DESLIZANDO',vault:'TRANSPONDO'}[motion]||'ENERGIA')+'</span><i style="--energy:'+stamina+'%"></i><b>'+stamina+'%</b>';
    }
    meter.hidden=!me.alive||phase==='prep'||phase==='roundEnd'||phase==='finished'||(stamina===100&&motion==='normal');
    const spread=combatSpread(me);
    const gap=Math.round(18+Math.min(.12,spread)*320);
    // Short bars converge under the reticle even with a fixed ADS dot.
    const drift=Math.min(24,Math.ceil(spread*520+(me.recoilPitch||0)*100));
    const offset=me.alive&&!me.reloadLeft&&(phase==='live'||phase==='armed')?drift:0;
    if(this.hud.get('drift')!==offset){
      this.hud.set('drift',offset);
      this.ui.cross.classList.toggle('recovering',offset>0);
      this.ui.cross.style.setProperty('--drift',offset+'px');
    }
    if(this.hud.get('crossGap')!==gap){this.hud.set('crossGap',gap);this.ui.cross.style.setProperty('--combat-cross',gap+'px');}
    this.ui.cross.hidden=!me.alive || phase==='roundEnd' || phase==='finished';
    this.ui.ult.hidden=!!range||phase==='roundEnd' || phase==='finished';
  }
}
