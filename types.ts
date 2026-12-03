/**
 * Description déclarative d'une arène. La géométrie de collision (boîtes) est
 * partagée par le client et le serveur ; le client ajoute les décors visuels.
 */

export type BoxKind =
  | 'floor'
  | 'wall'
  | 'crate'
  | 'block'
  | 'platform'
  | 'ramp'
  | 'pillar'
  | 'machine'
  | 'conveyor'
  | 'container'
  | 'rail'
  | 'invisible';

export interface BoxDef {
  /** Centre de la boîte. */
  pos: [number, number, number];
  /** Dimensions complètes (largeur X, hauteur Y, profondeur Z). */
  size: [number, number, number];
  /** Rotation optionnelle autour d'un seul axe (radians). */
  rot?: { axis: 'x' | 'y' | 'z'; angle: number };
  kind: BoxKind;
  color?: number;
  /** Lettre pour les cubes de jouet géants. */
  label?: string;
}

export interface SpawnPoint {
  pos: [number, number, number];
  yaw: number;
}

/** Paire de points d'apparition opposés sans ligne de vue directe. */
export interface SpawnPair {
  a: SpawnPoint;
  b: SpawnPoint;
}

export type PropType =
  | 'teddy'
  | 'duck'
  | 'robot'
  | 'ball'
  | 'gear'
  | 'lamp'
  | 'poster'
  | 'barrel'
  | 'train'
  | 'rocket'
  | 'pipe'
  | 'sign';

/** Décor purement visuel (sans collision, ou collision déjà couverte par une boîte). */
export interface PropDef {
  type: PropType;
  pos: [number, number, number];
  rotY?: number;
  scale?: number;
  color?: number;
  text?: string;
}

export interface MapTheme {
  sky: number;
  fog: number;
  fogNear: number;
  fogFar: number;
  ambient: number;
  sun: number;
  floor: number;
  wall: number;
}

export interface MapDef {
  id: string;
  name: string;
  description: string;
  /** Demi-dimensions de la zone jouable (X, Z). */
  halfSize: [number, number];
  /** Altitude sous laquelle un joueur est considéré hors limites. */
  killY: number;
  boxes: BoxDef[];
  props: PropDef[];
  spawns: SpawnPair[];
  theme: MapTheme;
}
