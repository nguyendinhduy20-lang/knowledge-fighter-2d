import type { FieldId } from './fields';

export type Difficulty = 'easy' | 'medium' | 'hard';

/** Raw question schema from the Drive question banks. */
export interface Question {
  id: string;
  theme: string;
  subject_id: string;
  subject_name: string;
  region?: string | null;
  difficulty: Difficulty;
  question: string;
  options: string[];
  correct_index: number;
  explanation?: string;
}

/** Question as sent to online clients (no answer). */
export type PublicQuestion = Omit<Question, 'correct_index' | 'explanation'>;

export interface CharStats { atk: number; def: number; spd: number; iq: number }

export interface FighterSkills {
  passive: { name: string; desc: string };
  tactical: { name: string; desc: string };
}

export interface CharacterDef {
  id: string; // "<field>:c03"
  field: FieldId;
  name: string; // Strictly nickname (tên hiệu / biệt danh)
  title: string; // Combat archetype
  bio: string;
  skill: string; // Primary signature move
  ultimate: string; // Slot-4 Ultimate Cut-in move
  moveset?: [string, string, string, string]; // [Đòn cơ bản, Chiêu trung cấp, Trọng kích, Tuyệt chiêu]
  skills?: FighterSkills;
  stats: CharStats;
  image: string;
  imageHalf: string;
  avatar: string;
  splash?: string; // 3:4 character Splash Art poster path
  color: string;
  vfx: string[]; // Visually matched [slash, beam] VFX texture paths
  free: boolean;
  price: number;
}

export interface ArenaDef {
  id: string; // "<field>:a03"
  field: FieldId;
  name: string;
  desc: string;
  image: string;
  imageHalf: string;
  thumb: string;
  lum: number;
  color: string;
  free: boolean;
  price: number;
}

export interface Catalog {
  version: number;
  characters: CharacterDef[];
  arenas: ArenaDef[];
  vfx: Record<FieldId, { file: string; shape: 'beam' | 'slash'; color: string }[]>;
}

export interface PublicPlayer {
  name: string;
  avatar: string; // url
  level: number;
}
