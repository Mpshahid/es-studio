// ES Studio library — three.js loader (ES modules).
//
//   import * as THREE from 'three';
//   import { initLibrary, loadAsset, loadHDRI, pbrMaterial, find, credits } from '<lib>/lib/assetlib.js';
//   await initLibrary('/asset-library/');                  // URL where tools/asset-library is served
//   await loadHDRI('potsdamer_platz', renderer, scene);     // environment (+ background unless {background:false})
//   const tree = await loadAsset('island_tree_01', { position: [3, 0, -2], rotationY: 0.4, scale: 0.7 });
//   scene.add(tree);
//   const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), pbrMaterial('terrazzo_tiles', { width: 10, height: 10 }));
//
// Units are metres. glTF is +Y up; an asset's front faces +Z (towards a default camera). Origin = floor centre.
// Rooms/sets keep room coordinates: Blender (x, y, z) -> three.js (x, z, -y).
// Each glb is fetched once and cloned for every later loadAsset call (materials and geometry are shared).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

let BASE = '', CATALOG = null;
const gltfCache = new Map(), texCache = new Map();
const gltfLoader = new GLTFLoader();

export async function initLibrary(baseUrl = '/asset-library/') {
  BASE = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
  CATALOG = await (await fetch(BASE + 'catalog.json')).json();
  return CATALOG;
}

export function entry(name) {
  const e = CATALOG?.assets.find(a => a.id === name);
  if (!e) throw new Error(`asset "${name}" is not in the catalog (open ${BASE}catalog.html)`);
  return e;
}

export function find({ tag, category, kind } = {}) {
  return CATALOG.assets.filter(a => (!tag || (a.tags || []).includes(tag)) && (!category || a.category === category) && (!kind || a.kind === kind)).map(a => a.id);
}

export function credits(names) {
  return [...new Set(names.map(n => entry(n).credit).filter(Boolean))];
}

export async function loadAsset(name, { position = [0, 0, 0], rotationY = 0, scale = 1, shadows = true } = {}) {
  const e = entry(name);
  if (!e.glb) throw new Error(`${name} has no glb (kind ${e.kind})`);
  if (!gltfCache.has(name)) gltfCache.set(name, gltfLoader.loadAsync(BASE + e.glb));
  const gltf = await gltfCache.get(name);
  const obj = gltf.scene.clone(true);
  obj.name = name;
  obj.position.set(...position);
  obj.rotation.y = rotationY;
  if (Array.isArray(scale)) obj.scale.set(...scale); else obj.scale.setScalar(scale);
  if (shadows) obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  obj.userData.asset = { id: name, licence: e.licence, credit: e.credit || null };
  return obj;
}

export async function loadHDRI(name, renderer, scene, { background = true, intensity = 1.0, blur = 0 } = {}) {
  const e = entry(name);
  const hdr = await new RGBELoader().loadAsync(BASE + e.file);
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(hdr).texture;
  scene.environment = env;
  scene.environmentIntensity = intensity;
  if (background) { scene.background = hdr; scene.backgroundBlurriness = blur; scene.backgroundIntensity = intensity; }
  pmrem.dispose();
  return env;
}

function tex(url, srgb) {
  const key = url + (srgb ? '#s' : '');
  if (!texCache.has(key)) {
    const t = new THREE.TextureLoader().load(url);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    texCache.set(key, t);
  }
  return texCache.get(key).clone();
}

// PBR material from a library texture set. width/height = size in metres of the surface it goes on
// (sets the repeat so one tile = the texture's real size, catalog field tile_m). Or pass repeat: [u, v].
export function pbrMaterial(name, { width = null, height = null, repeat = null, color = null, roughness = null } = {}) {
  const e = entry(name);
  const m = e.maps, tile = e.tile_m || 2;
  const rep = repeat || [width ? width / tile : 1, height ? height / tile : 1];
  const mat = new THREE.MeshStandardMaterial({ color: color ?? 0xffffff });
  const set = (t) => { t.repeat.set(rep[0], rep[1]); return t; };
  if (m.diff) mat.map = set(tex(BASE + m.diff, true));
  if (m.nor_gl) mat.normalMap = set(tex(BASE + m.nor_gl, false));
  if (m.rough) mat.roughnessMap = set(tex(BASE + m.rough, false));
  if (m.ao) mat.aoMap = set(tex(BASE + m.ao, false));
  if (m.metal) { mat.metalnessMap = set(tex(BASE + m.metal, false)); mat.metalness = 1; }
  if (roughness !== null) mat.roughness = roughness;
  mat.name = name;
  return mat;
}

// Blender room/set coordinates -> three.js position
export const fromBlender = (x, y, z) => [x, z, -y];
