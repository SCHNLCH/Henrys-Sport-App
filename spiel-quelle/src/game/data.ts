import clubsData from '../data/clubs.json';
import type { Club } from './types';

export const SAISON: string = clubsData.saison;
export const CLUBS: Club[] = clubsData.clubs as Club[];
export const clubById = (id: string): Club | undefined => CLUBS.find((c) => c.id === id);
