// Hits above this height on a 1.8 m operator count as critical (head) hits.
export const HEAD_HEIGHT = 1.42;
// Playable area: 68 x 100 m. The original station core sits at the centre; the expansion adds an
// attacker staging yard (+z), two long flanking routes and a deeper defender sector (-z).
export const BOUNDS = { x: 34, z: 50 };
export const GATE = {x:6.2,z:-3.85,w:.7,d:7.8,h:3.25};
export const TERMINAL = {x:0,z:-1.25};
export const SITES = [{ id: 'A', x: -15, z: -22 }, { id: 'B', x: 15, z: -22 }];
export const CORE_BLAST = Object.freeze({
  fuse: 35, plant:3, defuse:5, warning: 5, radius: 22, damage: 640, push: 19, pushTime: .55, aftermath: 7
});
export const MODE_LIMITS = { ruptura: 4, controle: 120, extracao: 3, matamata:30 };
export const DEATHMATCH = Object.freeze({duration:300,respawn:3,protection:1.25});
export const CAPSULE_SPAWN = { x: 0, z: -.7 };
export const CONTROL_ZONES = [
  ...SITES.map(site => ({ x: site.x, z: site.z, label: site.id, radius: 3.4 })),
  { ...CAPSULE_SPAWN, label: 'Passarela', radius: 3.4 }
];
export const DELIVERY_BASES = [41, -40].map(z => ({ x: 0, z, radius: 3, label: 'Base aliada' }));
export const SPAWNS = [
  [{ x: -1.5, z: 46 }, { x: 1.5, z: 46 }, { x: 0, z: 48.5 }],
  [{ x: -1.5, z: -46 }, { x: 1.5, z: -46 }, { x: 0, z: -48.5 }]
];
// The Rupture core waits in the attacker yard, just ahead of their spawn.
export const CORE_SPAWN = { x: 0, z: 45.5 };

export const HEROES = {
  duna: { name: 'Duna', hp: 320, ammo: 12, skills: ['Placa inclinada', 'Tranco'],
    weapon: 'Conversor de fragmentos', damage: 18, cadence: 0.39, reload: 1.65, cooldowns: [12, 10],
    crit: 1.5, ultRate: 5, ultimate: 'Corredor de cobertura' },
  risco: { name: 'Risco', hp: 210, ammo: 27, skills: ['Passo vetorial', 'Prisma'],
    weapon: 'Carabina de rajadas', damage: 30, cadence: 0.34, reload: 1.55, cooldowns: [8, 14],
    crit: 1.75, ultRate: 6, ultimate: 'Eco do prisma' },
  iris: { name: 'Íris', hp: 230, ammo: 16, skills: ['Elo vital', 'Anel de fluxo'],
    weapon: 'Pistola de arco', damage: 41, cadence: 0.23, reload: 1.4, cooldowns: [10, 15],
    crit: 1.75, ultRate: 4, ultimate: 'Maré vital' },
  nexo: { name: 'Nexo', hp: 220, ammo: 12, skills: ['Varredura', 'Passo curto'],
    weapon: 'Pistola de serviço', damage: 24, cadence: .35, reload: 1.35, cooldowns: [12, 9],
    crit: 1.6, ultRate: 5, ultimate: 'Circuito de avanço' }
};


export const ECONOMY = Object.freeze({start:1200,cap:9000,kill:300,win:1400,loss:1000,lossStep:200,lossCap:600,objective:300});
export const WEAPONS = Object.freeze({
  service: Object.freeze({name:'Pistola de serviço',price:0,category:'Pistola',model:'iris',ammo:12,damage:24,cadence:.35,reload:1.35,crit:1.6,range:45,pellets:1,burst:1}),
  arc: Object.freeze({name:'Pistola de arco',price:650,category:'Pistola',model:'iris',ammo:16,damage:38,cadence:.23,reload:1.4,crit:1.75,range:65,pellets:1,burst:1}),
  fragment: Object.freeze({name:'Conversor de fragmentos',price:950,category:'Escopeta',model:'duna',ammo:12,damage:19,cadence:.39,reload:1.65,crit:1.5,range:16,pellets:5,burst:1}),
  carbine: Object.freeze({name:'Carabina de rajadas',price:1500,category:'Carabina',model:'risco',ammo:27,damage:30,cadence:.34,reload:1.55,crit:1.75,range:65,pellets:1,burst:3}),
  smg:Object.freeze({"name":"Pulso V9","price":1150,"category":"Submetralhadora","model":"risco","ammo":32,"damage":21,"cadence":0.105,"reload":1.45,"crit":1.5,"range":32,"pellets":1,"burst":1}),
  assault:Object.freeze({"name":"Sentinela AR","price":2200,"category":"Rifle automático","model":"risco","ammo":30,"damage":33,"cadence":0.16,"reload":1.85,"crit":1.65,"range":65,"pellets":1,"burst":1}),
  marksman:Object.freeze({"name":"Horizonte","price":3000,"category":"Rifle de precisão","model":"risco","ammo":5,"damage":110,"cadence":1.1,"reload":2.35,"crit":2,"range":100,"pellets":1,"burst":1}),
  heavy:Object.freeze({"name":"Titã","price":2850,"category":"Metralhadora pesada","model":"duna","ammo":64,"damage":25,"cadence":0.125,"reload":3.1,"crit":1.45,"range":55,"pellets":1,"burst":1})
});
// Fictional gameplay tuning, in radians. The first settled stationary shot retains its accuracy.
export const RANGE_TARGET_BODY=Object.freeze({y:1.12,w:.77,h:.85,d:.77});
export const RANGE_TARGET_HEAD=Object.freeze({y:1.64,w:.44,h:.32,d:.77});
export const COMBAT_PROFILES=Object.freeze({
  service:Object.freeze({move:.018,air:.042,recoil:.013,settle:.10,cap:.045,ads:.58,label:'Precisão equilibrada',sound:'service'}),
  arc:Object.freeze({move:.014,air:.034,recoil:.010,settle:.12,cap:.040,ads:.50,label:'Recuo leve',sound:'arc'}),
  fragment:Object.freeze({move:.026,air:.055,recoil:.024,settle:.13,cap:.075,ads:.72,label:'Impacto alto · curta distância',sound:'fragment'}),
  carbine:Object.freeze({move:.025,air:.060,recoil:.012,settle:.085,cap:.065,ads:.46,cover:3.25,label:'Rajadas · melhor com mira',sound:'carbine'}),
  smg:Object.freeze({"move":0.018,"air":0.052,"recoil":0.012,"settle":0.07,"cap":0.072,"ads":0.68,"mobility":1.06,"aimSpeed":0.84,"label":"Ágil · curto alcance","sound":"smg"}),
  assault:Object.freeze({"move":0.027,"air":0.064,"recoil":0.017,"settle":0.09,"cap":0.085,"ads":0.47,"cover":3.4,"mobility":0.94,"aimSpeed":0.7,"label":"Automático · versátil","sound":"assault"}),
  marksman:Object.freeze({"move":0.075,"air":0.12,"recoil":0.055,"settle":0.15,"cap":0.095,"ads":0.26,"cover":4.2,"mobility":0.88,"aimSpeed":0.53,"label":"Mira ampliada · tiro lento","sound":"marksman"}),
  heavy:Object.freeze({"move":0.045,"air":0.085,"recoil":0.02,"settle":0.1,"cap":0.12,"ads":0.57,"cover":3.6,"mobility":0.77,"aimSpeed":0.58,"label":"Munição alta · mobilidade baixa","sound":"heavy"})
});
export const combatOf=p=>Object.hasOwn(COMBAT_PROFILES,p?.weaponId)?COMBAT_PROFILES[p.weaponId]:COMBAT_PROFILES.service;
// Locomotion is host-authoritative, including the same stance dimensions used by the renderer.
export const MOVEMENT=Object.freeze({walk:5.5,sprint:7.5,quiet:2.75,crouch:2.35,staminaMax:100,drain:18,recover:24});
export const stanceScale=p=>1-.34*Math.max(0,Math.min(1,Number(p?.crouchAmount)||0));
export const eyeHeight=p=>1.55*stanceScale(p);
export const bodyHeight=p=>1.8*stanceScale(p);
export function combatSpread(p){
  const c=combatOf(p);
  const motion=Math.max(0,Math.min(1,Number(p?.combatMove)||0));
  const recoil=Math.max(0,Math.min(c.cap,Number(p?.recoilPitch)||0));
  const airborne=p&&isAirborne(p);
  return (motion*c.move+(airborne?c.air:0)+recoil*.28)*(p?.aim?c.ads:1)*(p?.crouchAmount>.9&&!airborne?.8:1);
}
export const weaponOf = p => Object.hasOwn(WEAPONS,p?.weaponId)?WEAPONS[p.weaponId]:WEAPONS.service;
export const canBuy = (s,p) => !!(p?.connected && ((s.phase==='prep'||s.range) && p.alive ||
  s.mode!=='ruptura' && s.phase==='live' && !p.alive && p.respawnLeft>0));

const palette = { building: '#536d76', tank: '#54848a', crate: '#a17850', barrier: '#819398' };
function block(id, kind, x, z, w, d, h, label) {
  return { id, kind, x, z, w, d, h, color: palette[kind], ...(label && { label }),
    ...(kind==='crate' && id!=='terminal' && { permeable:true }) };
}
// Both retake routes go around this sealed maintenance building.
export const REACTOR_DIVIDER = block('manutencao-reatores', 'building', 0, -26.6, 10.2, 20, 6.2,
  ['MANUTENÇÃO', 'ROTA NORTE / PASSARELA', 'M1']);

// Accessible logistics and machinery halls. The roof is elevated and blocks rays,
// but is deliberately excluded from the ground-level navigation obstacles.
export const INTERIORS=Object.freeze([
 Object.freeze({id:'galpao-embarque-o',name:'Galpão E1 · Logística',code:'E1',x:-14,z:33,w:9,d:6,h:5.2,door:3.6,ink:'lime'}),
 Object.freeze({id:'galpao-embarque-l',name:'Galpão E2 · Suprimentos',code:'E2',x:14,z:33,w:9,d:6,h:4.8,door:3.6,ink:'coral'}),
 Object.freeze({id:'armazem-oeste',name:'W3 · Armazém costeiro',code:'W3',x:-27,z:7,w:5,d:14,h:5.5,door:3.4,ink:'lime',theme:'warehouse'}),
 Object.freeze({id:'casa-bombas',name:'L4 · Casa de bombas',code:'L4',x:27,z:6,w:5,d:12,h:4.8,door:3.4,ink:'coral',theme:'pump'})
]);
export function interiorAt(p){
 return INTERIORS.find(b=>Math.abs(p.x-b.x)<b.w/2-.25&&Math.abs(p.z-b.z)<b.d/2-.25)||null;
}
function hallSolids(b){
 const t=.28,wing=(b.w-b.door)/2;
 const walls=[];
 const make=(suffix,x,z,w,d,h,kind='interior-wall')=>({...block(b.id+'-'+suffix,kind,x,z,w,d,h),color:'#536d76',hall:b.id});
 for(const side of [-1,1]){
   walls.push(make('lateral'+side,b.x+side*(b.w/2-t/2),b.z,t,b.d,b.h));
   for(const wingSide of [-1,1])walls.push(make('entrada'+side+'-'+wingSide,b.x+wingSide*(b.door/2+wing/2),b.z+side*(b.d/2-t/2),wing,t,b.h));
 }
 // Single offset storage bay; the central 3.6 m aisle stays clear.
 if(!b.theme)walls.push(make('estoque',b.x+Math.sign(b.x)*3.05,b.z,1.25,1.8,1.65,'crate'));
 else for(const z of [b.z-b.d*.22,b.z+b.d*.22])walls.push(make('equipamento-'+z,b.x+Math.sign(b.x)*1.85,z,.55,1.6,1.65,b.theme==='pump'?'machine':'crate'));
 return walls;
}
export const INTERIOR_OVERHEAD=Object.freeze(INTERIORS.flatMap(b=>[
 {...block(b.id+'-telhado','interior-roof',b.x,b.z,b.w,b.d,.24),y:b.h-.24},
 ...[-1,1].map(side=>({...block(b.id+'-verga'+side,'interior-roof',b.x,b.z+side*(b.d/2-.14),b.door,.28,b.h-3.15),y:3.15}))
]));
// Keep the west aisle between the tower and the sealed core wide enough for navigation.
export const CONTROL_TOWER=block('torre-controle','tower',-9.25,-35,4.6,4.3,12);

export const BLOCKS = [
  block('armazem-cais', 'building', -6.2, 5, 4.4, 12, 4.7),
  block('oficina', 'building', 6.2, 5.5, 4.4, 11, 4.3),
  block('controle-a', 'building', -5.8, -11.5, 4, 7.5, 5.1, ['CONTROLE', 'SETOR OESTE  /  PASSARELA', 'C1']),
  block('controle-b', 'building', 5.8, -11.5, 4, 7.5, 4.6, ['CONTROLE', 'SETOR LESTE  /  PASSARELA', 'C2']),
  block('carga-cais', 'crate', -14.8, 8, 3.8, 3.1, 2.5),
  block('carga-dupla', 'crate', -17.5, -2.2, 2.8, 4.2, 3.1),
  block('carga-baixa', 'barrier', -10.4, -0.7, 2.5, 1.2, 1.12),
  block('turbina-sul', 'tank', 15.8, 9.2, 3.5, 3.5, 3.8),
  block('turbina-norte', 'tank', 16.6, -1.4, 3.4, 3.4, 3.6),
  block('painel-turbinas', 'barrier', 10.1, 1.6, 2.4, 1.2, 1.4),
  block('terminal', 'crate', 0, -3, 2.8, 2.6, 2.8),
  // Two offset equipment bays shelter the ground routes from the raised deck.
  ...[-1,1].flatMap(side => {
    const flank=side<0?'o':'l';
    return [
      block('painel-patio-'+flank,'machine',side*3.9,20.55,1.75,1.42,2.85),
      block('cobertura-patio-central-'+flank,'barrier',side*5.1,15.5,2.45,1.05,1.25)
    ];
  }),
  // Flanking cover: symmetrical approaches, outside the spawn and objective circles.
  block('cobertura-cais-s', 'barrier', -14, 17.5, 2.8, 1.25, 1.25),
  block('cobertura-cais-n', 'barrier', -14, -17.5, 2.8, 1.25, 1.25),
  block('cobertura-turbina-s', 'barrier', 14, 17.5, 2.8, 1.25, 1.25),
  block('cobertura-turbina-n', 'barrier', 14, -17.5, 2.8, 1.25, 1.25),

  // Attacker staging yard: two sheds form a central choke with flanking alleys.
  ...INTERIORS.flatMap(hallSolids),
  block('arco-carga-o', 'crate', -4.6, 30, 2.6, 2.6, 2.8),
  block('arco-carga-l', 'crate', 4.6, 30, 2.6, 2.6, 2.8),
  block('barreira-patio-o', 'barrier', -7, 40, 3.5, 1.2, 1.3),
  block('barreira-patio-l', 'barrier', 7, 40, 3.5, 1.2, 1.3),
  block('pilha-cais-sul', 'crate', -26, 38, 3, 6, 2.6),
  block('carga-cais-sul', 'crate', -29.5, 27, 3.6, 3, 3.1),
  block('tanque-patio', 'tank', 26, 40, 3.5, 3.5, 4),
  block('tanque-patio-2', 'tank', 29, 29, 3.4, 3.4, 3.6),
  block('cobertura-patio-l', 'barrier', 22, 22, 2.8, 1.25, 1.25),
  block('cobertura-patio-o', 'barrier', -22, 22, 2.8, 1.25, 1.25),

  // Western quay flank and eastern pump-house flank.
  block('carga-oeste', 'crate', -24, -7, 3, 3, 2.6),
  block('cobertura-oeste', 'barrier', -30.5, -2, 2.6, 1.2, 1.2),
  block('carga-oeste-sul', 'crate', -30, 18, 3.2, 3.2, 2.8),
  block('turbina-leste', 'tank', 25, -5, 3.4, 3.4, 3.8),
  block('cobertura-leste', 'barrier', 30.5, 16, 2.6, 1.2, 1.2),

  // Defender sector: reactors frame the sites; the control tower anchors the back line.
  block('reator-a', 'reactor', -21.9, -14, 4.2, 4.2, 12),
  block('reator-b1', 'reactor', 22, -14, 2.6, 2.6, 10),
  block('reator-b2', 'reactor', 23, -18, 2.6, 2.6, 12),
  CONTROL_TOWER,
  REACTOR_DIVIDER,
  block('carga-reator-b', 'crate', 8, -31, 3, 3, 2.7),
  block('oficina-norte', 'building', 18, -35, 8, 5, 4.6, ['OFICINA', 'REATOR B  /  APOIO', 'N2']),
  block('carga-reator-a', 'crate', -22, -30, 3.5, 3, 2.8),
  block('cobertura-site-a', 'barrier', -9, -24, 2.8, 1.25, 1.25),
  block('cobertura-site-b', 'barrier', 9, -24, 2.8, 1.25, 1.25),
  block('galpao-defesa-o', 'building', -17, -44, 8, 5, 5, ['DEFESA', 'BASE  /  NORTE', 'D1']),
  block('galpao-defesa-l', 'building', 17, -44, 8, 5, 4.6, ['DEFESA', 'BASE  /  NORTE', 'D2']),
  block('barreira-defesa-o', 'barrier', -7, -41, 3.5, 1.2, 1.3),
  block('barreira-defesa-l', 'barrier', 7, -41, 3.5, 1.2, 1.3)
];

// Pátio de Carga. The playable deck has clearance underneath and two stair flights.
export const CATWALK = Object.freeze({ x:0, z:24.8, w:3.4, d:6.8, y:2.64, name:'Passarela de carga' });
const TREADS = 12, RISE = CATWALK.y / TREADS, RUN = .32, DECK_THICKNESS = .22;
const CATWALK_EDGE = CATWALK.d / 2;
export const STAIR_REACH = CATWALK_EDGE + TREADS * RUN;
export const STEP_HEIGHT = .23;
const steel = (kind,x,y,z,w,h,d) => ({kind,x,y,z,w,h,d});
const deck = steel('deck',0,CATWALK.y-DECK_THICKNESS,CATWALK.z,CATWALK.w,DECK_THICKNESS,CATWALK.d);
const stairs = [-1,1].flatMap(end => Array.from({length:TREADS}, (_,n) => {
  const y = CATWALK.y - n * RISE;
  const z = CATWALK.z + end * (CATWALK_EDGE + (n+.5) * RUN);
  return [
    steel('step',0,0,z,CATWALK.w,y,RUN),
    ...[-1,1].map(side=>steel('rail',side*CATWALK.w/2,y,z,.1,.86,RUN))
  ];
}).flat());
export const CATWALK_SOLIDS = Object.freeze([
  deck,
  ...[-1,1].flatMap(side=>[
    steel('rail',side*CATWALK.w/2,CATWALK.y,CATWALK.z,.1,.86,CATWALK.d),
    ...[-1,1].map(end=>steel('screen',side*CATWALK.w/2,CATWALK.y+.83,CATWALK.z+end*2.58,.1,.74,2.04)),
    ...[-1,1].map(end=>steel('support',side*1.53,0,CATWALK.z+end*2.55,.22,deck.y,.27))
  ]),
  ...stairs
].map(Object.freeze));
export function walkSurface(x,z,maxY=Infinity){
  if(Math.abs(x)>CATWALK.w/2)return 0;
  const offset=Math.abs(z-CATWALK.z);
  if(offset>=STAIR_REACH)return 0;
  const top=CATWALK.y-Math.max(0,Math.floor((offset-CATWALK_EDGE)/RUN))*RISE;
  return top<=maxY+1e-7?top:0;
}
export const itemDistance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z,(a.y||0)-(b.y||0));
export const isAirborne = (p, tolerance=.05) => p.y>tolerance&&p.y-walkSurface(p.x,p.z,p.y)>tolerance;
export const CATWALK_NAV = Object.freeze([
  -STAIR_REACH-.56,-6.1,-5,-4,-2,0,2,4,5,6.1,STAIR_REACH+.56
].map(offset=>{
  const z=CATWALK.z+offset;
  return Object.freeze({x:0,y:walkSurface(0,z),z});
}));


// Named regions are shared by HUD, both renderers and the tactical overview.
// Rectangles partition the playable deck; they do not change collision geometry.
export const MAP_SECTORS=Object.freeze([
 {id:'south',name:'Doca 07',x:0,z:40,w:68,d:20,ink:'aqua'},
 {id:'north',name:'Base norte',x:0,z:-43,w:68,d:14,ink:'aqua'},
 {id:'reactor-a',name:'Reator A',x:-19.5,z:-27,w:29,d:18,ink:'lime'},
 {id:'reactor-b',name:'Reator B',x:19.5,z:-27,w:29,d:18,ink:'coral'},
 {id:'maintenance',name:'Manutenção',x:0,z:-27,w:10,d:18,ink:'aqua'},
 {id:'quay',name:'Cais oeste',x:-19.5,z:1,w:29,d:38,ink:'lime'},
 {id:'energy',name:'Energia leste',x:19.5,z:1,w:29,d:38,ink:'coral'},
 {id:'central',name:'Passarela central',x:0,z:1,w:10,d:38,ink:'aqua'},
 {id:'yard',name:'Pátio de carga',x:0,z:25,w:68,d:10,ink:'aqua'}
].map(Object.freeze));
export function mapSector(p){
 if(!Number.isFinite(p?.x)||!Number.isFinite(p?.z))return null;
 return MAP_SECTORS.find(s=>Math.abs(p.x-s.x)<=s.w/2&&Math.abs(p.z-s.z)<=s.d/2)||null;
}
export function tacticalMapPlayers(state,viewer){
 if(!viewer)return [];
 return state.players.filter(p=>p.team===viewer.team&&p.alive&&p.connected!==false&&Number.isFinite(p.x)&&Number.isFinite(p.z))
 .map(p=>({id:p.id,x:p.x,z:p.z,...(p.y>.18&&{y:p.y}),yaw:Number.isFinite(p.yaw)?p.yaw:0,self:p.id===viewer.id}));
}
// Flat deck markings and landmark stripes use existing material batches.
// Coordinates deliberately leave spawn centres and objective circles untouched.
export const SECTOR_MARKS=Object.freeze([
 {x:-11.8,z:26,w:4.8,d:.14,ink:'lime',label:'CAIS OESTE'},
 {x:11.8,z:26,w:4.8,d:.14,ink:'coral',label:'ENERGIA LESTE'},
 {x:0,z:13.2,w:3.4,d:.13,ink:'aqua',label:'CENTRAL'},
 {x:-15,z:-11.4,w:4.8,d:.13,ink:'lime',label:'REATOR A'},
 {x:15,z:-11.4,w:4.8,d:.13,ink:'coral',label:'REATOR B'},
 {x:0,z:37,w:3.4,d:.13,ink:'aqua',label:'DOCA 07'},
 {x:0,z:-43,w:3.4,d:.13,ink:'aqua',label:'BASE NORTE'}
].map(Object.freeze));
