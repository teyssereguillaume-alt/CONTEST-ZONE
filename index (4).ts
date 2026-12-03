/**
 * Registre des arènes. Pour ajouter une arène (ville miniature, base spatiale,
 * arène désertique…), créer un fichier décrivant un MapDef et l'ajouter ici,
 * puis ajouter son habillage visuel dans client/src/game/Maps.ts.
 */
import { TOY_FACTORY } from './toyFactory';
import type { MapDef } from './types';

export const MAPS: Record<string, MapDef> = {
  [TOY_FACTORY.id]: TOY_FACTORY,
};

export const DEFAULT_MAP_ID = TOY_FACTORY.id;

/** Arènes prévues (non encore jouables). */
export const PLANNED_MAPS = [
  { id: 'mini-city', name: 'Ville miniature' },
  { id: 'space-base', name: 'Base spatiale' },
  { id: 'desert-arena', name: 'Arène désertique' },
] as const;

export function getMap(id: string): MapDef {
  return MAPS[id] ?? TOY_FACTORY;
}

export type { MapDef } from './types';
