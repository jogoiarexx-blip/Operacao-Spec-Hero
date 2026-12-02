export const mime = ext => ({
  '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.gltf':'model/gltf+json','.glb':'model/gltf-binary','.svg':'image/svg+xml','.webp':'image/webp','.ttf':'font/ttf','.txt':'text/plain; charset=utf-8'
})[ext] || 'application/octet-stream';
