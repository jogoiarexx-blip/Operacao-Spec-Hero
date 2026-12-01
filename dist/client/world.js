// Hits above this height on a 1.8 m operator count as critical (head) hits.
export const HEAD_HEIGHT = 1.42;
export const BOUNDS = { x: 20, z: 27 };
export const GATE = {x:6.2,z:-3.85,w:.7,d:7.8,h:3.25};
export const TERMINAL = {x:0,z:-1.25};
export const SITES = [{ id: 'A', x: -12, z: -9 }, { id: 'B', x: 12, z: -9 }];
export const MODE_LIMITS = { ruptura: 4, controle: 120, extracao: 3 };
export const CAPSULE_SPAWN = { x: 0, z: -.7 };
export const CONTROL_ZONES = [
  ...SITES.map(site => ({ x: site.x, z: site.z, label: site.id, radius: 3.4 })),
  { ...CAPSULE_SPAWN, label: 'Passarela', radius: 3.4 }
];
export const DELIVERY_BASES = [23, -23].map(z => ({ x: 0, z, radius: 3, label: 'Base aliada' }));
export const SPAWNS = [
  [{ x: -1.1, z: 23 }, { x: 1.1, z: 23 }, { x: 0, z: 25 }],
  [{ x: -1.1, z: -23 }, { x: 1.1, z: -23 }, { x: 0, z: -25 }]
];

export const HEROES = {
  duna: { name: 'Duna', hp: 320, ammo: 12, skills: ['Placa inclinada', 'Tranco'],
    weapon: 'Conversor de fragmentos', damage: 18, cadence: 0.39, reload: 1.65, cooldowns: [12, 10],
    crit: 1.5, ultRate: 5, ultimate: 'Corredor de cobertura' },
  risco: { name: 'Risco', hp: 210, ammo: 27, skills: ['Passo vetorial', 'Prisma'],
    weapon: 'Carabina de rajadas', damage: 30, cadence: 0.34, reload: 1.55, cooldowns: [8, 14],
    crit: 1.75, ultRate: 6, ultimate: 'Eco do prisma' },
  iris: { name: 'Íris', hp: 230, ammo: 16, skills: ['Elo vital', 'Anel de fluxo'],
    weapon: 'Pistola de arco', damage: 41, cadence: 0.23, reload: 1.4, cooldowns: [10, 15],
    crit: 1.75, ultRate: 4, ultimate: 'Maré vital' }
};

const palette = { building: '#536d76', tank: '#54848a', crate: '#a17850', barrier: '#819398' };
function block(id, kind, x, z, w, d, h) {
  return { id, kind, x, z, w, d, h, color: palette[kind] };
}
export const BLOCKS = [
  block('armazem-cais', 'building', -6.2, 5, 4.4, 12, 4.7),
  block('oficina', 'building', 6.2, 5.5, 4.4, 11, 4.3),
  block('controle-a', 'building', -5.8, -11.5, 4, 7.5, 5.1),
  block('controle-b', 'building', 5.8, -11.5, 4, 7.5, 4.6),
  block('carga-cais', 'crate', -14.8, 8, 3.8, 3.1, 2.5),
  block('carga-dupla', 'crate', -17.5, -2.2, 2.8, 4.2, 3.1),
  block('carga-baixa', 'barrier', -10.4, -0.7, 2.5, 1.2, 1.12),
  block('turbina-sul', 'tank', 15.8, 9.2, 3.5, 3.5, 3.8),
  block('turbina-norte', 'tank', 16.6, -1.4, 3.4, 3.4, 3.6),
  block('painel-turbinas', 'barrier', 10.1, 1.6, 2.4, 1.2, 1.4),
  block('terminal', 'crate', 0, -3, 2.8, 2.6, 2.8),
  block('cobertura-base-s', 'barrier', 2.6, 16, 4, 1.2, 1.3),
  block('cobertura-base-n', 'barrier', -2.6, -18, 4, 1.2, 1.3),
  // Flanking cover: symmetrical approaches, outside the spawn and objective circles.
  block('cobertura-cais-s', 'barrier', -14, 17.5, 2.8, 1.25, 1.25),
  block('cobertura-cais-n', 'barrier', -14, -17.5, 2.8, 1.25, 1.25),
  block('cobertura-turbina-s', 'barrier', 14, 17.5, 2.8, 1.25, 1.25),
  block('cobertura-turbina-n', 'barrier', 14, -17.5, 2.8, 1.25, 1.25)
];
