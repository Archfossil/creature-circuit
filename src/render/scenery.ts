// The battle arena's surroundings, per biome: leafy trees, snowy pines, cacti, boulders, cloud puffs, grass, flowers
// and stones, plus the arena's flagstone floor and the patchy ground. Everything that repeats is instanced, so a whole
// forest costs a handful of draw calls. Shared geometry, textures and materials are made once; each battle's
// instances are thrown away with `disposeScenery`.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Biome } from '../data/schema';

const NOISE = /* glsl */`
  float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * n2(p); p *= 2.03; a *= 0.5; } return s; }
`;

/** Patch a standard material's shader: `vert` runs after the vertex is placed (world position in `vW`), `frag` after its colour is read. */
function patch(m: THREE.MeshStandardMaterial, key: string, frag: string, vert = '', uniforms: Record<string, THREE.IUniform> = {}) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    const u = Object.keys(uniforms).map((k) => `uniform ${typeof uniforms[k].value === 'number' ? 'float' : 'vec3'} ${k};`).join('\n');
    s.vertexShader = `varying vec3 vW; varying vec3 vObjN; varying vec3 vObjP;\n${u}\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        wp = instanceMatrix * wp;
      #endif
      vW = (modelMatrix * wp).xyz; vObjN = normal; vObjP = position;
      ${vert}`);
    s.fragmentShader = `varying vec3 vW; varying vec3 vObjN; varying vec3 vObjP;\n${u}\n${NOISE}\n` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${frag}`);
  };
  m.customProgramCacheKey = () => key;
}

// ── Textures drawn once on a canvas ─────────────────────────────────────────
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pickOf = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];

function canvasTexture(size: number, draw: (g: CanvasRenderingContext2D) => void, aniso = 4): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  return t;
}

/** A sprig of three leaves, white so each instance's colour tints it. */
const leafTexture = () => canvasTexture(128, (g) => {
  g.translate(64, 64);
  for (const [dx, dy, rot, s] of [[0, 10, 0, 1], [-22, -12, -0.7, 0.8], [22, -14, 0.7, 0.8]] as const) {
    g.save(); g.translate(dx, dy); g.rotate(rot); g.scale(s, s);
    g.beginPath(); g.moveTo(0, 46); g.bezierCurveTo(30, 20, 26, -30, 0, -50); g.bezierCurveTo(-26, -30, -30, 20, 0, 46); g.closePath();
    const gr = g.createLinearGradient(-20, 0, 20, 0); gr.addColorStop(0, '#dcdcdc'); gr.addColorStop(0.5, '#ffffff'); gr.addColorStop(1, '#c4c4c4');
    g.fillStyle = gr; g.fill();
    g.strokeStyle = '#b8b8b8'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 44); g.lineTo(0, -44); g.stroke();
    g.lineWidth = 1;
    for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(0, i * 11); g.lineTo(14, i * 11 - 10); g.moveTo(0, i * 11); g.lineTo(-14, i * 11 - 10); g.stroke(); }
    g.restore();
  }
});

/** A spray of pine needles fanning from a twig. */
const needleTexture = () => canvasTexture(128, (g) => {
  g.translate(64, 120);
  g.strokeStyle = '#d8d8d8'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -110); g.stroke();
  for (let i = 0; i < 26; i++) {
    const y = -8 - i * 4, side = i % 2 ? 1 : -1, len = 34 - i * 0.7;
    g.strokeStyle = i % 3 ? '#ffffff' : '#cfcfcf'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, y); g.lineTo(side * len, y - 18); g.stroke();
  }
});

/** The arena floor: rings of laid stones round the middle, with grout, grain and specks of moss. */
const flagstoneTexture = () => canvasTexture(1024, (g) => {
  const S = 1024, cx = S / 2, cy = S / 2;
  g.fillStyle = '#6b6354'; g.fillRect(0, 0, S, S);
  for (let ring = 0; ring < 9; ring++) {
    const r0 = ring === 0 ? 0 : 40 + (ring - 1) * 60, r1 = 40 + ring * 60;
    const n = ring === 0 ? 1 : Math.round((Math.PI * (r0 + r1)) / 70);
    const off = Math.random(), gap = 3.5, steps = 6;
    for (let i = 0; i < n; i++) {
      const a0 = ((i + off) / n) * Math.PI * 2, a1 = ((i + 1 + off) / n) * Math.PI * 2;
      const ga = ring === 0 ? 0 : gap / r1, b0 = a0 + ga, b1 = a1 - ga;
      g.beginPath();
      for (let k = 0; k <= steps; k++) { const a = b0 + (b1 - b0) * k / steps, rr = r1 - gap + rnd(-2, 2); g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
      for (let k = steps; k >= 0; k--) { const a = b0 + (b1 - b0) * k / steps, rr = Math.max(0, r0 + gap + rnd(-2, 2)); g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
      g.closePath();
      g.fillStyle = `hsl(${rnd(30, 48)} ${rnd(8, 20)}% ${rnd(66, 88)}%)`;
      g.fill();
    }
  }
  const img = g.getImageData(0, 0, S, S), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 16; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  for (let i = 0; i < 700; i++) {
    g.fillStyle = `rgba(${rnd(70, 100)},${rnd(110, 140)},${rnd(60, 80)},${rnd(0.12, 0.3)})`;
    const a = rnd(0, 6.28), r = rnd(30, 500);
    g.beginPath(); g.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, rnd(1, 4), 0, 6.28); g.fill();
  }
}, 8);

// ── Shared pieces, made on first use ────────────────────────────────────────
let kit: ReturnType<typeof makeKit> | null = null;
function makeKit() {
  const trunk = new THREE.CylinderGeometry(0.16, 0.3, 1, 8, 5);
  const tp = trunk.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tp.count; i++) tp.setX(i, tp.getX(i) + Math.sin(tp.getY(i) * 3) * 0.05); // a slight kink
  trunk.translate(0, 0.5, 0); trunk.computeVertexNormals();
  const bough = new THREE.CylinderGeometry(0.05, 0.1, 1, 6); bough.translate(0, 0.5, 0);
  const lumpy = (detail: number, amt: number) => {
    const geo = mergeVertices(new THREE.IcosahedronGeometry(1, detail).deleteAttribute('normal').deleteAttribute('uv')), p = geo.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(1 + (Math.sin(v.x * 5) * Math.cos(v.z * 4) * 0.08 + Math.sin(v.y * 7) * 0.05) * amt); p.setXYZ(i, v.x, v.y, v.z); }
    geo.computeVertexNormals();
    return geo;
  };
  const blade = new THREE.PlaneGeometry(0.05, 0.42, 1, 3);
  blade.translate(0, 0.21, 0);
  const bp = blade.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bp.count; i++) { const y = bp.getY(i) / 0.42; bp.setX(i, bp.getX(i) * (1 - y)); bp.setZ(i, y * y * 0.12); }
  blade.computeVertexNormals();
  const petal = new THREE.CircleGeometry(0.06, 5); petal.rotateX(-Math.PI / 2);
  const cactus = new THREE.CapsuleGeometry(0.22, 1, 4, 10); cactus.translate(0, 0.72, 0);

  const bark = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 });
  patch(bark, 'bark', `
    float ridges = fbm(vec2(vW.x * 9.0 + vW.z * 9.0, vW.y * 1.6));
    diffuseColor.rgb *= 0.55 + smoothstep(0.35, 0.7, ridges) * 0.7;`);
  const foliage = (map: THREE.Texture, key: string) => {
    const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 });
    // leaves seen from behind are lit through, a touch warmer
    patch(m, key, 'if (!gl_FrontFacing) diffuseColor.rgb *= vec3(1.08, 1.14, 0.9);');
    return m;
  };
  const stone = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 });
  const moss = { value: new THREE.Color('#55732f') }, lava = { value: 0 };
  patch(stone, 'stone', `
    diffuseColor.rgb *= 0.72 + fbm(vObjP.xy * 6.0 + vObjP.z * 3.0) * 0.5;
    diffuseColor.rgb = mix(diffuseColor.rgb, uMoss, smoothstep(0.35, 0.8, normalize(vObjN).y) * smoothstep(0.45, 0.62, fbm(vObjP.xz * 5.0)));
    float crack = 1.0 - smoothstep(0.0, 0.022, abs(fbm(vObjP.xz * 3.0 + vObjP.y * 2.0) - 0.5));
    totalEmissiveRadiance += vec3(1.0, 0.32, 0.04) * crack * uLava * (1.0 - smoothstep(0.0, 0.9, vObjP.y)) * 1.4;`, '', { uMoss: moss, uLava: lava });
  const grass = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 });
  patch(grass, 'grass', 'diffuseColor.rgb *= mix(0.45, 1.15, clamp(vObjP.y / 0.42, 0.0, 1.0));');
  const cactusMat = new THREE.MeshStandardMaterial({ color: '#4f8a3a', roughness: 0.7 });
  patch(cactusMat, 'cactus', 'float ang = atan(vObjP.x, vObjP.z); diffuseColor.rgb *= 0.75 + 0.3 * smoothstep(0.2, 1.0, abs(sin(ang * 6.0)));');
  return {
    trunk, bough, core: lumpy(2, 1.4), rock: lumpy(3, 1), puff: new THREE.IcosahedronGeometry(1, 3), blade, petal, cactus,
    leafCard: new THREE.PlaneGeometry(0.75, 0.75), needleCard: new THREE.PlaneGeometry(0.5, 0.75).translate(0, 0.3, 0), pineCore: new THREE.ConeGeometry(1, 1, 10, 1, true),
    bark, leaves: foliage(leafTexture(), 'leaf'), needles: foliage(needleTexture(), 'needle'),
    core_: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }),
    stone, moss, lava, grass, cactusMat,
    flower: new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide }),
    cloud: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: new THREE.Color('#ffd8ef'), emissiveIntensity: 0.25 }),
    arenaTop: new THREE.MeshStandardMaterial({ map: flagstoneTexture(), roughness: 0.9 }),
    arenaSide: new THREE.MeshStandardMaterial({ color: '#7d7466', roughness: 1 }),
  };
}
function getKit() { return (kit ??= makeKit()); }

/** The arena's materials: [side, top, bottom], in the order a cylinder's groups use them. Tint the top with `.color`. */
export function arenaMaterials(): THREE.Material[] { const k = getKit(); return [k.arenaSide, k.arenaTop, k.arenaSide]; }
export function arenaTint(c: THREE.ColorRepresentation) { getKit().arenaTop.color.set(c); getKit().arenaSide.color.set(c).multiplyScalar(0.62); }

/** The ground: the biome's colour in soft patches, with bare earth showing through here and there. */
export function groundMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#7fb069', roughness: 1 });
  const earth = { value: new THREE.Color('#6b5538') };
  patch(m, 'ground', `
    float a = fbm(vW.xz * 0.15), b = fbm(vW.xz * 1.3);
    diffuseColor.rgb *= 0.72 + a * 0.45 + b * 0.15;
    diffuseColor.rgb = mix(diffuseColor.rgb, uEarth, smoothstep(0.62, 0.75, fbm(vW.xz * 0.4 + 3.0)) * 0.45);`, '', { uEarth: earth });
  m.userData.earth = earth.value;
  return m;
}

// ── What grows where ────────────────────────────────────────────────────────
type Flora = {
  trees: 'leafy' | 'pine' | 'none';
  leaves: string[];
  snow?: boolean;
  treeCount: number;
  rocks: number;
  rock: string;
  moss: string;
  lava?: boolean;
  grass: number; // 0..1 of full density
  greens: string[];
  flowers: string[];
  cacti?: boolean;
  puffs?: boolean;
  earth: string;
};
const LUSH = ['#5f8f35', '#76a640', '#4f7d2c', '#8db54c', '#6a9a3a'];
const DRY = ['#b8a35c', '#a8904a', '#c9b878', '#9a8a50'];
const FLORA: Record<Biome, Flora> = {
  meadow:   { trees: 'leafy', leaves: ['#3f7d2c', '#5c9a35', '#2f6224', '#7aa83c'], treeCount: 22, rocks: 10, rock: '#8f8a80', moss: '#55732f', grass: 1, greens: LUSH, flowers: ['#fff6e0', '#ffd84a', '#f2a6d6', '#b9a8ff'], earth: '#6b5538' },
  forest:   { trees: 'leafy', leaves: ['#2e6a26', '#3f7d2c', '#24521d', '#4f8a33'], treeCount: 32, rocks: 12, rock: '#7f7a70', moss: '#456628', grass: 0.8, greens: ['#4f7d2c', '#5f8f35', '#3f6a26', '#6a9a3a'], flowers: ['#fff6e0', '#ffd84a'], earth: '#4f3f2a' },
  grove:    { trees: 'leafy', leaves: ['#5fb08a', '#8fd16a', '#f09ad0', '#4f9a7a', '#c48ae0'], treeCount: 24, rocks: 8, rock: '#9a94a8', moss: '#6aa36a', grass: 0.9, greens: ['#5fa86a', '#7ac07a', '#4f9a62', '#8fd18a'], flowers: ['#ffd1f5', '#b9a8ff', '#fff6e0', '#7fffe6'], earth: '#5a4a5a' },
  river:    { trees: 'leafy', leaves: ['#3f7d2c', '#5c9a35', '#2f6224', '#6aa040'], treeCount: 18, rocks: 16, rock: '#8a8f94', moss: '#55732f', grass: 0.9, greens: LUSH, flowers: ['#fff6e0', '#9fd6ff'], earth: '#6b5a40' },
  lake:     { trees: 'leafy', leaves: ['#3f7d2c', '#5c9a35', '#2f6224', '#6aa040'], treeCount: 18, rocks: 14, rock: '#8a8f94', moss: '#55732f', grass: 0.9, greens: LUSH, flowers: ['#fff6e0', '#9fd6ff', '#f2a6d6'], earth: '#6b5a40' },
  swamp:    { trees: 'leafy', leaves: ['#4f6a2a', '#3f5a24', '#66783a', '#2f4a20'], treeCount: 24, rocks: 6, rock: '#6f6a5a', moss: '#4a6a2a', grass: 1, greens: ['#5a7a3a', '#4a6a30', '#6a8040', '#3f5a2a'], flowers: ['#e8f0c0'], earth: '#3f3a2a' },
  prism:    { trees: 'leafy', leaves: ['#ff6b6b', '#ffb02e', '#ffe14a', '#5fd16a', '#4ab0ff', '#b07aff'], treeCount: 22, rocks: 8, rock: '#c8c0d8', moss: '#9ad08a', grass: 1, greens: ['#a6d86a', '#c0e07a', '#8fd07a', '#d8e890'], flowers: ['#ff6b6b', '#ffe14a', '#4ab0ff', '#b07aff', '#ff8fd8'], earth: '#a89878' },
  road:     { trees: 'leafy', leaves: ['#3f7d2c', '#5c9a35', '#6aa040'], treeCount: 12, rocks: 14, rock: '#9a9488', moss: '#6a7a3a', grass: 0.6, greens: ['#7a9a45', '#8aa850', '#9ab060', '#6a8a3a'], flowers: ['#fff6e0', '#ffd84a'], earth: '#8a7350' },
  tundra:   { trees: 'pine', leaves: ['#2f5a48', '#3a6a52', '#28503f'], snow: true, treeCount: 24, rocks: 14, rock: '#9aa4b0', moss: '#e8f0f8', grass: 0.25, greens: ['#b8c8b0', '#a8b8a8', '#c8d4c0'], flowers: [], earth: '#c8d4dc' },
  deepwood: { trees: 'pine', leaves: ['#1a3a22', '#22462a', '#15301c'], treeCount: 36, rocks: 12, rock: '#5a5a52', moss: '#2f5a2a', grass: 0.6, greens: ['#2f5a2a', '#3a6a30', '#264a24'], flowers: ['#9fffd8'], earth: '#2a2418' },
  mountain: { trees: 'pine', leaves: ['#2f5a3a', '#3a6a42', '#28503a'], treeCount: 12, rocks: 30, rock: '#8c8f99', moss: '#6a7a5a', grass: 0.4, greens: ['#7a8a5a', '#8a9a68', '#6a7a50'], flowers: ['#b9a8ff', '#fff6e0'], earth: '#6a6a6a' },
  desert:   { trees: 'none', leaves: [], treeCount: 0, rocks: 18, rock: '#d8b87a', moss: '#c9a868', grass: 0.12, greens: DRY, flowers: [], cacti: true, earth: '#d0a868' },
  badlands: { trees: 'none', leaves: [], treeCount: 0, rocks: 30, rock: '#b8693a', moss: '#a8703f', grass: 0.15, greens: DRY, flowers: [], cacti: true, earth: '#a86a3a' },
  canyon:   { trees: 'none', leaves: [], treeCount: 0, rocks: 34, rock: '#c4703a', moss: '#a8603a', grass: 0.15, greens: DRY, flowers: ['#ffd84a'], earth: '#a8582e' },
  coast:    { trees: 'none', leaves: [], treeCount: 0, rocks: 22, rock: '#9a958c', moss: '#6a8a5a', grass: 0.35, greens: ['#a8b070', '#98a060', '#b8b880'], flowers: ['#fff6e0'], earth: '#e0d2a8' },
  volcanic: { trees: 'none', leaves: [], treeCount: 0, rocks: 34, rock: '#3a3230', moss: '#2a2422', lava: true, grass: 0, greens: [], flowers: [], earth: '#2a2220' },
  cloud:    { trees: 'none', leaves: [], treeCount: 0, rocks: 0, rock: '#ffffff', moss: '#ffffff', grass: 0, greens: [], flowers: [], puffs: true, earth: '#f8d0ea' },
};

/** Where things may stand: behind and beside the arena, never between it and the camera. */
function backdropSpot(rMin: number, rMax: number): THREE.Vector3 {
  const a = Math.PI * (1.0 + Math.random() * 1.0), r = rMin + Math.random() * (rMax - rMin);
  return new THREE.Vector3(Math.cos(a) * r * 1.3, 0, Math.sin(a) * r - 2);
}

const Y0 = -0.31; // the ground's height

export type Quality = 'fast' | 'balanced' | 'detailed';
/** How much each graphics setting draws. Leaf and needle cards cost the most (overdraw from their cut-out edges), then grass. */
const TIER: Record<Quality, { trees: number; leaves: number; leafShadows: boolean; grass: number; grassFar: number; flowers: number; rocks: number; props: number }> = {
  fast:     { trees: 0.6,  leaves: 0.35, leafShadows: false, grass: 7000,  grassFar: 15, flowers: 300,  rocks: 0.6,  props: 0.6 },
  balanced: { trees: 0.85, leaves: 0.6,  leafShadows: false, grass: 22000, grassFar: 26, flowers: 900,  rocks: 0.85, props: 0.8 },
  detailed: { trees: 1,    leaves: 1,    leafShadows: true,  grass: 50000, grassFar: 32, flowers: 1400, rocks: 1,    props: 1 },
};

/** Build the scenery for a biome. Add the group to the scene; call `disposeScenery` on it when the battle's over. */
export function buildScenery(biome: Biome, quality: Quality, ground: THREE.MeshStandardMaterial): THREE.Group {
  const k = getKit(), F = FLORA[biome] ?? FLORA.meadow, Q = TIER[quality];
  const out = new THREE.Group();
  out.name = 'scenery';
  (ground.userData.earth as THREE.Color).set(F.earth);
  k.moss.value.set(F.moss); k.lava.value = F.lava ? 1 : 0;

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), col = new THREE.Color();
  const UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
  /** Collects instances of one geometry + material and turns them into one InstancedMesh. */
  const batch = (geo: THREE.BufferGeometry, mat: THREE.Material, shadow: boolean) => {
    const ms: THREE.Matrix4[] = [], cs: THREE.Color[] = [];
    return {
      add(mat4: THREE.Matrix4, c?: THREE.Color) { ms.push(mat4.clone()); cs.push((c ?? col.set('#ffffff')).clone()); },
      done() {
        if (!ms.length) return;
        const im = new THREE.InstancedMesh(geo, mat, ms.length);
        ms.forEach((x, i) => { im.setMatrixAt(i, x); im.setColorAt(i, cs[i]); });
        im.castShadow = shadow; im.receiveShadow = true;
        im.computeBoundingSphere();
        out.add(im);
      },
    };
  };
  const leafScale = Q.leaves;
  const trunks = batch(k.trunk, k.bark, true), boughs = batch(k.bough, k.bark, Q.leafShadows);
  const cores = batch(k.core, k.core_, true), pineCores = batch(k.pineCore, k.core_, true);
  // the solid cores under the leaves cast the canopy's shadow, unless the leaves cast their own (Detailed)
  const leaves = batch(k.leafCard, k.leaves, Q.leafShadows), needles = batch(k.needleCard, k.needles, Q.leafShadows);

  // ── trees ──
  const nTrees = Math.round(F.treeCount * Q.trees);
  for (let t = 0; t < nTrees; t++) {
    const at = backdropSpot(12, 26), size = (0.8 + Math.random() * 0.7) * 1.15, spin = Math.random() * 6.28;
    const tree = new THREE.Matrix4().compose(v.set(at.x, Y0, at.z), q.setFromAxisAngle(UP, spin), s3.setScalar(size));
    const place = (local: THREE.Matrix4) => new THREE.Matrix4().multiplyMatrices(tree, local);
    const leafColor = (outward: THREE.Vector3) => col.set(pickOf(F.leaves)).multiplyScalar(0.7 + Math.max(0, outward.y) * 0.45 + Math.random() * 0.15);
    if (F.trees === 'leafy') {
      const h = 2.2 + Math.random() * 1.2;
      trunks.add(place(m4.compose(v.set(0, 0, 0), q.identity(), s3.set(1, h, 1))), col.set('#5a4434'));
      const clumps: [number, number, number, number][] = [[0, h + 0.6, 0, 1.25]];
      const n = 4 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.28 + Math.random() * 0.5, r = 0.8 + Math.random() * 0.5, y = h - 0.2 + Math.random() * 0.9;
        clumps.push([Math.cos(a) * r, y, Math.sin(a) * r, 0.75 + Math.random() * 0.35]);
        const from = new THREE.Vector3(0, h * 0.7, 0), to = new THREE.Vector3(Math.cos(a) * r * 0.8, y, Math.sin(a) * r * 0.8);
        boughs.add(place(m4.compose(from, q.setFromUnitVectors(UP, to.clone().sub(from).normalize()), s3.set(1, from.distanceTo(to), 1))), col.set('#5a4434'));
      }
      for (const [cx, cy, cz, cr] of clumps) {
        cores.add(place(m4.compose(v.set(cx, cy, cz), q.identity(), s3.setScalar(cr * 0.85))), col.set(pickOf(F.leaves)).multiplyScalar(0.45));
        const count = Math.round(140 * cr * cr * leafScale);
        for (let i = 0; i < count; i++) {
          const dir = new THREE.Vector3().randomDirection();
          const pos = new THREE.Vector3(cx, cy, cz).addScaledVector(dir, cr * (0.75 + Math.random() * 0.3));
          q.setFromUnitVectors(Z, dir).multiply(new THREE.Quaternion().setFromEuler(e.set(Math.random() * 0.8, Math.random() * 0.8, Math.random() * 6.28)));
          const sc = (0.8 + Math.random() * 0.5) / leafScale ** 0.5;
          leaves.add(place(m4.compose(pos, q, s3.setScalar(sc))), leafColor(dir));
        }
      }
    } else if (F.trees === 'pine') {
      const h = 3.6 + Math.random() * 1.6;
      trunks.add(place(m4.compose(v.set(0, 0, 0), q.identity(), s3.set(0.7, h * 0.6, 0.7))), col.set('#4a3828'));
      const tiers = 5;
      for (let i = 0; i < tiers; i++) {
        const f = i / (tiers - 1), y = 0.9 + f * (h - 1.2), r = 1.5 * (1 - f * 0.78), th = 1.3 - f * 0.4;
        pineCores.add(place(m4.compose(v.set(0, y + th / 2, 0), q.identity(), s3.set(r * 0.85, th, r * 0.85))), col.set(pickOf(F.leaves)).multiplyScalar(0.5));
        const count = Math.round((40 + r * 50) * leafScale);
        for (let j = 0; j < count; j++) {
          const a = Math.random() * 6.28, along = Math.random();
          const rr = r * (1 - along) + 0.08, yy = y + along * th;
          const pos = new THREE.Vector3(Math.cos(a) * rr, yy, Math.sin(a) * rr);
          const out3 = new THREE.Vector3(Math.cos(a), -0.35, Math.sin(a)).normalize();
          q.setFromUnitVectors(UP, out3).multiply(new THREE.Quaternion().setFromAxisAngle(UP, rnd(-0.6, 0.6)));
          const c = leafColor(new THREE.Vector3(0, 1 - along, 0));
          if (F.snow && Math.random() < 0.45) c.lerp(col.set('#f4f8ff'), 0.85);
          needles.add(place(m4.compose(pos, q, s3.setScalar((0.9 + Math.random() * 0.5) / leafScale ** 0.5))), c.clone());
        }
      }
    }
  }
  for (const b of [trunks, boughs, cores, pineCores, leaves, needles]) b.done();

  // ── cacti ──
  if (F.cacti) {
    const cacti = batch(k.cactus, k.cactusMat, true);
    for (let i = 0; i < Math.round(14 * Q.props); i++) {
      const at = backdropSpot(9, 24), sz = 0.8 + Math.random() * 0.9, spin = Math.random() * 6.28;
      const base = new THREE.Matrix4().compose(v.set(at.x, Y0, at.z), q.setFromAxisAngle(UP, spin), s3.setScalar(sz));
      cacti.add(base.clone().multiply(m4.compose(v.set(0, 0, 0), q.identity(), s3.set(1, 1.4, 1))));
      for (const side of [-1, 1]) if (Math.random() < 0.75) {
        const y = 0.7 + Math.random() * 0.5;
        cacti.add(base.clone().multiply(m4.compose(v.set(side * 0.38, y, 0), q.identity(), s3.set(0.6, 0.5, 0.6))));
        cacti.add(base.clone().multiply(m4.compose(v.set(side * 0.2, y - 0.2, 0), q.setFromAxisAngle(Z, side * Math.PI / 2), s3.set(0.55, 0.22, 0.55))));
      }
    }
    cacti.done();
  }

  // ── cloud puffs ──
  if (F.puffs) {
    const puffs = batch(k.puff, k.cloud, false);
    for (let i = 0; i < Math.round(24 * Q.props); i++) {
      const at = backdropSpot(11, 28), r = 1 + Math.random() * 1.6;
      for (let j = 0; j < 4; j++) puffs.add(m4.compose(v.set(at.x + rnd(-1.2, 1.2) * r, Y0 + r * 0.4 + Math.random() * r * 0.6, at.z + rnd(-0.8, 0.8) * r), q.identity(), s3.setScalar(r * rnd(0.6, 1))), col.set(pickOf(['#ffffff', '#ffe6f4', '#f4e8ff'])));
    }
    puffs.done();
  }

  // ── rocks: a scatter at the arena's foot, bigger boulders further off ──
  if (F.rocks) {
    const rocks = batch(k.rock, k.stone, true);
    const n = Math.round(F.rocks * Q.rocks);
    for (let i = 0; i < n; i++) {
      const near = i < n * 0.5;
      const at = near ? (() => { const a = Math.PI * (0.92 + Math.random() * 1.16), r = 6.9 + Math.random() * 2.5; return new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r); })() : backdropSpot(10, 26);
      const sz = near ? 0.2 + Math.random() * 0.45 : 0.6 + Math.random() * 2.2;
      rocks.add(m4.compose(v.set(at.x, Y0 + sz * 0.25, at.z), q.setFromEuler(e.set(rnd(-0.3, 0.3), Math.random() * 6.28, rnd(-0.3, 0.3))), s3.set(sz * rnd(1, 1.5), sz * rnd(0.6, 1.1), sz)), col.set(F.rock).multiplyScalar(rnd(0.85, 1.1)));
    }
    rocks.done();
  }

  // ── grass, then flowers among it ──
  const blades = Math.round(F.grass * Q.grass);
  if (blades) {
    const grass = new THREE.InstancedMesh(k.blade, k.grass, blades);
    for (let i = 0; i < blades;) {
      const a = Math.random() * 6.28, r = 6.5 + Math.pow(Math.random(), 0.8) * Q.grassFar;
      v.set(Math.cos(a) * r, Y0, Math.sin(a) * r);
      if (v.z > 6 && Math.abs(v.x) < 8) continue; // nothing right under the camera
      q.setFromEuler(e.set(rnd(-0.2, 0.2), Math.random() * 6.28, rnd(-0.2, 0.2)));
      grass.setMatrixAt(i, m4.compose(v, q, s3.set(1 + Math.random(), (0.6 + Math.random() * 0.9) * (r < 9 ? 0.7 : 1), 1)));
      grass.setColorAt(i, col.set(F.greens[i % F.greens.length]).multiplyScalar(0.85 + Math.random() * 0.3));
      i++;
    }
    grass.receiveShadow = true;
    grass.computeBoundingSphere();
    out.add(grass);
  }
  if (F.flowers.length) {
    const n = Math.round(F.grass * Q.flowers);
    const fl = batch(k.petal, k.flower, false);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, r = 6.8 + Math.random() * Q.grassFar * 0.85;
      fl.add(m4.compose(v.set(Math.cos(a) * r, Y0 + 0.25 + Math.random() * 0.2, Math.sin(a) * r), q.identity(), s3.setScalar(0.8 + Math.random() * 0.6)), col.set(pickOf(F.flowers)));
    }
    fl.done();
  }
  return out;
}

/** Free a scenery group's per-battle instances (the shared geometry and materials stay). */
export function disposeScenery(g: THREE.Object3D) {
  g.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose(); });
  g.removeFromParent();
}
