// Rendering look: quality presets, PBR detail shading, bloom, animated water and impact sparks.
const T = window.THREE;

export const QUALITY = {
  baixo: { label: 'Baixo', ratio: 1, shadows: 0, bloom: false, msaa: 0, sparks: 48 },
  medio: { label: 'Médio', ratio: 1.25, shadows: 1024, bloom: false, msaa: 0, sparks: 96 },
  alto: { label: 'Alto', ratio: 1.5, shadows: 2048, bloom: true, msaa: 4, sparks: 160 },
  ultra: { label: 'Ultra', ratio: 2, shadows: 4096, bloom: true, msaa: 4, sparks: 256 }
};
export const qualityOf = key => QUALITY[key] ? key : 'alto';

// Hash without sine keeps the noise stable at large world coordinates on every GPU.
const NOISE = `
float dHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float dNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(dHash(i),dHash(i+vec2(1,0)),f.x),mix(dHash(i+vec2(0,1)),dHash(i+1.),f.x),f.y);}`;

// Periodic noise baked once per page so the lower presets avoid procedural
// octaves for every fragment of the scenery and the water.
function detailPixels(size) {
  const pixels=new Uint8Array(size*size*4);
  const noise=(x,y,n)=>{
    const ix=Math.floor(x),iy=Math.floor(y),dx=x-ix,dy=y-iy;
    const fx=dx*dx*(3-2*dx),fy=dy*dy*(3-2*dy);
    const hash=(a,b)=>{
      const seed=Math.imul(a%n+641,374761393)^Math.imul(b%n+971,668265263);
      return ((Math.imul(seed^(seed>>>13),1274126177)^seed)>>>0)/4294967295;
    };
    const l=hash(ix,iy)*(1-fx)+hash(ix+1,iy)*fx;
    const r=hash(ix,iy+1)*(1-fx)+hash(ix+1,iy+1)*fx;
    return l*(1-fy)+r*fy;
  };
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size,i=(y*size+x)*4;
    pixels[i]=255*(.52*noise(u*9,v*9,9)+.31*noise(u*28,v*28,28)+.17*noise(u*59,v*59,59));
    pixels[i+1]=255*(.7*noise(u*5,v*5,5)+.3*noise(u*13,v*13,13));
    // Blue stores recessed cladding joints, alpha stores worn paint. R/G remain shared with water.
    const seam=x%64===0||y%32===0;
    const rim=x%64===1||y%32===1;
    const fastener=(x%64===4||x%64===60)&&(y%32===4||y%32===28);
    pixels[i+2]=seam?80:fastener?38:rim?255:198;
    pixels[i+3]=255*(.48*noise(u*17,v*17,17)+.52*noise(u*60,v*60,60));
  }
  return pixels;
}
let sharedPixels;
export function detailTexture(){
  const size=128;
  sharedPixels??=detailPixels(size);
  const tile=new T.DataTexture(sharedPixels,size,size,T.RGBAFormat);
  tile.wrapS=tile.wrapT=T.RepeatWrapping;
  tile.magFilter=T.LinearFilter;tile.minFilter=T.LinearMipmapLinearFilter;
  tile.generateMipmaps=true;tile.needsUpdate=true;
  return tile;
}

// World-space triplanar wear: albedo breakup, roughness variation, rain streaks and contact darkening.
// It works on instanced unit boxes, whose UVs would otherwise stretch with every scale.
export function weathered(material, { scale = 1, wear = 1, detail, panel = false } = {}) {
  material.onBeforeCompile = shader => {
    shader.uniforms.panelFinish={value:panel};
    shader.uniforms.detailScale = { value: scale };
    shader.uniforms.detailWear = { value: wear };
    shader.uniforms.bakedDetail=detail?.enabled||{value:false};
    shader.uniforms.detailTile=detail?.tile||{value:null};
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDetailPos;varying vec3 vDetailN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 dWorld=vec4(transformed,1.);vec3 dNormal=objectNormal;
        #ifdef USE_INSTANCING
          dWorld=instanceMatrix*dWorld;dNormal=mat3(instanceMatrix)*dNormal;
        #endif
        dWorld=modelMatrix*dWorld;vDetailPos=dWorld.xyz;vDetailN=normalize(mat3(modelMatrix)*dNormal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform bool panelFinish;uniform float detailScale;uniform float detailWear;uniform bool bakedDetail;uniform sampler2D detailTile;varying vec3 vDetailPos;varying vec3 vDetailN;' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 dAxis=abs(vDetailN);
        bool dTop=dAxis.y>max(dAxis.x,dAxis.z);
        vec2 dUv=(dTop?vDetailPos.xz:(dAxis.x>dAxis.z?vDetailPos.zy:vDetailPos.xy))*detailScale;
        vec4 dTex=texture2D(detailTile,dUv*.12);
        float dN=bakedDetail?dTex.r:
          dNoise(dUv*1.3)*.5+dNoise(dUv*5.1)*.3+dNoise(dUv*21.)*.2;
        float dSide=dTop?0.:1.;
        float dStreak=(bakedDetail?texture2D(detailTile,vec2(dUv.x*.31,vDetailPos.y*.06)).g:
          dNoise(vec2(dUv.x*7.,vDetailPos.y*.6)))*(1.-smoothstep(.3,5.5,vDetailPos.y))*dSide;
        float dContact=mix(1.,.62+.38*smoothstep(0.,.9,vDetailPos.y),dSide);
        float patina=(dTex.a-.5)*detailWear;
        float cladding=panelFinish?texture2D(detailTile,dUv*.26).b-.775:0.;
        diffuseColor.rgb*=mix(1.,(.76+.42*dN)*(1.-.24*dStreak),detailWear)*dContact;
        diffuseColor.rgb*=1.+patina*.37+cladding*.72;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor+(dN-.5)*.43*detailWear+dStreak*.09+patina*.24-cladding*.18,.04,1.);`);
  };
  material.customProgramCacheKey = () => 'weathered';
  return material;
}

// Fresnel rim and hit flash for operators. Rivals carry a coral edge that reads against any wall.
export function heroic(material, rim) {
  material.userData.rim = { value: new T.Color(rim || 0x000000) };
  material.userData.rimStrength = { value: rim ? .9 : .32 };
  material.userData.flash = { value: 0 };
  material.onBeforeCompile = shader => {
    shader.uniforms.rimColor = material.userData.rim;
    shader.uniforms.rimStrength = material.userData.rimStrength;
    shader.uniforms.hitFlash = material.userData.flash;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 rimColor;uniform float rimStrength;uniform float hitFlash;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float heroRim=pow(1.-abs(dot(normalize(vViewPosition),normal)),2.6);
        totalEmissiveRadiance+=mix(vec3(.55,.75,.85),rimColor,step(.001,dot(rimColor,rimColor)))*heroRim*rimStrength;
        totalEmissiveRadiance+=vec3(1.,.93,.86)*hitFlash;`);
  };
  material.customProgramCacheKey = () => 'heroic';
  return material;
}

const quadVS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const brightFS = `uniform sampler2D tColor;uniform float threshold;varying vec2 vUv;
void main(){vec3 c=texture2D(tColor,vUv).rgb;float m=max(c.r,max(c.g,c.b));
 float k=clamp((m-threshold)/.18,0.,1.);gl_FragColor=vec4(c*k*k,1.);}`;
const blurFS = `uniform sampler2D tColor;uniform vec2 step;varying vec2 vUv;
void main(){vec3 c=texture2D(tColor,vUv).rgb*.227;
 c+=(texture2D(tColor,vUv+step*1.385).rgb+texture2D(tColor,vUv-step*1.385).rgb)*.316;
 c+=(texture2D(tColor,vUv+step*3.231).rgb+texture2D(tColor,vUv-step*3.231).rgb)*.07;
 gl_FragColor=vec4(c,1.);}`;
const compositeFS = `uniform sampler2D tColor;uniform sampler2D tBloomA;uniform sampler2D tBloomB;uniform float strength;
uniform float vignette;uniform float heat;uniform vec3 hurt;varying vec2 vUv;
vec3 toSRGB(vec3 c){c=max(c,vec3(0.));return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(vec3(.0031308),c));}
void main(){
 vec2 uv=vUv;
 if(heat>0.) uv+=heat*vec2(sin(vUv.y*65.+heat*180.),cos(vUv.x*62.+heat*250.))*(1.-smoothstep(.15,.7,length(vUv-.5)));
 vec3 c=texture2D(tColor,uv).rgb;
 c+=(texture2D(tBloomA,vUv).rgb*.65+texture2D(tBloomB,vUv).rgb*.75)*strength;
 vec2 d=vUv-.5;float v=smoothstep(.85,.25,length(d*vec2(1.15,1.)));
 c*=mix(1.,v,vignette);c=mix(c,hurt,(1.-v)*length(hurt)*.8);
 gl_FragColor=vec4(toSRGB(c),1.);}`;

// Scene renders into an HDR target; two blurred mips add the glow of emissive accents and tracers.
export class PostFX {
  constructor(renderer) {
    this.renderer = renderer;
    const webgl2 = renderer.capabilities.isWebGL2;
    const type = webgl2 || renderer.extensions.has('OES_texture_half_float') ? T.HalfFloatType : T.UnsignedByteType;
    const opts = { type, format: T.RGBAFormat, depthBuffer: false, stencilBuffer: false };
    this.scene = webgl2 && T.WebGLMultisampleRenderTarget ? new T.WebGLMultisampleRenderTarget(1, 1, { type, format: T.RGBAFormat }) :
      new T.WebGLRenderTarget(1, 1, { type, format: T.RGBAFormat });
    this.webgl2 = webgl2;
    this.targets = [0, 1, 2, 3].map(() => new T.WebGLRenderTarget(1, 1, opts));
    this.camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.stage = new T.Scene(); this.stage.add(this.quad);
    const pass = (fs, uniforms) => new T.ShaderMaterial({ vertexShader: quadVS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false });
    this.bright = pass(brightFS, { tColor: { value: null }, threshold: { value: .96 } });
    this.blur = pass(blurFS, { tColor: { value: null }, step: { value: new T.Vector2() } });
    this.composite = pass(compositeFS, { tColor: { value: null }, tBloomA: { value: null }, tBloomB: { value: null },
      strength: { value: .7 }, heat: { value: 0 }, vignette: { value: .28 }, hurt: { value: new T.Color(0, 0, 0) } });
  }
  setSamples(n) { if (this.scene.samples !== undefined) this.scene.samples = this.webgl2 ? n : 0; }
  setSize(w, h) {
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.scene.setSize(w, h);
    const [a, b, c, d] = this.targets;
    a.setSize(w >> 2 || 1, h >> 2 || 1); b.setSize(w >> 2 || 1, h >> 2 || 1);
    c.setSize(w >> 3 || 1, h >> 3 || 1); d.setSize(w >> 3 || 1, h >> 3 || 1);
  }
  run(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.stage, this.camera);
  }
  blurPair(src, tmp) {
    const u = this.blur.uniforms;
    u.tColor.value = src.texture; u.step.value.set(1 / src.width, 0); this.run(this.blur, tmp);
    u.tColor.value = tmp.texture; u.step.value.set(0, 1 / src.height); this.run(this.blur, src);
  }
  finish(hurt = 0, heat = 0) {
    const [a, b, c, d] = this.targets;
    this.bright.uniforms.tColor.value = this.scene.texture; this.run(this.bright, a);
    this.blurPair(a, b);
    this.blur.uniforms.tColor.value = a.texture; this.blur.uniforms.step.value.set(.5 / a.width, .5 / a.height); this.run(this.blur, c);
    this.blurPair(c, d);
    const u = this.composite.uniforms;
    u.tColor.value = this.scene.texture; u.tBloomA.value = a.texture; u.tBloomB.value = c.texture;
    u.heat.value = heat;
    u.hurt.value.setRGB(.55 * hurt, .04 * hurt, .02 * hurt);
    this.run(this.composite, null);
  }
  dispose() {
    for (const t of [this.scene, ...this.targets]) t.dispose();
    for (const m of [this.bright, this.blur, this.composite]) m.dispose();
    this.quad.geometry.dispose();
  }
}

const waterVS = `uniform float time;varying vec3 vWorld;varying float vFog;
void main(){vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;vec4 mv=viewMatrix*w;vFog=-mv.z;gl_Position=projectionMatrix*mv;}`;
const waterFS = `uniform float time;uniform vec3 fogColor;uniform float fogDensity;uniform vec3 sunDir;uniform bool bakedDetail;uniform sampler2D detailTile;varying vec3 vWorld;varying float vFog;
${NOISE}
float h(vec2 p){
 if(bakedDetail)return texture2D(detailTile,p*.055+vec2(time*.012,time*.009)).g;
 return dNoise(p*.21+vec2(time*.05,time*.03))*.6+dNoise(p*.55-vec2(time*.08,-time*.06))*.3+dNoise(p*1.7+time*.15)*.1;}
void main(){
 vec2 p=vWorld.xz;float e=.35;
 vec3 n=normalize(vec3(h(p-vec2(e,0.))-h(p+vec2(e,0.)),.42,h(p-vec2(0.,e))-h(p+vec2(0.,e))));
 vec3 v=normalize(cameraPosition-vWorld);
 float fres=.04+.96*pow(1.-max(dot(n,v),0.),5.);
 vec3 deep=vec3(.035,.17,.23),shallow=vec3(.10,.38,.42),sky=vec3(.55,.74,.80);
 float rim=smoothstep(26.,21.,max(abs(p.x)-6.,abs(p.y)-12.));
 vec3 c=mix(deep,shallow,.35+.4*h(p*.6)+rim*.35);
 c=mix(c,sky,fres*.85);
 vec3 r=reflect(-v,n);c+=vec3(1.,.93,.78)*pow(max(dot(r,sunDir),0.),160.)*3.2;
 float foam=smoothstep(.68,.8,h(p*2.3+n.xz*2.))*.35;c+=foam*vec3(.75,.85,.82);
 float f=1.-exp(-fogDensity*fogDensity*vFog*vFog);c=mix(c,fogColor,clamp(f,0.,1.));
 gl_FragColor=vec4(c,1.);
 #include <encodings_fragment>
}`;

// One analytic water plane replaces hundreds of foam slivers.
export function water(fog, sun, detail) {
  const material = new T.ShaderMaterial({
    vertexShader: waterVS, fragmentShader: waterFS,
    uniforms: { time: { value: 0 }, bakedDetail:detail.enabled,detailTile:detail.tile,fogColor: { value: fog.color.clone().convertSRGBToLinear() }, fogDensity: { value: fog.density },
      sunDir: { value: sun.clone().normalize() } }
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(900, 900, 1, 1), material);
  mesh.rotation.x = -Math.PI / 2; mesh.position.y = -2.05;
  return mesh;
}

// Pooled additive sparks: one draw call regardless of how many impacts are alive.
export class Sparks {
  constructor(count) {
    this.count = count; this.next = 0;
    this.pos = new Float32Array(count * 3); this.col = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3); this.life = new Float32Array(count); this.base = new Float32Array(count * 3);
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage));
    geo.setAttribute('color', new T.BufferAttribute(this.col, 3).setUsage(T.DynamicDrawUsage));
    this.points = new T.Points(geo, new T.PointsMaterial({ size: .09, vertexColors: true, transparent: true,
      blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.points.frustumCulled = false;
    this.pos.fill(-999);
  }
  burst(x, y, z, color, n = 7, speed = 3.2) {
    const c = new T.Color(color).convertSRGBToLinear();
    for (let k = 0; k < n; k++) {
      const i = this.next; this.next = (this.next + 1) % this.count;
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, r = Math.sqrt(1 - u * u), s = speed * (.4 + Math.random() * .8);
      this.pos.set([x, y, z], i * 3);
      this.vel.set([Math.cos(a) * r * s, Math.abs(u) * s * .9 + 1, Math.sin(a) * r * s], i * 3);
      this.base.set([c.r * 1.6, c.g * 1.6, c.b * 1.6], i * 3);
      this.life[i] = .32 + Math.random() * .25;
    }
  }
  update(dt) {
    let alive = false;
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) continue;
      alive = true;
      this.life[i] -= dt;
      const j = i * 3, k = Math.max(0, this.life[i] / .45);
      if (this.life[i] <= 0) { this.pos[j + 1] = -999; this.col.fill(0, j, j + 3); continue; }
      this.vel[j + 1] -= 9.8 * dt;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      this.col[j] = this.base[j] * k; this.col[j + 1] = this.base[j + 1] * k; this.col[j + 2] = this.base[j + 2] * k;
    }
    if (alive || this.dirty) {
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.geometry.attributes.color.needsUpdate = true;
    }
    this.dirty = alive;
  }
}

// Tangent-space normal map for the deck plates: seams, rivets and fine cast grain.
export function deckNormals(size = 512) {
  const r = (() => { let seed = 911; return () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; }; })();
  const height = new Float32Array(size * size);
  for (let i = 0; i < height.length; i++) height[i] = r() * .08;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, ex = Math.min(x, size - 1 - x), ey = Math.min(y, size - 1 - y);
    if (Math.min(ex, ey) < 3) height[i] -= .9;
    for (const cx of [10, size - 10]) for (const cy of [10, size - 10]) {
      const d = Math.hypot(x - cx, y - cy);
      if (d < 4.5) height[i] += Math.cos(d / 4.5 * Math.PI / 2) * .8;
    }
    if ((x + y * .35) % 23 < 1.2) height[i] += .12;
  }
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const at = (u, v) => height[((v + size) % size) * size + ((u + size) % size)];
    const dx = (at(x - 1, y) - at(x + 1, y)) * 2.2, dy = (at(x, y - 1) - at(x, y + 1)) * 2.2;
    const l = Math.hypot(dx, dy, 1), o = (y * size + x) * 4;
    img.data[o] = (dx / l * .5 + .5) * 255; img.data[o + 1] = (dy / l * .5 + .5) * 255;
    img.data[o + 2] = (1 / l * .5 + .5) * 255; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return new T.CanvasTexture(c);
}
