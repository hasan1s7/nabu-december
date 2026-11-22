/** Public, bundled assets required by the native shell. No user files enter it. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const documents = ['nabu-repair.html', 'about.html', 'about.css', 'patrick.html',
  'patrick.js', 'patrick-profile.json', 'capture-demo.html',
  'capture-demo.css', 'capture-demo.js', 'nabu-diagnostics.html',
  'nabu-diagnostics.css', 'nabu-diagnostics.js', 'build-info.json'];
const media = /\.(?:svg|png|jpe?g|webp|gif|ico|mp3|mp4|m4a|ogg|wav|webm|vtt|woff2?)$/i;

export function mobileAssetPaths(root) {
  const source = path.join(root, 'public');
  const names = new Set(documents);
  function visit(folder, prefix = '') {
    for (const item of fs.readdirSync(folder, {withFileTypes:true})) {
      const name = prefix + item.name;
      if (item.isSymbolicLink()) throw new Error('Public mobile assets must not be symbolic links: ' + name);
      if (item.isDirectory()) visit(path.join(folder, item.name), name + '/');
      else if (item.isFile() && media.test(name)) names.add(name);
    }
  }
  visit(source);
  return [...names].sort();
}

const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

export function copyMobileAssets(root, destination = path.join(root, 'mobile', 'www')) {
  const assets = {};
  for (const name of mobileAssetPaths(root)) {
    const input = path.join(root, 'public', name), output = path.join(destination, name);
    fs.mkdirSync(path.dirname(output), {recursive:true});
    fs.copyFileSync(input, output);
    assets[name] = digest(output);
  }
  fs.writeFileSync(path.join(destination, 'asset-manifest.json'), JSON.stringify({schemaVersion:1, assets}, null, 2) + '\n');
  return assets;
}

export function verifyMobileAssets(root, destination = path.join(root, 'mobile', 'www')) {
  const missing = [], changed = [];
  for (const name of mobileAssetPaths(root)) {
    const output = path.join(destination, name);
    if (!fs.existsSync(output)) missing.push(name);
    else if (digest(output) !== digest(path.join(root, 'public', name))) changed.push(name);
  }
  return {ok:missing.length === 0 && changed.length === 0, missing, changed};
}
