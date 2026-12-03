/**
 * Résolution des tirs instantanés (hitscan) et des explosions côté serveur.
 */
import { CENTER_TO_FEET, EYE_HEIGHT } from '@shared/constants/game';
import { damageAtDistance, effectiveSpread, type WeaponConfig } from '@shared/constants/weapons';
import { distanceToBody, rayPlayer, type Vec3 } from '@shared/sim/hitbox';
import type { PhysicsWorld } from '@shared/sim/physicsWorld';
import type { SimState } from '@shared/sim/state';
import { aimDirection } from '@shared/sim/step';

export function eyePosition(s: { x: number; y: number; z: number }): Vec3 {
  return [s.x, s.y - CENTER_TO_FEET + EYE_HEIGHT, s.z];
}

/** Direction aléatoire dans un cône de demi-angle `spreadDeg` autour de `dir`. */
export function spreadDirection(dir: Vec3, spreadDeg: number, rand: () => number): Vec3 {
  if (spreadDeg <= 0) return [...dir] as Vec3;
  const angle = ((spreadDeg * Math.PI) / 180) * Math.sqrt(rand());
  const phi = rand() * Math.PI * 2;
  // Base orthonormée autour de dir
  const up: Vec3 = Math.abs(dir[1]) < 0.99 ? [0, 1, 0] : [1, 0, 0];
  let ux = up[1] * dir[2] - up[2] * dir[1];
  let uy = up[2] * dir[0] - up[0] * dir[2];
  let uz = up[0] * dir[1] - up[1] * dir[0];
  const ul = Math.hypot(ux, uy, uz);
  ux /= ul;
  uy /= ul;
  uz /= ul;
  const vx = dir[1] * uz - dir[2] * uy;
  const vy = dir[2] * ux - dir[0] * uz;
  const vz = dir[0] * uy - dir[1] * ux;
  const s = Math.sin(angle);
  const c = Math.cos(angle);
  const cp = Math.cos(phi);
  const sp = Math.sin(phi);
  const out: Vec3 = [
    dir[0] * c + (ux * cp + vx * sp) * s,
    dir[1] * c + (uy * cp + vy * sp) * s,
    dir[2] * c + (uz * cp + vz * sp) * s,
  ];
  const l = Math.hypot(out[0], out[1], out[2]);
  return [out[0] / l, out[1] / l, out[2] / l];
}

export interface PelletResult {
  end: Vec3;
  hit: boolean;
  head: boolean;
  damage: number;
}

export interface HitscanResult {
  origin: Vec3;
  pellets: PelletResult[];
  totalDamage: number;
  headshot: boolean;
  /** Point d'impact représentatif sur la cible. */
  hitPoint: Vec3 | null;
}

export function resolveHitscan(
  physics: PhysicsWorld,
  shooter: SimState,
  weapon: WeaponConfig,
  target: Vec3 | null,
  rand: () => number,
): HitscanResult {
  const origin = eyePosition(shooter);
  const aim = aimDirection(shooter.yaw, shooter.pitch) as Vec3;
  const hSpeed = Math.hypot(shooter.vx, shooter.vz);
  const spread = effectiveSpread(weapon, shooter.aiming, hSpeed, shooter.grounded);
  const pellets: PelletResult[] = [];
  let total = 0;
  let headshot = false;
  let hitPoint: Vec3 | null = null;
  for (let i = 0; i < weapon.pellets; i++) {
    const dir = spreadDirection(aim, spread, rand);
    const wall = physics.raycast(origin, dir, weapon.rangeMax);
    const maxD = wall ? wall.dist : weapon.rangeMax;
    const ph = target ? rayPlayer(origin, dir, maxD, target) : null;
    if (ph) {
      const base = damageAtDistance(weapon, ph.dist);
      const dmg = base * (ph.head ? weapon.headMultiplier : 1);
      total += dmg;
      if (ph.head) headshot = true;
      const end: Vec3 = [origin[0] + dir[0] * ph.dist, origin[1] + dir[1] * ph.dist, origin[2] + dir[2] * ph.dist];
      hitPoint ??= end;
      pellets.push({ end, hit: true, head: ph.head, damage: dmg });
    } else {
      const end: Vec3 = wall
        ? wall.point
        : [origin[0] + dir[0] * maxD, origin[1] + dir[1] * maxD, origin[2] + dir[2] * maxD];
      pellets.push({ end, hit: false, head: false, damage: 0 });
    }
  }
  return { origin, pellets, totalDamage: Math.round(total), headshot, hitPoint };
}

/** Dégâts d'explosion reçus par un joueur (0 si hors de portée ou abrité). */
export function explosionDamage(
  physics: PhysicsWorld,
  center: Vec3,
  playerPos: Vec3,
  radius: number,
  maxDamage: number,
): { damage: number; dist: number } {
  const d = distanceToBody(center, playerPos);
  if (d >= radius) return { damage: 0, dist: d };
  const chest: Vec3 = [playerPos[0], playerPos[1] + 0.2, playerPos[2]];
  const feet: Vec3 = [playerPos[0], playerPos[1] - CENTER_TO_FEET + 0.3, playerPos[2]];
  if (!physics.lineOfSight(center, chest) && !physics.lineOfSight(center, feet)) return { damage: 0, dist: d };
  return { damage: Math.round(maxDamage * (1 - d / radius)), dist: d };
}
