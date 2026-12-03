/**
 * Matériaux « toon » et textures générées procéduralement (aucun asset
 * externe : pas de problème de licence).
 */
import * as THREE from 'three';

let gradient: THREE.DataTexture | null = null;

/** Rampe d'ombrage en 3 paliers pour l'effet cartoon. */
export function toonGradient(): THREE.DataTexture {
  if (gradient) return gradient;
  const data = new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]);
  gradient = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.generateMipmaps = false;
  gradient.needsUpdate = true;
  return gradient;
}

const toonCache = new Map<string, THREE.MeshToonMaterial>();

export function toon(color: number, opts: { map?: THREE.Texture; emissive?: number; key?: string } = {}): THREE.MeshToonMaterial {
  const key = `${color}|${opts.key ?? opts.map?.uuid ?? ''}|${opts.emissive ?? 0}`;
  let m = toonCache.get(key);
  if (!m) {
    m = new THREE.MeshToonMaterial({ color, gradientMap: toonGradient(), map: opts.map ?? null });
    if (opts.emissive) {
      m.emissive = new THREE.Color(opts.emissive);
      m.emissiveIntensity = 1;
    }
    toonCache.set(key, m);
  }
  return m;
}

let outlineMat: THREE.MeshBasicMaterial | null = null;
export function outlineMaterial(): THREE.MeshBasicMaterial {
  outlineMat ??= new THREE.MeshBasicMaterial({ color: 0x1d1b3a, side: THREE.BackSide });
  return outlineMat;
}

/** Ajoute un contour noir (technique de la coque inversée). */
export function addOutline(mesh: THREE.Mesh, thickness = 0.04): THREE.Mesh {
  const o = new THREE.Mesh(mesh.geometry, outlineMaterial());
  const g = mesh.geometry;
  g.computeBoundingBox();
  const size = new THREE.Vector3();
  g.boundingBox!.getSize(size);
  o.scale.set(1 + (2 * thickness) / Math.max(size.x, 0.01), 1 + (2 * thickness) / Math.max(size.y, 0.01), 1 + (2 * thickness) / Math.max(size.z, 0.01));
  o.userData.isOutline = true;
  o.castShadow = false;
  o.receiveShadow = false;
  mesh.add(o);
  return o;
}

// ---------------------------------------------------------------- Textures
const texCache = new Map<string, THREE.CanvasTexture>();

function canvasTexture(key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, repeat = true): THREE.CanvasTexture {
  const cached = texCache.get(key);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  texCache.set(key, t);
  return t;
}

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/** Clone une texture mise en cache avec une répétition propre. */
export function repeated(tex: THREE.Texture, rx: number, ry: number): THREE.Texture {
  const t = tex.clone();
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

export function floorTexture(): THREE.CanvasTexture {
  return canvasTexture('floor', 256, 256, (ctx) => {
    ctx.fillStyle = '#a8b3c2';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#97a2b3';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillRect(128, 128, 128, 128);
    ctx.strokeStyle = '#7c879a';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 252, 252);
    ctx.strokeRect(128, 0, 0, 256);
    ctx.beginPath();
    ctx.moveTo(128, 0);
    ctx.lineTo(128, 256);
    ctx.moveTo(0, 128);
    ctx.lineTo(256, 128);
    ctx.stroke();
    // petites taches d'usure
    ctx.fillStyle = 'rgba(60,70,90,0.08)';
    for (let i = 0; i < 30; i++) {
      ctx.beginPath();
      ctx.arc(Math.random() * 256, Math.random() * 256, 4 + Math.random() * 14, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

export function brickTexture(): THREE.CanvasTexture {
  return canvasTexture('brick', 256, 256, (ctx) => {
    ctx.fillStyle = '#e9e1d3';
    ctx.fillRect(0, 0, 256, 256);
    const bh = 32;
    for (let row = 0; row < 8; row++) {
      const off = row % 2 ? 32 : 0;
      for (let col = -1; col < 5; col++) {
        const x = col * 64 + off;
        const shade = 230 + Math.floor(Math.random() * 25);
        ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
        ctx.fillRect(x + 3, row * bh + 3, 58, bh - 6);
      }
    }
  });
}

export function woodTexture(): THREE.CanvasTexture {
  return canvasTexture('wood', 128, 128, (ctx) => {
    ctx.fillStyle = '#d99a52';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#c4823d';
    for (let i = 0; i < 4; i++) ctx.fillRect(0, i * 32 + 28, 128, 4);
    ctx.strokeStyle = '#7a4a1f';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 118, 118);
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(10, 10);
    ctx.lineTo(118, 118);
    ctx.stroke();
  }, false);
}

export function hazardTexture(): THREE.CanvasTexture {
  return canvasTexture('hazard', 128, 128, (ctx) => {
    ctx.fillStyle = '#ffd23f';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#1d1b3a';
    for (let i = -2; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 32, 0);
      ctx.lineTo(i * 32 + 16, 0);
      ctx.lineTo(i * 32 + 16 + 128, 128);
      ctx.lineTo(i * 32 + 128, 128);
      ctx.fill();
    }
  });
}

export function grateTexture(): THREE.CanvasTexture {
  return canvasTexture('grate', 128, 128, (ctx) => {
    ctx.fillStyle = '#5c6b80';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#46546a';
    ctx.lineWidth = 6;
    for (let i = 0; i <= 128; i += 16) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 128);
      ctx.moveTo(0, i);
      ctx.lineTo(128, i);
      ctx.stroke();
    }
  });
}

export function beltTexture(): THREE.CanvasTexture {
  return canvasTexture('belt', 128, 64, (ctx) => {
    ctx.fillStyle = '#2b2d42';
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = '#3d405b';
    for (let i = 0; i < 128; i += 16) ctx.fillRect(i, 0, 6, 64);
  });
}

export function corrugatedTexture(): THREE.CanvasTexture {
  return canvasTexture('corrugated', 128, 128, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 16, 0);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.5, '#cfd6e0');
    g.addColorStop(1, '#ffffff');
    for (let x = 0; x < 128; x += 16) {
      ctx.save();
      ctx.translate(x, 0);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 16, 128);
      ctx.restore();
    }
  });
}

export function letterTexture(letter: string, color: number): THREE.CanvasTexture {
  return canvasTexture(`letter-${letter}-${color}`, 128, 128, (ctx) => {
    ctx.fillStyle = hex(color);
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 108, 108);
    ctx.font = 'bold 84px "Luckiest Guy", "Fredoka", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#1d1b3a';
    ctx.strokeText(letter, 64, 70);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(letter, 64, 70);
  }, false);
}

export function textTexture(text: string, bg: number, fg = '#ffffff', w = 512, h = 128): THREE.CanvasTexture {
  return canvasTexture(`text-${text}-${bg}-${fg}`, w, h, (ctx) => {
    ctx.fillStyle = hex(bg);
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1d1b3a';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, w - 14, h - 14);
    let size = Math.floor(h * 0.55);
    ctx.font = `${size}px "Luckiest Guy", "Fredoka", sans-serif`;
    while (ctx.measureText(text).width > w * 0.88 && size > 12) {
      size -= 2;
      ctx.font = `${size}px "Luckiest Guy", "Fredoka", sans-serif`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#1d1b3a';
    ctx.strokeText(text, w / 2, h / 2 + 4);
    ctx.fillStyle = fg;
    ctx.fillText(text, w / 2, h / 2 + 4);
  }, false);
}

export function stripeTexture(a: number, b: number): THREE.CanvasTexture {
  return canvasTexture(`stripe-${a}-${b}`, 64, 64, (ctx) => {
    ctx.fillStyle = hex(a);
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = hex(b);
    ctx.fillRect(0, 20, 64, 24);
  });
}

/** Petite texture ronde douce pour les particules. */
export function softDotTexture(): THREE.CanvasTexture {
  return canvasTexture('softdot', 64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.8)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }, false);
}

export function starTexture(): THREE.CanvasTexture {
  return canvasTexture('star', 128, 128, (ctx) => {
    ctx.translate(64, 64);
    ctx.fillStyle = '#fff6b0';
    ctx.strokeStyle = '#ff9f1c';
    ctx.lineWidth = 6;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const r = i % 2 === 0 ? 60 : 26;
      const a = (i / 16) * Math.PI * 2;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }, false);
}

/** Bulle « BD » (POW !, BOUM !) pour les impacts. */
export function comicTexture(word: string, color: string): THREE.CanvasTexture {
  return canvasTexture(`comic-${word}-${color}`, 256, 160, (ctx) => {
    ctx.translate(128, 80);
    ctx.fillStyle = color;
    ctx.strokeStyle = '#1d1b3a';
    ctx.lineWidth = 8;
    ctx.beginPath();
    for (let i = 0; i < 24; i++) {
      const r = i % 2 === 0 ? 76 : 54;
      const a = (i / 24) * Math.PI * 2;
      ctx.lineTo(Math.cos(a) * r * 1.5, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.font = '54px "Luckiest Guy", "Fredoka", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeText(word, 0, 6);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(word, 0, 6);
  }, false);
}
