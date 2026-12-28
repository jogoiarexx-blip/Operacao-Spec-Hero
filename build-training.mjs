import { readFile, writeFile } from 'node:fs/promises';
import { extname, basename } from 'node:path';

const output = process.argv[2];
if (!output) throw new Error('Informe o caminho do HTML de treino.');
const base = new URL('./dist/client/', import.meta.url);
const read = (name, encoding) => readFile(new URL(name, base), encoding);
const mime = {'.svg':'image/svg+xml','.webp':'image/webp','.ttf':'font/ttf','.js':'text/javascript','.glb':'model/gltf-binary','.gltf':'model/gltf+json','.bin':'application/octet-stream'};
function dataUri(name, bytes) {
  return 'data:' + mime[extname(name)] + ';base64,' + Buffer.from(bytes).toString('base64');
}

const portraits = {};
for (const hero of ['duna','risco','iris','nexo']) portraits[hero] = dataUri(hero+'.webp', await read(hero+'.webp'));

const modules = {};
for (const name of ['app','game','arena','look','world','outbreak','mill','sim','net','direct-versus','short-versus','p2p-social','p2p-protocol','specfx','weapon-art','iris-model','operator-rig','rupture-fx','rupture-audio']) {
  let source = await read(name+'.js','utf8');
  source = source.replace(/(from ['"]\.\/[a-z0-9-]+\.js)\?v=[a-zA-Z0-9_-]+(['"])/g, '$1$2');
  // Data-URL modules resolve their shared imports through the document import map.
  source = source.replace(/from (['"])\.\/([a-z0-9-]+)\.js\1/g, "from 'spec-hero/$2'");
  if (name === 'app') {
    source = 'const portraits = '+JSON.stringify(portraits)+';\n' + source.replaceAll("'+id+'.webp", "'+portraits[id]+'")
      .replace("hero+'.webp'", "portraits[hero]");
  }
  modules['spec-hero/'+name] = dataUri(name+'.js',source);
}

let css = await read('style.css','utf8');
for (const match of [...css.matchAll(/url\(([^)]+)\)/g)]) {
  const path = match[1].replace(/['"]/g,'');
  css = css.replace(match[0], 'url('+dataUri(path,await read(path))+')');
}
async function embeddedModel(dir,file){
  const model=JSON.parse(await read(dir+'/'+file,'utf8'));
  for(const resource of [...model.buffers,...model.images]){
    resource.uri=dataUri(resource.uri,await read(dir+'/'+resource.uri));
  }
  return dataUri(file,JSON.stringify(model));
}
const irisAsset=await embeddedModel('assets/iris-runtime','iris.gltf');
const irisMotion=dataUri('iris-motion.glb',await read('assets/iris-motion.glb'));
const nexoAsset=await embeddedModel('assets/nexo','nexo.gltf');
const tacticalCss=await read('menu-tactical.css','utf8');
const html = (await read('index.html','utf8'))
  .replace(/src="(risco|duna|iris|nexo)\.webp"/g, (_,hero)=>'src="'+portraits[hero]+'"')
  .replace('href="icon.svg"', 'href="'+dataUri('icon.svg',await read('icon.svg'))+'"')
  .replace(/<link rel="stylesheet" href="style\.css(?:\?v=[a-zA-Z0-9_-]+)?">/,()=>'<style>'+css+'\n#online,#versus{display:none}</style>')
  .replace(/<link rel="stylesheet" href="menu-tactical\.css(?:\?v=[a-zA-Z0-9_-]+)?">/,()=>'<style>'+tacticalCss+'</style>')
  .replace('src="vendor/three.min.js"', 'src="'+dataUri('three.js',await read('vendor/three.min.js'))+'"')
  .replace('src="vendor/GLTFLoader.js"', 'src="'+dataUri('GLTFLoader.js',await read('vendor/GLTFLoader.js'))+'"')
  .replace('src="vendor/SkeletonUtils.js"', 'src="'+dataUri('SkeletonUtils.js',await read('vendor/SkeletonUtils.js'))+'"')
  .replace(/<script type="module" src="app\.js(?:\?v=[a-zA-Z0-9_-]+)?"><\/script>/,()=>'<script>window.__SPEC_IRIS_GLB__='+JSON.stringify(irisAsset)+';window.__SPEC_IRIS_MOTION_GLTF__='+JSON.stringify(irisMotion)+';window.__SPEC_NEXO_GLTF__='+JSON.stringify(nexoAsset)+';</script><script type="importmap">'+JSON.stringify({imports:modules})+'</script><script type="module">import "spec-hero/app";</script>');
await writeFile(output, html);
console.log('Treino para abrir no navegador: '+basename(output));
