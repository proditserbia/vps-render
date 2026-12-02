const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const config = require('../src/dooh-storage.json');
const files = require('../src/dooh-static-files.json');
const output = path.join(root, 'out/dooh-storage-migration');
const manifest = [];
for (const relative of files) {
  if (!relative.startsWith('assets/') || relative.split('/').includes('..') || /\/(artist\.jpg|video\.mp4)$/.test(relative)) throw new Error(`Unsafe static asset: ${relative}`);
  const source = path.join(root, 'public', relative);
  const destination = path.join(output, 'static', relative);
  fs.mkdirSync(path.dirname(destination), {recursive: true});
  fs.copyFileSync(source, destination);
  const bytes = fs.readFileSync(source);
  manifest.push({file: relative, object: `${config.prefix}/${relative}`, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex')});
}
fs.writeFileSync(path.join(output, 'manifest.json'), JSON.stringify({bucket:config.bucket,files:manifest},null,2));
const codeFiles = ['src/doohAssets.tsx', 'src/dooh-storage.json', 'src/dooh-static-files.json', ...['ArtistSunsetLA','ArtistSunsetLAScene','ArtistGodzilla','ArtistMegazilla','ArtistLAStatic','StreetSocial'].map(name=>`src/compositions/${name}.tsx`)];
for(const relative of codeFiles){
  const destination=path.join(output,'renderer-patch',relative);
  fs.mkdirSync(path.dirname(destination),{recursive:true});
  fs.copyFileSync(path.join(root,relative),destination);
}
console.log(JSON.stringify({output,files:manifest.length,bytes:manifest.reduce((sum,file)=>sum+file.bytes,0),codeFiles:codeFiles.length},null,2));
