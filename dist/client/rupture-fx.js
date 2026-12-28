import { CORE_BLAST } from './world.js?v=cp09';

export const BLAST_BUDGET = Object.freeze({ baixo: 20, medio: 45, alto: 78, ultra: 112 });
const MAX = BLAST_BUDGET.ultra;
const clamp = x => Math.min(1, Math.max(0, x));
const TAU = 2 * Math.PI;
const PAINTS = [
  [1, .26, .047], [1, .71, .28], [.23, .23, .24], [.47, .36, .28], [1, .49, .12], [.54, .98, 1], [.83, .29, .097]
];
const DELAYS = [.17, .075, .48, .28, .12];
const counts = {
  baixo: [4, 2, 7, 3, 4], medio: [8, 6, 13, 8, 10],
  alto: [13, 10, 21, 12, 22], ultra: [18, 14, 29, 17, 34]
};

export function corePulse(left) {
  const elapsed = CORE_BLAST.fuse - left;
  // Integrate a linearly increasing pulse rate and accelerate again in the final five seconds.
  const final = Math.max(0, CORE_BLAST.warning - left);
  const phase = elapsed * .72 + elapsed * elapsed * .027 + final * final * .32;
  return { index: Math.floor(phase), glow: Math.exp(-5 * (phase % 1)) };
}
// Fictional energy objective: shared visual recipe, no gameplay state changes.
const part=(shape,ink,x,y,z,w,h,d)=>Object.freeze({shape,ink,x,y,z,w,h,d});
export const CORE_MODEL=Object.freeze([
 part('rounded','steel',0,.11,0,.92,.18,.72),
 part('rounded','dark',0,.25,0,.75,.23,.59),
 part('rounded','deep',0,.39,0,.56,.25,.46),
 part('crystal','energy',0,.57,0,.19,.22,.19),
 part('cylinder','trim',0,.39,0,.49,.065,.49),
 ...[-1,1].flatMap(side=>[
   part('rounded','steel',side*.36,.28,0,.15,.35,.61),
   part('box','orange',side*.36,.46,0,.13,.045,.32),
   part('box','trim',side*.27,.51,0,.075,.12,.39),
   part('box','energy',side*.36,.26,-.31,.095,.12,.025),
   part('box','energy',side*.36,.26,.31,.095,.12,.025),
   part('rounded','dark',side*.37,.08,0,.17,.13,.68),
   part('box','orange',side*.27,.15,-.365,.12,.045,.025),
   part('box','orange',side*.27,.15,.365,.12,.045,.025)
 ]),
 ...[-1,1].flatMap(side=>[
   part('box','glass',0,.32,side*.305,.43,.17,.035),
   ...[-1,0,1].map(i=>part('box','energy',i*.115,.32,side*.33,.076,.065,.018))
 ])
]);
export const CAPSULE_MODEL=Object.freeze([
 part('rounded','steel',0,.13,0,.47,.22,.47),
 part('cylinder','deep',0,.36,0,.38,.35,.38),
 part('cylinder','trim',0,.54,0,.44,.075,.44),
 part('crystal','energy',0,.66,0,.15,.14,.15),
 part('box','aqua',0,.36,-.196,.20,.14,.022),
 part('box','aqua',0,.36,.196,.20,.14,.022)
]);
export function objectiveVisual(state,reduced=false){
 const extraction=state.mode==='extracao',armed=!extraction&&state.phase==='armed';
 const left=Number.isFinite(state.timeLeft)?Math.max(0,state.timeLeft):CORE_BLAST.fuse;
 const critical=armed&&left<=CORE_BLAST.warning;
 const glow=armed&&!reduced?corePulse(Math.min(left,CORE_BLAST.fuse)).glow:0;
 return {extraction,armed,critical,glow,ink:extraction?'#78efff':critical?'#ff4935':armed?'#ff9260':'#c8f557',
  brightness:armed?1.05+glow*.7:1.05,scale:armed?1.10:1};
}
export function blastAge(state) {
  return state.detonation && state.phase === 'roundEnd' ? CORE_BLAST.aftermath - state.timeLeft : Infinity;
}
export function blastFeedback(state, p, reduced = false) {
  const age = blastAge(state);
  const event = state.detonation;
  if (!event || age > 2) return { shake: 0, flash: 0, strength: 0 };
  const strength = event.impacts.find(impact => impact.id === p.id)?.strength || 0;
  const distance = Math.hypot(p.x - event.x, p.z - event.z);
  const visibleFlash = Math.max(strength, .28 * clamp(1 - distance / 42));
  return {
    shake: reduced ? 0 : strength ** .8 * clamp(1 - age / 1.08) ** 2,
    flash: visibleFlash * (reduced ? .24 : .8) * Math.exp(-age * 12),
    strength
  };
}

export class BlastParticles {
  constructor() {
    this.records = Array.from({ length: MAX }, () => ({}));
    this.active = new Array(MAX);
    this.count = 0;
  }
  sample(state, viewer, quality) {
    this.count = 0;
    if (state.mode !== 'ruptura'&&!state.outbreak) return;
    const armed = state.phase === 'armed';
    const origin = armed ? state.core : state.detonation;
    const age = blastAge(state);
    if (!origin || !Number.isFinite(origin.x) || (!armed && age >= CORE_BLAST.aftermath)) return;
    const distance = Math.hypot(origin.x - viewer.x, origin.z - viewer.z);
    if (distance > 85) return;
    const lod = distance > 42 ? .35 : distance > 24 ? .62 : 1;
    if (armed) {
      const elapsed = CORE_BLAST.fuse - state.timeLeft;
      const { glow } = corePulse(state.timeLeft);
      for (let i = 0; i < Math.ceil(BLAST_BUDGET[quality] * lod / 10); i++) {
        const phase = (elapsed * 2.3 + i * .719) % 1;
        const angle = i * 2.399 + elapsed * 2;
        const radius = .26 + phase * .62;
        this.put(origin.x + Math.cos(angle) * radius, .43 + phase * .78,
          origin.z + Math.sin(angle) * radius, .055 + .055 * glow, (1 - phase) * .92, 5, i);
      }
      return;
    }
    // All paths are sampled from the host clock. Late snapshots can jump directly to the current frame.
    let seed = origin.tick + (origin.site === 'B' ? 0x621c : 0x3ac1);
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    counts[quality].forEach((total, kind) => {
      for (let i = 0; i < counts.ultra[kind]; i++) {
        const angle = i * 2.399 + random() * .9;
        const speed = .45 + random() * .9;
        const variation = random();
        const delay = random();
        if (i >= Math.ceil(total * lod)) continue;
        const t = age - delay * DELAYS[kind];
        if (t < 0) continue;
        let radius, y, size, alpha;
        if (kind < 2) {
          radius = speed * (kind ? 2.7 : 3.8) * (1 - Math.exp(-3.2 * t)) * (.42 + .58 * variation);
          y = .65 + speed * t * (kind ? 6.4 : 4.7) + .65 * (1 - variation);
          size = 1.25 + variation * .75 + t * 2.6;
          alpha = (kind ? .92 : .78) * Math.sin(Math.PI * clamp((t + .1) / (kind ? .66 : 1.07)));
        } else if (kind === 2) {
          radius = speed * (1.2 + 2 * Math.sqrt(t));
          y = .68 + t * speed * 1.4 + variation * 2.7;
          size = 1.18 + variation * .8 + t * .54;
          alpha = .37 * clamp(t * 2.6) * clamp((7 - age) * .45);
        } else if (kind === 3) {
          radius = 1 + 8 * speed * (1 - Math.exp(-2 * t));
          y = .19 + .49 * speed * t;
          size = 1.03 + t * 1.4;
          alpha = .32 * clamp(t * 9) * clamp(1 - t / 2.2);
        } else {
          radius = t * speed * (7 + variation * 8);
          const lift = (3 + 8 * variation) * speed;
          y = .59 + Math.max(.02, lift * t - 6 * t * t);
          size = .074 + .055 * variation;
          alpha = clamp(1 - t / (1.18 + variation * 1.2)) * (.63 + .37 * Math.cos(t * 21 + i));
        }
        if(state.outbreak){
          radius*=3.4;y*=2.7;size*=3.4;
        }
        if (alpha > .008) this.put(origin.x + Math.cos(angle) * radius, y,
          origin.z + Math.sin(angle) * radius, size, alpha, kind === 4 && i % 4 === 0 ? 6 : kind, i);
      }
    });
  }
  put(x, y, z, size, alpha, kind, index) {
    const p = this.records[this.count];
    p.x=x; p.y=y; p.z=z; p.size=size; p.alpha=alpha; p.kind=kind; p.index=index;
    this.active[this.count++] = p;
  }
}

const VS = `
attribute vec3 center; attribute vec4 ink; attribute vec2 appearance;
varying vec2 spriteUV; varying vec4 color; varying float style;
void main() {
  vec4 eye = modelViewMatrix * vec4(center,1.);
  eye.xy += position.xy * appearance.x;
  gl_Position = projectionMatrix * eye;
  spriteUV = position.xy * 2.;
  color = ink;
  style = appearance.y;
}`;
const FS = `
varying vec2 spriteUV; varying vec4 color; varying float style;
void main() {
  vec2 p = spriteUV;
  float r = length(p);
  float k = 1. - smoothstep(.08,1.,r);
  vec3 tint = color.rgb;
  if(style < 3.5) {
    float lobe = sin(p.x*8.+sin(p.y*7.))*cos(p.y*9.-p.x*3.);
    k *= 1. - smoothstep(.6,1.,r + .16*lobe);
    k *= .85 + .15*lobe;
    if(style < 1.5) tint *= (1. + 1.9*k);
  } else if (style > 5.5) {
    k = 1. - smoothstep(.56,.85,abs(p.x + .4*p.y) + abs(p.y));
  } else {
    k = pow(1. - smoothstep(.04,1.,length(p*vec2(1.9,.94))),1.8);
    tint *= 1. + k*1.6;
  }
  gl_FragColor = vec4(tint,k*color.a);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}`;

export class WebGLBlast {
  constructor(T, arena) {
    this.pool = new BlastParticles();
    this.order = [];
    const quad = new T.PlaneGeometry(1, 1);
    this.geometry = new T.InstancedBufferGeometry();
    this.geometry.setIndex(quad.index.clone());
    this.geometry.setAttribute('position', quad.getAttribute('position').clone());
    quad.dispose();
    for (const [key, stride] of [['center', 3], ['ink', 4], ['appearance', 2]]) {
      const attr = new T.InstancedBufferAttribute(new Float32Array(MAX * stride), stride);
      this.geometry.setAttribute(key, attr.setUsage(T.DynamicDrawUsage));
    }
    this.geometry.instanceCount = 0;
    this.material = new T.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false });
    this.sprites = new T.Mesh(this.geometry, this.material);
    this.sprites.frustumCulled = false;
    this.sprites.renderOrder = 5;
    this.surface = new T.Group();
    const floor = (geometry, color, y, order) => {
      const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({color, transparent: true, depthWrite: false}));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = y;
      mesh.renderOrder = order;
      this.surface.add(mesh);
      return mesh;
    };
    this.wave = floor(arena.ring, 0xffb873, .105, 3);
    this.echo = floor(arena.ring, 0xffedd2, .13, 4);
    this.scarGeometry = new T.CircleGeometry(1, 32);
    const vertices = this.scarGeometry.getAttribute('position');
    for (let i = 1; i < vertices.count; i++) {
      const scale = .8 + .13 * Math.sin(i * 2.3) + .08 * Math.cos(i * 1.3);
      vertices.setXY(i, vertices.getX(i) * scale, vertices.getY(i) * scale);
    }
    this.scar = floor(this.scarGeometry, 0x201813, .036, 2);
    this.light = new T.PointLight(0xff3525, 0, 13, 2);
    arena.scene.add(this.sprites, this.surface, this.light);
  }
  update(state, local, quality, camera) {
    this.pool.sample(state, local, quality);
    this.order.length = this.pool.count;
    for (let i = 0; i < this.pool.count; i++) {
      const p = this.pool.active[i];
      p.depth = camera.matrixWorldInverse.elements[2] * p.x + camera.matrixWorldInverse.elements[6] * p.y +
        camera.matrixWorldInverse.elements[10] * p.z;
      this.order[i] = p;
    }
    this.order.sort(byDepth);
    const { center, ink, appearance } = this.geometry.attributes;
    for (let i = 0; i < this.order.length; i++) {
      const p = this.order[i], rgb = PAINTS[p.kind];
      center.setXYZ(i, p.x, p.y, p.z);
      ink.setXYZW(i, rgb[0], rgb[1], rgb[2], p.alpha);
      appearance.setXY(i, p.size, p.kind);
    }
    this.geometry.instanceCount = this.order.length;
    this.sprites.visible = this.order.length > 0;
    if (this.sprites.visible) center.needsUpdate = ink.needsUpdate = appearance.needsUpdate = true;

    const age = blastAge(state), event = state.detonation;
    const armed = (state.mode === 'ruptura'||state.outbreak) && state.phase === 'armed';
    const origin = armed ? state.core : event;
    const nearby = origin && Math.hypot(local.x - origin.x, local.z - origin.z) < 85;
    this.surface.visible = !!nearby && age < CORE_BLAST.aftermath;
    this.light.intensity = 0;
    if (!nearby) return;
    if (this.surface.visible) {
      this.surface.position.set(event.x, 0, event.z);
      this.wave.visible = age < .82;
      this.wave.scale.setScalar(.36 + age * 24);
      this.wave.material.opacity = .82 * clamp(1 - age / .82);
      this.echo.visible = quality !== 'baixo' && age > .08 && age < 1.03;
      this.echo.scale.setScalar(.56 + age * 17);
      this.echo.material.opacity = .38 * clamp(1 - age / 1.03);
      this.scar.scale.setScalar(3.4);
      this.scar.material.opacity = .83 * clamp(age * 5);
    }
    if (quality === 'baixo') return;
    this.light.position.set(origin.x, armed ? .76 : 1.4, origin.z);
    this.light.color.setHex(armed ? 0xff362c : 0xffa155);
    this.light.distance = armed ? 7 : 26;
    this.light.intensity = armed ? .55 + 2.9 * corePulse(state.timeLeft).glow :
      age < 2 ? 23 * Math.exp(-age * 5) + .42 * clamp(1 - age / 2) : 0;
  }
  dispose() {
    for(const o of [this.sprites,this.surface,this.light])o.parent?.remove(o);
    this.sprites.dispose?.();
    this.geometry.dispose();
    this.material.dispose();
    this.scarGeometry.dispose();
    for (const mesh of this.surface.children) mesh.material.dispose();
  }
}
const byDepth = (a, b) => a.depth - b.depth;

// Rasterize the small billboards once. The fallback inserts each sprite in its existing painter order.
export class CanvasBlast {
  constructor() {
    this.pool = new BlastParticles();
    this.sprites = Array.from({length: MAX}, () => ({stage:1}));
    this.images = PAINTS.map((rgb, kind) => {
      const image = document.createElement('canvas');
      image.width = image.height = 48;
      const ctx = image.getContext('2d');
      const gradient = ctx.createRadialGradient(24, 24, 1, 24, 24, 24);
      const ink = rgb.map(c => Math.round(c * 255)).join(',');
      gradient.addColorStop(0, 'rgba(' + (kind < 2 ? '255,236,168' : ink) + ',1)');
      gradient.addColorStop(.56, 'rgba(' + ink + ',.57)');
      gradient.addColorStop(1, 'rgba(' + ink + ',0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 48, 48);
      return image;
    });
  }
  update(deck, state, p, quality) {
    this.pool.sample(state, p, quality);
    const age = blastAge(state);
    if (age < CORE_BLAST.aftermath) {
      const {x, z} = state.detonation;
      if (Math.hypot(p.x - x, p.z - z) < 85) {
        const scar = Array.from({length: 17}, (_, i) => {
          const angle = i / 17 * TAU, r = 2.9 + .44 * Math.cos(i * 2.4);
          return [x + r * Math.cos(angle), .035, z + r * Math.sin(angle)];
        });
        deck.poly(scar, 'rgba(31,22,18,' + .77 * clamp(age * 5) + ')', 0);
        if (age < .82) deck.floorRing(x,z,.36+age*24,'rgba(255,188,116,'+.85*clamp(1-age/.82)+')');
        if (quality !== 'baixo' && age > .08 && age < 1.03)
          deck.floorRing(x,z,.56+age*17,'rgba(255,234,204,'+.42*clamp(1-age/1.03)+')');
      }
    }
    for (let i = 0; i < this.pool.count; i++) {
      const o = this.pool.active[i], point = deck.cameraPoint(o.x, o.y, o.z);
      if (point[2] <= .15) continue;
      const [x, y] = deck.screen(point), size = Math.min(deck.w * 1.25, o.size * deck.f / point[2]);
      if (x + size < 0 || x - size > deck.w || y + size < 0 || y - size > deck.h) continue;
      const draw = this.sprites[i];
      draw.sprite=this.images[o.kind]; draw.x=x; draw.y=y; draw.size=size; draw.alpha=o.alpha; draw.z=point[2];
      deck.polys.push(draw);
    }
  }
  draw(g, p) {
    g.globalAlpha = p.alpha;
    g.drawImage(p.sprite, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    g.globalAlpha = 1;
  }
}
