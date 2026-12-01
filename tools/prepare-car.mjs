// Gerçekçi araç modelini oyuna hazırlar.
//
// Kaynak: Khronos glTF Sample Assets — "CarConcept" (CC-BY 4.0), kendisi Sketchfab'daki "Unity Fan"
// kullanıcısının kamu malı (CC0) "Free Concept Car 004" modelinden türetilmiştir.
// Lisans logo ve ticari markaları KAPSAMAZ; bu yüzden betik tüm Khronos logolarını (plaka, direksiyon amblemi,
// logo içeren emissive dokular, lastik yanağındaki yazı) kaldırır.
//
// Kullanım:  node tools/prepare-car.mjs <CarConcept.glb> public/models/concept-car.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { prune, dedup, weld, simplify, textureCompress, resample } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const [, , input, output] = process.argv;
if (!input || !output) { console.error('Kullanım: node tools/prepare-car.mjs <girdi.glb> <çıktı.glb>'); process.exit(1); }

await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(input);
const root = doc.getRoot();

// 1) Görünmeyen iç mekân + logolu parçaları sil (cam opak yapılacağı için iç mekân görünmez)
const REMOVE = /^(Interior|Engine|License Plate|BodyHoodInterior|BodyHoodUnder)/;
for (const node of root.listNodes()) {
  if (REMOVE.test(node.getName())) node.dispose();
}

// 2) Malzemeleri sadeleştir ve logoları temizle
for (const m of root.listMaterials()) {
  const name = m.getName() ?? '';
  // logo dokusu emissive olarak kullanılıyor -> kaldır
  if (m.getEmissiveTexture()) { m.setEmissiveTexture(null); m.setEmissiveFactor([0, 0, 0]); }
  // lastik yanağı dokusunda küçük logo yazısı var -> düz kauçuk rengi
  if (/^Tireside/.test(name)) { m.setBaseColorTexture(null); m.setBaseColorFactor([0.06, 0.06, 0.065, 1]); }
  if (/^License/.test(name)) { m.setBaseColorTexture(null); }
  // pahalı/oyunda gereksiz uzantılar: iridescence, transmission (cam oyunda opak koyu camla değiştirilir)
  for (const ext of m.listExtensions()) {
    const n = ext.extensionName;
    if (n === 'KHR_materials_iridescence' || n === 'KHR_materials_transmission') m.setExtension(n, null);
  }
}
// malzeme varyantlarını kaldır (yalnızca varsayılan boya kalır; oyun boyayı kendisi değiştirir)
for (const ext of root.listExtensionsUsed()) {
  if (ext.extensionName === 'KHR_materials_variants') ext.dispose();
}

await doc.transform(
  prune(),
  dedup(),
  weld(),
  simplify({ simplifier: MeshoptSimplifier, ratio: 0.35, error: 0.0008 }),
  resample(),
  // dokuları küçült (512px) ve WebP'ye çevir: indirme boyutu ve GPU belleği için
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512] }),
  prune(),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });

// rapor
let tris = 0;
for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) {
  const idx = p.getIndices();
  tris += idx ? idx.getCount() / 3 : p.getAttribute('POSITION').getCount() / 3;
}
await io.write(output, doc);
console.log(`Tamam: ${output} — ${root.listNodes().length} düğüm, ${root.listMaterials().length} malzeme, ~${Math.round(tris)} üçgen`);
console.log('Malzemeler:', root.listMaterials().map((m) => m.getName()).join(', '));
