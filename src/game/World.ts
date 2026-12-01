// Sahne ortamı: gün batımı gökyüzü, ışıklar, kayan yol ("koşu bandı" yaklaşımı),
// yol kenarı ağaçları, lambalar, balonlar ve düğün takı kapıları.
// Konvoy dünyada sabit kalır; yol ve çevre kayar => kayan nokta hassasiyeti sorunu olmaz, saatlerce çalışır.
import * as THREE from 'three';
import { makeCanvasTexture } from './effects/textures';

export const ROAD_HALF = 6.2;
const PERIOD = 120; // tekrar eden çevre deseninin uzunluğu (m)
const COPIES = 11;
const BACK = 720; // konvoyun arkasına doğru (+z) uzanım: 80 araçlık konvoy + kamera payı

function noiseCanvas(g: CanvasRenderingContext2D, w: number, h: number, base: [number, number, number], amp: number, count: number) {
  g.fillStyle = `rgb(${base.join(',')})`;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < count; i++) {
    const v = (Math.random() - 0.5) * amp;
    g.fillStyle = `rgba(${base.map((b) => Math.max(0, Math.min(255, b + v))).join(',')},0.9)`;
    const s = Math.random() < 0.9 ? 1 : 2;
    g.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
}

export class World {
  readonly group = new THREE.Group();
  readonly scrollGroup = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly showLights: THREE.PointLight[] = [];
  private roadTex: THREE.Texture;
  private grassTex: THREE.Texture;
  private disposables: { dispose(): void }[] = [];
  private scroll = 0;
  envMap: THREE.Texture | null = null;
  readonly fogColor = new THREE.Color(0xe9a07a);

  constructor(private scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    scene.add(this.group);
    this.group.add(this.scrollGroup);
    scene.fog = new THREE.Fog(this.fogColor, 70, 420);
    scene.background = this.fogColor.clone();

    // ---- gökyüzü ----
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x2b4d8f) }, mid: { value: new THREE.Color(0xf0a37a) },
        bottom: { value: new THREE.Color(0xffd59a) }, sunDir: { value: new THREE.Vector3(-0.35, 0.12, -1).normalize() },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);} `,
      fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; uniform vec3 sunDir; varying vec3 vDir;
        void main(){ float h = vDir.y;
          vec3 c = mix(mid, top, smoothstep(0.02, 0.55, h));
          c = mix(bottom, c, smoothstep(-0.05, 0.08, h));
          float s = max(0.0, dot(normalize(vDir), sunDir));
          c += vec3(1.0,0.75,0.45) * (pow(s, 600.0) * 4.0 + pow(s, 12.0) * 0.35);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat);
    sky.renderOrder = -1;
    this.group.add(sky);
    this.disposables.push(sky.geometry, skyMat);

    // gökyüzünden çevre haritası (boya ve camlarda gerçekçi yansıma)
    const pm = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMat));
    const groundEnv = new THREE.Mesh(new THREE.CircleGeometry(90, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3a3a32 }));
    groundEnv.position.y = -3;
    envScene.add(groundEnv);
    // stüdyo tarzı parlak şeritler (boyada hoş yansıma çizgileri)
    for (let i = 0; i < 3; i++) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(120, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
      strip.position.set(0, 40, -40 + i * 40);
      strip.rotation.x = Math.PI / 2;
      envScene.add(strip);
    }
    this.envMap = pm.fromScene(envScene, 0.02).texture;
    scene.environment = this.envMap;
    scene.environmentIntensity = 0.9;
    envScene.traverse((o) => { if ((o as THREE.Mesh).isMesh && o !== envScene.children[0]) { (o as THREE.Mesh).geometry.dispose(); ((o as THREE.Mesh).material as THREE.Material).dispose(); } });
    pm.dispose();

    // ---- ışıklar ----
    this.hemi = new THREE.HemisphereLight(0xbfd4ff, 0x5a4636, 0.9);
    this.group.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffd2a6, 2.6);
    this.sun.position.set(-25, 30, 22);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -22; sc.right = 22; sc.top = 32; sc.bottom = -32; sc.near = 1; sc.far = 120;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    this.group.add(this.sun, this.sun.target);
    // ışık şovu için sabit sayıda nokta ışık (sayı değişmez => shader yeniden derlenmez)
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight(0xff00aa, 0, 40, 1.6);
      l.position.set(i ? 6 : -6, 7, 0);
      this.showLights.push(l);
      this.group.add(l);
    }

    // ---- yol ----
    this.roadTex = makeCanvasTexture(512, 1024, (g) => {
      noiseCanvas(g, 512, 1024, [58, 60, 64], 26, 60000);
      // lastik izi koyulukları
      for (const x of [110, 190, 320, 400]) {
        const gr = g.createLinearGradient(x - 30, 0, x + 30, 0);
        gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.13)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(x - 30, 0, 60, 1024);
      }
      g.fillStyle = '#ecebe4';
      g.fillRect(22, 0, 9, 1024); g.fillRect(481, 0, 9, 1024); // kenar çizgileri
      g.fillStyle = '#e9c949';
      g.fillRect(250, 0, 5, 1024); g.fillRect(258, 0, 5, 1024); // orta çift çizgi
      g.fillStyle = '#ecebe4';
      for (const x of [139, 372]) for (let y = 0; y < 1024; y += 256) g.fillRect(x, y, 7, 150);
    });
    this.roadTex.wrapS = this.roadTex.wrapT = THREE.RepeatWrapping;
    this.roadTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const roadLen = 1500;
    this.roadTex.repeat.set(1, roadLen / 24);
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(ROAD_HALF * 2, roadLen).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: this.roadTex, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.4 }),
    );
    road.position.z = -roadLen / 2 + BACK;
    road.receiveShadow = true;
    this.group.add(road);
    this.disposables.push(road.geometry, road.material as THREE.Material, this.roadTex);

    // ---- çimen ----
    this.grassTex = makeCanvasTexture(256, 256, (g) => noiseCanvas(g, 256, 256, [88, 112, 52], 50, 22000));
    this.grassTex.wrapS = this.grassTex.wrapT = THREE.RepeatWrapping;
    this.grassTex.repeat.set(60, 94);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1400, 2200).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: this.grassTex, roughness: 1, envMapIntensity: 0.3 }),
    );
    ground.position.set(0, -0.03, 0);
    ground.receiveShadow = true;
    this.group.add(ground);
    this.disposables.push(ground.geometry, ground.material as THREE.Material, this.grassTex);

    // kaldırım ve bariyerler (z boyunca tekdüze => kaydırmaya gerek yok)
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xbdb7ab, roughness: 0.8 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: 0.8, roughness: 0.35 });
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.16, roadLen), curbMat);
      curb.position.set(side * (ROAD_HALF + 0.8), 0.08, road.position.z);
      curb.receiveShadow = true;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, roadLen), railMat);
      rail.position.set(side * (ROAD_HALF + 1.7), 0.75, road.position.z);
      this.group.add(curb, rail);
      this.disposables.push(curb.geometry, rail.geometry);
    }
    this.disposables.push(curbMat, railMat);

    this.buildScenery();
    this.buildDistant();
  }

  private buildScenery() {
    const rnd = mulberry(42);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    // ağaçlar: yuvarlak yapraklı + servi
    const trunkGeo = new THREE.CylinderGeometry(0.15, 0.22, 2.2, 6).translate(0, 1.1, 0);
    const leafGeo = new THREE.IcosahedronGeometry(1.6, 1).translate(0, 3.4, 0);
    const cypressGeo = new THREE.ConeGeometry(0.9, 6.5, 8).translate(0, 4.2, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b4330, roughness: 1 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
    const perPeriod = 22;
    const total = perPeriod * COPIES;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, total);
    const leaves = new THREE.InstancedMesh(leafGeo, leafMat, total);
    const cypress = new THREE.InstancedMesh(cypressGeo, leafMat, total);
    let nl = 0, nc = 0, nt = 0;
    const pattern: { x: number; z: number; s: number; type: number; c: number }[] = [];
    for (let i = 0; i < perPeriod; i++) {
      const side = i % 2 ? 1 : -1;
      pattern.push({
        x: side * (ROAD_HALF + 4 + rnd() * 14), z: rnd() * PERIOD, s: 0.8 + rnd() * 0.6,
        type: rnd() < 0.4 ? 1 : 0, c: rnd(),
      });
    }
    for (let k = 0; k < COPIES; k++) {
      for (const p of pattern) {
        const z = -p.z - k * PERIOD + BACK;
        dummy.position.set(p.x, 0, z);
        dummy.scale.setScalar(p.s);
        dummy.rotation.y = p.c * 6;
        dummy.updateMatrix();
        trunks.setMatrixAt(nt++, dummy.matrix);
        color.setHSL(0.22 + p.c * 0.12, 0.45, 0.24 + p.c * 0.1);
        if (p.type === 0) { leaves.setMatrixAt(nl, dummy.matrix); leaves.setColorAt(nl, color); nl++; }
        else { cypress.setMatrixAt(nc, dummy.matrix); cypress.setColorAt(nc, color.offsetHSL(0.05, 0, -0.08)); nc++; }
      }
    }
    trunks.count = nt;
    leaves.count = nl; cypress.count = nc;
    for (const m of [trunks, leaves, cypress]) { m.castShadow = false; m.frustumCulled = false; this.scrollGroup.add(m); }
    this.disposables.push(trunkGeo, leafGeo, cypressGeo, trunkMat, leafMat, trunks, leaves, cypress);

    // sokak lambaları + balonlar
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.12, 7, 6).translate(0, 3.5, 0);
    const armGeo = new THREE.BoxGeometry(1.8, 0.1, 0.12).translate(-0.9, 7, 0);
    const bulbGeo = new THREE.SphereGeometry(0.22, 8, 6).translate(-1.7, 6.85, 0);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, metalness: 0.6, roughness: 0.4 });
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff2cc, emissive: 0xffd88a, emissiveIntensity: 2 });
    const lampsPer = 4;
    const nLamps = lampsPer * 2 * COPIES;
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, nLamps);
    const arms = new THREE.InstancedMesh(armGeo, poleMat, nLamps);
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, nLamps);
    const balloonGeo = new THREE.SphereGeometry(0.32, 10, 8).scale(1, 1.2, 1);
    const balloonMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.1 });
    const balloons = new THREE.InstancedMesh(balloonGeo, balloonMat, nLamps * 3);
    const bcolors = [0xff4f8b, 0xffffff, 0xffd166, 0xe63946, 0xf7a1c4];
    let li = 0, bi = 0;
    for (let k = 0; k < COPIES; k++) {
      for (let j = 0; j < lampsPer; j++) {
        for (const side of [-1, 1]) {
          const z = -(j * (PERIOD / lampsPer) + (side > 0 ? 15 : 0)) - k * PERIOD + BACK;
          dummy.position.set(side * (ROAD_HALF + 2.3), 0, z);
          dummy.scale.setScalar(1);
          dummy.rotation.set(0, side > 0 ? 0 : Math.PI, 0);
          dummy.updateMatrix();
          poles.setMatrixAt(li, dummy.matrix); arms.setMatrixAt(li, dummy.matrix); bulbs.setMatrixAt(li, dummy.matrix);
          li++;
          for (let b = 0; b < 3; b++) {
            dummy.position.set(side * (ROAD_HALF + 2.3) + (b - 1) * 0.45, 4.2 + (b % 2) * 0.35, z + (b - 1) * 0.2);
            dummy.rotation.set(0, 0, 0);
            dummy.updateMatrix();
            balloons.setMatrixAt(bi, dummy.matrix);
            balloons.setColorAt(bi, color.set(bcolors[(bi + k) % bcolors.length]));
            bi++;
          }
        }
      }
    }
    for (const m of [poles, arms, bulbs, balloons]) { m.frustumCulled = false; this.scrollGroup.add(m); }
    this.disposables.push(poleGeo, armGeo, bulbGeo, poleMat, bulbMat, balloonGeo, balloonMat, poles, arms, bulbs, balloons);

    // düğün takı kapısı (her periyotta bir)
    const archTex = makeCanvasTexture(1024, 160, (g) => {
      const gr = g.createLinearGradient(0, 0, 1024, 0);
      gr.addColorStop(0, '#b3125a'); gr.addColorStop(0.5, '#e8467c'); gr.addColorStop(1, '#b3125a');
      g.fillStyle = gr; g.fillRect(0, 0, 1024, 160);
      g.strokeStyle = '#ffd98a'; g.lineWidth = 10; g.strokeRect(8, 8, 1008, 144);
      g.fillStyle = '#fff'; g.font = '800 92px system-ui,-apple-system,sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('💍 MUTLULUKLAR 💍', 512, 84);
    });
    const archMat = new THREE.MeshStandardMaterial({ map: archTex, emissive: 0xffffff, emissiveMap: archTex, emissiveIntensity: 0.35, side: THREE.DoubleSide });
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.6 });
    const pillarGeo = new THREE.CylinderGeometry(0.35, 0.42, 7.5, 10).translate(0, 3.75, 0);
    const bannerGeo = new THREE.PlaneGeometry(ROAD_HALF * 2 + 3.6, 2.1);
    const flowerGeo = new THREE.IcosahedronGeometry(0.28, 0);
    const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
    for (let k = 0; k < COPIES; k++) {
      const z = -60 - k * PERIOD + BACK;
      const arch = new THREE.Group();
      arch.position.z = z;
      for (const side of [-1, 1]) {
        const p = new THREE.Mesh(pillarGeo, pillarMat);
        p.position.x = side * (ROAD_HALF + 1.8);
        arch.add(p);
      }
      const banner = new THREE.Mesh(bannerGeo, archMat);
      banner.position.y = 7.2;
      arch.add(banner);
      const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, 30);
      for (let f = 0; f < 30; f++) {
        dummy.position.set(-ROAD_HALF - 1.8 + (f / 29) * (ROAD_HALF * 2 + 3.6), 8.35 + Math.sin(f) * 0.1, 0);
        dummy.updateMatrix();
        flowers.setMatrixAt(f, dummy.matrix);
        flowers.setColorAt(f, color.set(f % 3 ? 0xffffff : 0xff7aa8));
      }
      arch.add(flowers);
      this.disposables.push(flowers);
      this.scrollGroup.add(arch);
    }
    this.disposables.push(archTex, archMat, pillarMat, pillarGeo, bannerGeo, flowerGeo, flowerMat);
  }

  private buildDistant() {
    // uzak tepeler ve şehir silüeti (sabit; sonsuza yakın olduğu için kaydırılmaz)
    const rnd = mulberry(7);
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x6d7a5a, roughness: 1, flatShading: true });
    const hillGeo = new THREE.IcosahedronGeometry(1, 1);
    const hills = new THREE.InstancedMesh(hillGeo, hillMat, 26);
    const d = new THREE.Object3D();
    const c = new THREE.Color();
    for (let i = 0; i < 26; i++) {
      const side = i % 2 ? 1 : -1;
      d.position.set(side * (90 + rnd() * 200), -10, -150 - rnd() * 450);
      d.scale.set(40 + rnd() * 70, 25 + rnd() * 40, 40 + rnd() * 60);
      d.updateMatrix();
      hills.setMatrixAt(i, d.matrix);
      hills.setColorAt(i, c.setHSL(0.22 + rnd() * 0.08, 0.25, 0.32 + rnd() * 0.1));
    }
    this.group.add(hills);
    const bMat = new THREE.MeshStandardMaterial({ color: 0x8a8fa0, roughness: 0.9 });
    const bGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const blds = new THREE.InstancedMesh(bGeo, bMat, 40);
    for (let i = 0; i < 40; i++) {
      d.position.set(-160 + i * 8 + rnd() * 4, 0, -520 - rnd() * 40);
      d.scale.set(6 + rnd() * 6, 15 + rnd() * 45, 8);
      d.updateMatrix();
      blds.setMatrixAt(i, d.matrix);
    }
    this.group.add(blds);
    this.disposables.push(hillMat, hillGeo, hills, bMat, bGeo, blds);
  }

  update(dt: number, speed: number, focusZ: number) {
    this.scroll += speed * dt;
    this.roadTex.offset.y = (this.roadTex.offset.y + (speed * dt) / 24) % 1;
    this.grassTex.offset.y = (this.grassTex.offset.y + (speed * dt) / (2200 / 94)) % 1;
    this.scrollGroup.position.z = this.scroll % PERIOD;
    this.sun.position.set(-25, 30, focusZ + 22);
    this.sun.target.position.set(0, 0, focusZ);
  }

  setShadowQuality(mapSize: number) {
    this.sun.castShadow = mapSize > 0;
    if (mapSize > 0 && this.sun.shadow.mapSize.x !== mapSize) {
      this.sun.shadow.mapSize.set(mapSize, mapSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
  }

  dispose() {
    this.disposables.forEach((d) => d.dispose());
    this.envMap?.dispose();
    this.group.removeFromParent();
    this.scene.fog = null;
  }
}

function mulberry(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
