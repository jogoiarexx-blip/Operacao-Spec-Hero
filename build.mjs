import { readdir, readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { mime } from './web-types.mjs';
const assets = Object.create(null);
async function collect(dir='') {
  for (const entry of await readdir('dist/client/'+dir,{withFileTypes:true})) {
    const name=dir+entry.name;
    if (entry.isDirectory()) await collect(name+'/');
    else assets['/'+name]=[mime(extname(name)),(await readFile('dist/client/'+name)).toString('base64')];
  }
}
await collect();
for(const name of ['index.html','app.js','game.js','arena.js','look.js','sim.js','outbreak.js','mill.js','world.js','net.js','direct-versus.js','short-versus.js','p2p-social.js','p2p-protocol.js','specfx.js','rupture-fx.js','rupture-audio.js','style.css','keyart.webp','vendor/three.min.js','vendor/GLTFLoader.js','vendor/SkeletonUtils.js','iris-model.js','operator-rig.js','assets/iris.glb','assets/iris-runtime/iris.gltf','assets/iris-runtime/model.bin','assets/iris-runtime/normal.webp','assets/iris-runtime/basecolor.webp','assets/iris-runtime/metallic_roughness.webp','assets/iris-motion.glb','assets/nexo/nexo.gltf','assets/nexo/model.bin','assets/nexo/motion.bin','assets/nexo/basecolor.webp','assets/nexo/normal.webp','assets/nexo/metallic_roughness.webp','nexo.webp']){
  if(!assets['/'+name])throw new Error('Recurso ausente: '+name);
}
const apiSource=await readFile('backend/worker.js','utf8');
const worker=apiSource+'\nconst gameAssets = '+JSON.stringify(assets)+';\n'+`
export default {
 async fetch(request,env) {
   const p=new URL(request.url).pathname;
   if(p.startsWith('/api/'))return api(request,env);
   if(request.method!=='GET' && request.method!=='HEAD')return new Response(null,{status:405});
   const key=p==='/'?'/index.html':p;
   if (!Object.hasOwn(gameAssets,key)) return new Response('Não encontrado',{status:404});
   const [type,data]=gameAssets[key];
   const bytes=request.method==='HEAD'?null:Uint8Array.from(atob(data),c=>c.charCodeAt(0));
   return new Response(bytes,{headers:{'Content-Type':type,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'}});
 }
};
`;
await mkdir('dist/server',{recursive:true});
await mkdir('dist/.openai',{recursive:true});
await writeFile('dist/server/index.js',worker);
try {
  await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
console.log(Object.keys(assets).length+' recursos e serviço de salas empacotados.');
