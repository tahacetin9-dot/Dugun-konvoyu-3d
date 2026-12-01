// Gerçekçi GLB araç modelini yükleyip oyunun araç şablonuna (CarTemplate) dönüştürür.
// - Gövde parçaları malzemeye göre birleştirilir (araç başına ~11 çizim çağrısı)
// - Tekerlekler (lastik + jant) ayrı tutulur, dönebilsin diye merkezlenir
// - Boya malzemesi oyuncunun rengine göre değiştirilir
// Model: tools/prepare-car.mjs ile hazırlanan Khronos "CarConcept" (CC-BY 4.0, logolar çıkarıldı).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CarTemplate } from './CarFactory';
import type { CarStyle } from './carModels';

/** GLB malzeme adı -> oyun parça anahtarı */
function keyFor(matName: string): string {
  if (/^Paint 1/.test(matName)) return 'paint';
  if (/^Paint 2/.test(matName)) return 'paint2';
  if (/^Glass/.test(matName)) return 'glass';
  if (/^Headlight/.test(matName)) return 'headlight';
  if (/^Brakelight/.test(matName)) return 'taillight';
  if (/^Signallight/.test(matName)) return 'signal';
  if (/^Mirror/.test(matName)) return 'chrome';
  if (/^Brake$/.test(matName)) return 'caliper';
  if (/^Rim/.test(matName)) return 'rim';
  if (/^Tire/.test(matName)) return 'tire';
  if (/^Disc/.test(matName)) return 'disc';
  return 'mech:' + (matName || 'misc');
}

/** Nicemlenmiş (meshopt) öznitelikleri Float32'ye çevir, yalnızca position/normal/uv bırak */
function normalizeGeo(src: THREE.BufferGeometry, m: THREE.Matrix4): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const n = src.attributes.position.count;
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) {
    const a = src.attributes[name] as THREE.BufferAttribute | undefined;
    const arr = new Float32Array(n * size);
    if (a) for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) arr[i * size + c] = a.getComponent(i, c);
    g.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  if (src.index) g.setIndex(Array.from(src.index.array as ArrayLike<number>));
  g.applyMatrix4(m);
  if (!src.attributes.normal) g.computeVertexNormals();
  return g.index ? g.toNonIndexed() : g;
}

export interface RealCarAsset { template: CarTemplate; keepMaterials: Map<string, THREE.Material> }

export async function loadRealCar(url: string): Promise<RealCarAsset> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(url);
  const scene = gltf.scene;
  // ön tekerlekler modelde direksiyon kırık kaydedilmiş: düzelt
  scene.traverse((o) => { if (/^WheelFront[LR]$/.test(o.name)) o.quaternion.identity(); });
  scene.updateMatrixWorld(true);

  // model +Z yönüne bakıyor; oyunda ileri = -Z
  const toCar = new THREE.Matrix4().makeRotationY(Math.PI);
  const buckets = new Map<string, THREE.BufferGeometry[]>();
  const keep = new Map<string, THREE.Material>();
  const wheelNodes: THREE.Object3D[] = [];
  scene.traverse((o) => { if (/^Wheel(Front|Rear)[LR]$/.test(o.name)) wheelNodes.push(o); });
  const wheelBuckets = wheelNodes.map(() => ({ tire: [] as THREE.BufferGeometry[], rim: [] as THREE.BufferGeometry[] }));

  const tmp = new THREE.Matrix4();
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const mat = mats[0] as THREE.MeshStandardMaterial;
    const key = keyFor(mat.name ?? '');
    let wi = -1;
    for (let p: THREE.Object3D | null = mesh; p; p = p.parent) { const k = wheelNodes.indexOf(p); if (k >= 0) { wi = k; break; } }
    if (wi >= 0 && (key === 'tire' || key === 'rim')) {
      // tekerlek-yerel koordinat (aks X ekseni), sonra araç yönüne çevir
      tmp.copy(wheelNodes[wi].matrixWorld).invert().multiply(mesh.matrixWorld).premultiply(toCar);
      wheelBuckets[wi][key].push(normalizeGeo(mesh.geometry, tmp));
      return;
    }
    tmp.copy(mesh.matrixWorld).premultiply(toCar);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(normalizeGeo(mesh.geometry, tmp));
    if (key.startsWith('mech:') || key === 'disc') {
      if (!keep.has(key)) {
        const c = mat.clone() as THREE.MeshStandardMaterial;
        c.emissiveMap = null; c.emissive?.set(0x000000);
        keep.set(key, c);
      }
    }
  });

  const parts: Record<string, THREE.BufferGeometry> = {};
  for (const [k, list] of buckets) {
    const g = mergeGeometries(list, false);
    list.forEach((x) => x.dispose());
    if (g) { g.computeBoundingSphere(); parts[k] = g; }
  }
  const box = new THREE.Box3();
  for (const g of Object.values(parts)) { g.computeBoundingBox(); box.union(g.boundingBox!); }

  const wheelPositions: THREE.Vector3[] = [];
  const wheelParts: { tire: THREE.BufferGeometry; rim: THREE.BufferGeometry }[] = [];
  // Car sınıfı sırası: ön sol, ön sağ, arka sol, arka sağ (araç yerel)
  const order = wheelNodes.map((n, i) => {
    const p = new THREE.Vector3().setFromMatrixPosition(n.matrixWorld).applyMatrix4(toCar);
    return { i, p };
  }).sort((a, b) => (a.p.z - b.p.z) || (a.p.x - b.p.x));
  for (const { i, p } of order) {
    wheelPositions.push(p);
    const wb = wheelBuckets[i];
    wheelParts.push({ tire: mergeGeometries(wb.tire, false)!, rim: mergeGeometries(wb.rim, false)! });
    wb.tire.forEach((x) => x.dispose()); wb.rim.forEach((x) => x.dispose());
  }
  for (const w of wheelParts) { box.union(new THREE.Box3().setFromBufferAttribute(w.tire.attributes.position as THREE.BufferAttribute)); }

  const L = box.max.z - box.min.z, W = box.max.x - box.min.x, H = box.max.y;
  const style: CarStyle = {
    id: 'real' as never, label: 'Gerçekçi spor araç', length: L, width: W, wheelR: wheelPositions[0]?.y ?? 0.38,
    frontOH: 0, rearOH: 0, clearance: 0.12, noseH: 0.7, beltH: 0.9, roofH: H, tailH: 0.95,
    wsBase: 0, roofFront: 0, roofRear: 0, rearGlassBase: 0, trunkEnd: 0, hoodBulge: 0,
    grille: 'wide', lights: 'strip', exhaust: 2, spoiler: 'none', rimSpokes: 5,
    rimColor: 0x2a2c30, caliperColor: 0xc8102e, wheelInset: 0, tireWidth: 0.28,
  };
  const zF = box.min.z, zR = box.max.z;
  const template: CarTemplate = {
    style,
    parts,
    wheelPositions,
    wheelParts,
    headlightPositions: [new THREE.Vector3(-0.65, 0.66, zF + 0.15), new THREE.Vector3(0.65, 0.66, zF + 0.15)],
    taillightPositions: [new THREE.Vector3(-0.55, 0.96, zR - 0.3), new THREE.Vector3(0.55, 0.96, zR - 0.3)],
    exhaustPositions: [new THREE.Vector3(-0.45, 0.25, zR - 0.05), new THREE.Vector3(0.45, 0.25, zR - 0.05)],
    labelHeight: H + 0.9,
  };
  return { template, keepMaterials: keep };
}
