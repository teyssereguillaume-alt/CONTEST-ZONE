/**
 * Construction visuelle des arènes à partir des définitions partagées.
 * Les éléments statiques sont fusionnés par matériau (peu d'appels de rendu).
 *
 * Pour ajouter une arène : décrire sa géométrie dans shared/maps/, puis
 * enregistrer ici un « thème visuel » (fonction de décoration) si besoin.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BoxDef, MapDef, PropDef } from '@shared/maps/types';
import {
  beltTexture,
  brickTexture,
  corrugatedTexture,
  floorTexture,
  grateTexture,
  hazardTexture,
  letterTexture,
  outlineMaterial,
  stripeTexture,
  textTexture,
  toon,
  woodTexture,
} from './Materials';

export type Quality = 'low' | 'medium' | 'high';

/** Boîte dont les UV suivent les dimensions réelles (texture répétée sans étirement). */
function worldBox(w: number, h: number, d: number, tile: number): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // Ordre des faces : +x, -x, +y, -y, +z, -z (4 sommets chacune)
  const dims: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    const [su, sv] = dims[f]!;
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uv.setXY(idx, (uv.getX(idx) * su) / tile, (uv.getY(idx) * sv) / tile);
    }
  }
  uv.needsUpdate = true;
  return g;
}

/** Regroupe des géométries par matériau puis les fusionne. */
class StaticBatcher {
  private readonly buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private readonly outlines: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, mat: THREE.Material, matrix: THREE.Matrix4, outline = 0): void {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(matrix);
    // Attributs homogènes pour la fusion
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((g.attributes.position!.count) * 2), 2));
    let list = this.buckets.get(mat);
    if (!list) this.buckets.set(mat, (list = []));
    list.push(g);
    if (outline > 0) {
      const o = geo.index ? geo.toNonIndexed() : geo.clone();
      o.computeBoundingBox();
      const size = new THREE.Vector3();
      o.boundingBox!.getSize(size);
      const s = new THREE.Matrix4().makeScale(
        1 + (2 * outline) / Math.max(size.x, 0.01),
        1 + (2 * outline) / Math.max(size.y, 0.01),
        1 + (2 * outline) / Math.max(size.z, 0.01),
      );
      o.applyMatrix4(s);
      o.applyMatrix4(matrix);
      for (const name of Object.keys(o.attributes)) if (name !== 'position') o.deleteAttribute(name);
      this.outlines.push(o);
    }
  }

  build(group: THREE.Group, shadows: boolean): void {
    for (const [mat, list] of this.buckets) {
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = shadows;
      mesh.receiveShadow = shadows;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      for (const g of list) g.dispose();
    }
    if (this.outlines.length) {
      const merged = mergeGeometries(this.outlines, false);
      if (merged) {
        const mesh = new THREE.Mesh(merged, outlineMaterial());
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
      }
      for (const g of this.outlines) g.dispose();
    }
  }
}

export interface MapVisual {
  group: THREE.Group;
  update(dt: number, time: number): void;
  dispose(): void;
}

const q = new THREE.Quaternion();
const e = new THREE.Euler();
const v = new THREE.Vector3();
const one = new THREE.Vector3(1, 1, 1);

function boxMatrix(b: BoxDef): THREE.Matrix4 {
  e.set(0, 0, 0);
  if (b.rot) e[b.rot.axis] = b.rot.angle;
  q.setFromEuler(e);
  return new THREE.Matrix4().compose(v.set(...b.pos), q, one);
}

export function buildMap(def: MapDef, quality: Quality): MapVisual {
  const group = new THREE.Group();
  group.name = `map-${def.id}`;
  const batch = new StaticBatcher();
  const outline = quality === 'low' ? 0 : 0.035;
  const animated: ((dt: number, time: number) => void)[] = [];
  const disposables: THREE.BufferGeometry[] = [];

  const floorMat = toon(0xffffff, { map: floorTexture() });
  const brickMat = (color: number) => toon(color, { map: brickTexture() });
  const woodMat = toon(0xffffff, { map: woodTexture() });
  const hazardMat = toon(0xffffff, { map: hazardTexture() });
  const grateMat = toon(0xffffff, { map: grateTexture() });
  const darkMetal = toon(0x4a5568);
  const steelBlue = toon(0x3d6fb6);

  for (const b of def.boxes) {
    const [w, h, d] = b.size;
    const mat = boxMatrix(b);
    switch (b.kind) {
      case 'invisible':
        break;
      case 'floor': {
        const g = worldBox(w, h, d, 4);
        batch.add(g, floorMat, mat);
        g.dispose();
        break;
      }
      case 'wall': {
        const g = worldBox(w, h, d, 4);
        const color = b.color ?? def.theme.wall;
        batch.add(g, brickMat(color), mat, h > 6 ? 0 : outline);
        g.dispose();
        // Bande de danger au pied des murs extérieurs
        if (h > 6) {
          const band = worldBox(w + 0.02, 0.8, d + 0.02, 1.6);
          const bm = new THREE.Matrix4().makeTranslation(b.pos[0], 0.4, b.pos[2]);
          batch.add(band, hazardMat, bm);
          band.dispose();
          const top = worldBox(w + 0.04, 0.5, d + 0.04, 4);
          batch.add(top, darkMetal, new THREE.Matrix4().makeTranslation(b.pos[0], h - 0.25, b.pos[2]));
          top.dispose();
        }
        break;
      }
      case 'crate': {
        const g = new THREE.BoxGeometry(w, h, d);
        batch.add(g, woodMat, mat, outline);
        g.dispose();
        break;
      }
      case 'block': {
        const g = new THREE.BoxGeometry(w, h, d);
        batch.add(g, toon(0xffffff, { map: letterTexture(b.label ?? '?', b.color ?? 0xef476f) }), mat, outline);
        g.dispose();
        break;
      }
      case 'platform': {
        const g = worldBox(w, h, d, 2);
        batch.add(g, grateMat, mat, outline);
        g.dispose();
        // Bordure jaune
        const edge = worldBox(w + 0.05, 0.12, d + 0.05, 1);
        batch.add(edge, toon(0xffd23f), new THREE.Matrix4().makeTranslation(b.pos[0], b.pos[1] + h / 2 - 0.04, b.pos[2]));
        edge.dispose();
        break;
      }
      case 'ramp': {
        const g = worldBox(w, h, d, 1.5);
        batch.add(g, hazardMat, mat, outline);
        g.dispose();
        break;
      }
      case 'rail': {
        // Garde-corps : deux barres + poteaux
        const bar = new THREE.BoxGeometry(w, 0.12, 0.12);
        const yTop = b.pos[1] + h / 2 - 0.06;
        batch.add(bar, toon(0xffd23f), new THREE.Matrix4().makeTranslation(b.pos[0], yTop, b.pos[2]), outline * 0.5);
        batch.add(bar, toon(0xffd23f), new THREE.Matrix4().makeTranslation(b.pos[0], yTop - 0.45, b.pos[2]), outline * 0.5);
        bar.dispose();
        const post = new THREE.BoxGeometry(0.12, h, 0.12);
        const n = Math.max(2, Math.round(w / 2));
        for (let i = 0; i <= n; i++) {
          const x = b.pos[0] - w / 2 + (w * i) / n;
          batch.add(post, toon(0xffd23f), new THREE.Matrix4().makeTranslation(x, b.pos[1], b.pos[2]));
        }
        post.dispose();
        break;
      }
      case 'pillar': {
        const g = worldBox(w, h, d, 2);
        batch.add(g, steelBlue, mat, outline);
        g.dispose();
        if (h > 6) {
          const cap = new THREE.BoxGeometry(w * 1.5, 0.4, d * 1.5);
          batch.add(cap, darkMetal, new THREE.Matrix4().makeTranslation(b.pos[0], 0.2, b.pos[2]), outline);
          cap.dispose();
        }
        break;
      }
      case 'machine': {
        const color = b.color ?? 0xff6b6b;
        const g = worldBox(w, h, d, 2);
        batch.add(g, toon(color), mat, outline);
        g.dispose();
        // Panneau de contrôle et boutons
        const panel = new THREE.BoxGeometry(Math.min(w, d) * 0.6, h * 0.25, 0.1);
        const faceZ = b.pos[2] + d / 2 + 0.05;
        batch.add(panel, toon(0x2b2d42), new THREE.Matrix4().makeTranslation(b.pos[0], b.pos[1] + h * 0.1, faceZ));
        batch.add(panel, toon(0x2b2d42), new THREE.Matrix4().makeTranslation(b.pos[0], b.pos[1] + h * 0.1, b.pos[2] - d / 2 - 0.05));
        panel.dispose();
        const btn = new THREE.SphereGeometry(0.12, 10, 8);
        const colors = [0xef476f, 0x06d6a0, 0xffd166];
        for (let i = 0; i < 3; i++) {
          const bx = b.pos[0] - 0.4 + i * 0.4;
          batch.add(btn, toon(colors[i]!, { emissive: colors[i]! >> 1 }), new THREE.Matrix4().makeTranslation(bx, b.pos[1] + h * 0.1, faceZ + 0.08));
          batch.add(btn, toon(colors[i]!, { emissive: colors[i]! >> 1 }), new THREE.Matrix4().makeTranslation(bx, b.pos[1] + h * 0.1, b.pos[2] - d / 2 - 0.13));
        }
        btn.dispose();
        // Grande presse centrale : piston animé au-dessus
        if (h >= 5) {
          const piston = new THREE.Group();
          const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 4, 16), toon(0xc0c7d1));
          rod.position.y = 2;
          const head = new THREE.Mesh(new THREE.BoxGeometry(w * 0.8, 0.6, d * 0.8), toon(0xffd23f));
          const stamp = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.3, 24), toon(0xff6b6b));
          stamp.position.y = -0.4;
          piston.add(rod, head, stamp);
          if (outline) {
            for (const c of [rod, head, stamp]) {
              const o = new THREE.Mesh(c.geometry, outlineMaterial());
              o.scale.setScalar(1.04);
              c.add(o);
            }
          }
          piston.position.set(b.pos[0], b.pos[1] + h / 2 + 2.5, b.pos[2]);
          const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.6, d + 0.6), toon(0x3d6fb6));
          frame.position.set(b.pos[0], b.pos[1] + h / 2 + 5.4, b.pos[2]);
          const legGeo = new THREE.BoxGeometry(0.4, 5.4, 0.4);
          for (const sx of [-1, 1])
            for (const sz of [-1, 1]) {
              const leg = new THREE.Mesh(legGeo, toon(0x3d6fb6));
              leg.position.set(b.pos[0] + sx * (w / 2 + 0.1), b.pos[1] + h / 2 + 2.7, b.pos[2] + sz * (d / 2 + 0.1));
              group.add(leg);
            }
          group.add(piston, frame);
          const baseY = piston.position.y;
          animated.push((_dt, t) => {
            const c = (t * 0.6) % 1;
            const k = c < 0.15 ? c / 0.15 : c < 0.3 ? 1 : Math.max(0, 1 - (c - 0.3) / 0.7);
            piston.position.y = baseY - k * 1.6;
          });
        }
        break;
      }
      case 'conveyor': {
        const body = worldBox(w, h * 0.8, d, 2);
        batch.add(body, toon(0x4a5568), new THREE.Matrix4().makeTranslation(b.pos[0], b.pos[1] - h * 0.1, b.pos[2]), outline);
        body.dispose();
        // Tapis animé
        const beltTex = beltTexture().clone();
        beltTex.wrapS = THREE.RepeatWrapping;
        beltTex.repeat.set(w / 1.5, 1);
        beltTex.needsUpdate = true;
        const belt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.06, d * 0.85), new THREE.MeshToonMaterial({ map: beltTex, color: 0xffffff }));
        belt.position.set(b.pos[0], b.pos[1] + h / 2 + 0.01, b.pos[2]);
        belt.receiveShadow = true;
        group.add(belt);
        animated.push((dt) => {
          beltTex.offset.x -= dt * 0.6;
        });
        // Rebords jaunes
        const side = new THREE.BoxGeometry(w, 0.18, 0.12);
        for (const s of [-1, 1]) batch.add(side, toon(0xffd23f), new THREE.Matrix4().makeTranslation(b.pos[0], b.pos[1] + h / 2 + 0.06, b.pos[2] + s * (d / 2 - 0.06)));
        side.dispose();
        // Jouets sur le tapis
        const toyColors = [0xef476f, 0x06d6a0, 0xffd166, 0x118ab2];
        const toyGeo = new THREE.BoxGeometry(0.4, 0.4, 0.4);
        const toys: THREE.Mesh[] = [];
        for (let i = 0; i < 4; i++) {
          const t = new THREE.Mesh(toyGeo, toon(toyColors[i]!));
          t.castShadow = quality !== 'low';
          group.add(t);
          toys.push(t);
        }
        disposables.push(toyGeo);
        animated.push((_dt, time) => {
          toys.forEach((t, i) => {
            const u = ((time * 0.6) / w + i / toys.length) % 1;
            t.position.set(b.pos[0] - w / 2 + 0.3 + u * (w - 0.6), b.pos[1] + h / 2 + 0.25, b.pos[2]);
            t.rotation.y = u * 4;
          });
        });
        break;
      }
      case 'container': {
        const g = worldBox(w, h, d, 2);
        const color = b.color ?? 0x3a86ff;
        batch.add(g, toon(color, { map: corrugatedTexture() }), mat, outline);
        g.dispose();
        // Roues (train jouet) si conteneur bas
        if (h < 2.5) {
          const wheel = new THREE.CylinderGeometry(0.35, 0.35, 0.2, 16);
          wheel.rotateX(Math.PI / 2);
          for (const sx of [-1, 1])
            for (const sz of [-1, 1]) {
              batch.add(
                wheel,
                toon(0x1d1b3a),
                new THREE.Matrix4().makeTranslation(b.pos[0] + sx * (w / 2 - 0.6), 0.3, b.pos[2] + sz * (d / 2 + 0.05)),
              );
            }
          wheel.dispose();
        }
        break;
      }
    }
  }

  // Toit : poutres et verrières (pas de collision)
  const [hx, hz] = def.halfSize;
  const beam = new THREE.BoxGeometry(hx * 2 + 2, 0.6, 0.5);
  for (let z = -hz + 4; z <= hz - 4; z += 8) batch.add(beam, toon(0x3d6fb6), new THREE.Matrix4().makeTranslation(0, 12.2, z));
  beam.dispose();
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(hx * 2 + 2, hz * 2 + 2),
    new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }),
  );
  glass.rotation.x = Math.PI / 2;
  glass.position.y = 12.6;
  group.add(glass);

  for (const p of def.props) buildProp(p, group, batch, animated, outline, quality);

  batch.build(group, quality !== 'low');

  return {
    group,
    update(dt, time) {
      for (const a of animated) a(dt, time);
    },
    dispose() {
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      for (const d of disposables) d.dispose();
    },
  };
}

// ---------------------------------------------------------------- Décors
function buildProp(
  p: PropDef,
  group: THREE.Group,
  batch: StaticBatcher,
  animated: ((dt: number, time: number) => void)[],
  outline: number,
  quality: Quality,
): void {
  const s = p.scale ?? 1;
  const base = new THREE.Matrix4().compose(new THREE.Vector3(...p.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, p.rotY ?? 0, 0)), new THREE.Vector3(s, s, s));
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ol = outline) => {
    const local = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
    batch.add(geo, mat, new THREE.Matrix4().multiplyMatrices(base, local), ol / s);
  };
  const sphere = new THREE.SphereGeometry(1, 16, 12);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 18);
  switch (p.type) {
    case 'teddy': {
      const fur = toon(p.color ?? 0xc98b55);
      const light = toon(0xf1d3a8);
      const dark = toon(0x1d1b3a);
      put(sphere, fur, 0, 0.55, 0, 0.62, 0.6, 0.55); // corps
      put(sphere, light, 0, 0.55, 0.32, 0.38, 0.4, 0.25, 0);
      put(sphere, fur, 0, 1.25, 0, 0.42, 0.4, 0.4); // tête
      put(sphere, fur, -0.3, 1.58, 0, 0.14, 0.14, 0.1); // oreilles
      put(sphere, fur, 0.3, 1.58, 0, 0.14, 0.14, 0.1);
      put(sphere, light, 0, 1.18, 0.33, 0.17, 0.13, 0.12, 0);
      put(sphere, dark, 0, 1.22, 0.44, 0.05, 0.04, 0.04, 0);
      put(sphere, dark, -0.14, 1.35, 0.35, 0.05, 0.05, 0.04, 0);
      put(sphere, dark, 0.14, 1.35, 0.35, 0.05, 0.05, 0.04, 0);
      put(sphere, fur, -0.55, 0.7, 0.15, 0.17, 0.32, 0.17); // bras
      put(sphere, fur, 0.55, 0.7, 0.15, 0.17, 0.32, 0.17);
      put(sphere, fur, -0.3, 0.15, 0.35, 0.2, 0.17, 0.3); // jambes
      put(sphere, fur, 0.3, 0.15, 0.35, 0.2, 0.17, 0.3);
      put(box, toon(0xef476f), 0, 0.98, 0.3, 0.3, 0.1, 0.06, 0); // nœud
      break;
    }
    case 'duck': {
      const yellow = toon(0xffd23f);
      put(sphere, yellow, 0, 0.3, 0, 0.42, 0.3, 0.32);
      put(sphere, yellow, 0.25, 0.68, 0, 0.22, 0.22, 0.22);
      put(sphere, toon(0xff8c42), 0.47, 0.64, 0, 0.12, 0.05, 0.1, 0);
      put(sphere, toon(0x1d1b3a), 0.38, 0.75, 0.1, 0.035, 0.035, 0.035, 0);
      put(sphere, toon(0x1d1b3a), 0.38, 0.75, -0.1, 0.035, 0.035, 0.035, 0);
      put(sphere, yellow, -0.38, 0.42, 0, 0.12, 0.14, 0.1);
      break;
    }
    case 'robot': {
      const body = toon(p.color ?? 0x8ecae6);
      const dark = toon(0x3d405b);
      put(box, body, 0, 0.9, 0, 0.9, 0.9, 0.6);
      put(box, body, 0, 1.65, 0, 0.6, 0.5, 0.5);
      put(sphere, toon(0xffd23f, { emissive: 0x806010 }), -0.14, 1.7, 0.26, 0.08, 0.08, 0.04, 0);
      put(sphere, toon(0xffd23f, { emissive: 0x806010 }), 0.14, 1.7, 0.26, 0.08, 0.08, 0.04, 0);
      put(cyl, dark, 0, 2.05, 0, 0.03, 0.3, 0.03, 0);
      put(sphere, toon(0xef476f), 0, 2.22, 0, 0.08, 0.08, 0.08, 0);
      put(box, dark, -0.6, 0.95, 0, 0.2, 0.7, 0.2);
      put(box, dark, 0.6, 0.95, 0, 0.2, 0.7, 0.2);
      put(box, dark, -0.22, 0.22, 0, 0.25, 0.45, 0.3);
      put(box, dark, 0.22, 0.22, 0, 0.25, 0.45, 0.3);
      break;
    }
    case 'ball': {
      const mat = toon(0xffffff, { map: stripeTexture(p.color ?? 0xef476f, 0xffffff) });
      put(sphere, mat, 0, 0.5, 0, 0.5, 0.5, 0.5);
      break;
    }
    case 'barrel': {
      put(cyl, toon(0xe63946), 0, 0.6, 0, 0.5, 1.2, 0.5);
      put(cyl, toon(0x1d1b3a), 0, 0.3, 0, 0.52, 0.08, 0.52, 0);
      put(cyl, toon(0x1d1b3a), 0, 0.9, 0, 0.52, 0.08, 0.52, 0);
      break;
    }
    case 'rocket': {
      const red = toon(p.color ?? 0xff595e);
      put(cyl, toon(0xffffff), 0, 1.3, 0, 0.45, 2.2, 0.45);
      put(new THREE.ConeGeometry(1, 1, 18), red, 0, 2.8, 0, 0.45, 0.8, 0.45);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        put(box, red, Math.cos(a) * 0.5, 0.45, Math.sin(a) * 0.5, 0.12, 0.9, 0.12);
      }
      put(sphere, toon(0x8ecae6), 0, 1.8, 0.4, 0.16, 0.16, 0.08, 0);
      break;
    }
    case 'train': {
      put(cyl, toon(0x1d1b3a), 1.6, 2.6, 0, 0.25, 0.9, 0.25);
      put(cyl, toon(0xffd23f), 1.6, 3.1, 0, 0.35, 0.15, 0.35);
      put(box, toon(0xffd23f), 1.0, 2.3, 0, 1.2, 0.18, 2.1);
      break;
    }
    case 'pipe': {
      const pipe = new THREE.CylinderGeometry(0.25, 0.25, 1, 12);
      pipe.rotateZ(Math.PI / 2);
      put(pipe, toon(0x06d6a0), 0, 0, -21.5, 24, 1, 1, 0);
      put(pipe, toon(0xef476f), 0, 0.7, -21.5, 24, 1, 1, 0);
      break;
    }
    case 'gear': {
      const gear = new THREE.Group();
      const color = toon(p.color ?? 0xffd23f);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.25, 24), color);
      disc.rotation.x = Math.PI / 2;
      gear.add(disc);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.35, 16), toon(0x1d1b3a));
      hub.rotation.x = Math.PI / 2;
      gear.add(hub);
      const toothGeo = new THREE.BoxGeometry(0.35, 0.35, 0.25);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const t = new THREE.Mesh(toothGeo, color);
        t.position.set(Math.cos(a) * 1.1, Math.sin(a) * 1.1, 0);
        t.rotation.z = a;
        gear.add(t);
      }
      gear.position.set(...p.pos);
      gear.rotation.y = p.rotY ?? 0;
      gear.scale.setScalar(s);
      group.add(gear);
      const speed = (p.pos[1] % 2 > 1 ? 1 : -1) * (0.6 / s);
      animated.push((dt) => {
        gear.rotateZ(dt * speed);
      });
      break;
    }
    case 'lamp': {
      const shade = new THREE.ConeGeometry(0.8, 0.6, 16, 1, true);
      put(shade, toon(0x3d405b), 0, 0, 0, 1, 1, 1, 0);
      put(cyl, toon(0x1d1b3a), 0, 0.6, 0, 0.03, 1.2, 0.03, 0);
      put(sphere, new THREE.MeshBasicMaterial({ color: 0xfff3c4 }), 0, -0.25, 0, 0.3, 0.2, 0.3, 0);
      break;
    }
    case 'poster':
    case 'sign': {
      const isSign = p.type === 'sign';
      const tex = textTexture(p.text ?? '', isSign ? 0x1d1b3a : 0xff6b35, isSign ? '#ffd23f' : '#ffffff');
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(4 * s, 1 * s), new THREE.MeshBasicMaterial({ map: tex }));
      plane.position.set(...p.pos);
      plane.rotation.y = p.rotY ?? 0;
      group.add(plane);
      break;
    }
  }
  sphere.dispose();
  box.dispose();
  cyl.dispose();
  void quality;
}
