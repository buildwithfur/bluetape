/** Drawings on a 60 by 60 square, background included. Three colours or fewer each. */
import { ITEM_ICONS } from './itemIconDrawings';

export const JOB_DRAWINGS = {
  cook:
    '<rect width="60" height="60" fill="#FFE9DF"/><rect x="12" y="24" width="36" height="24" rx="6" fill="#D2453A"/><rect x="8" y="20" width="44" height="7" rx="3.5" fill="#2B3A55"/><rect x="26" y="14" width="8" height="7" rx="2" fill="#2B3A55"/><rect x="4" y="30" width="9" height="5" rx="2.5" fill="#2B3A55"/><rect x="47" y="30" width="9" height="5" rx="2.5" fill="#2B3A55"/><path d="M20 34v7" stroke="#FFFFFF" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  laundry:
    '<rect width="60" height="60" fill="#DDEBFF"/><rect x="12" y="8" width="36" height="44" rx="6" fill="#FFFFFF"/><circle cx="30" cy="34" r="12.5" fill="#3478D4"/><circle cx="30" cy="34" r="8" fill="#FFFFFF"/><path d="M22 34c3-3 5 2 8 0s5-3 8 0a8 8 0 0 1-16 0z" fill="#3478D4"/><rect x="17" y="13" width="12" height="4" rx="2" fill="#3478D4"/><circle cx="42" cy="15" r="2.4" fill="#2B3A55"/>',
  school:
    '<rect width="60" height="60" fill="#FFF0C4"/><rect x="7" y="15" width="46" height="30" rx="7" fill="#F08A3C"/><rect x="12" y="20" width="10" height="10" rx="2" fill="#FFFFFF"/><rect x="25" y="20" width="10" height="10" rx="2" fill="#FFFFFF"/><rect x="38" y="20" width="10" height="10" rx="2" fill="#FFFFFF"/><rect x="7" y="34" width="46" height="4" rx="0" fill="#2B3A55"/><circle cx="18" cy="45" r="5.5" fill="#2B3A55"/><circle cx="42" cy="45" r="5.5" fill="#2B3A55"/><circle cx="18" cy="45" r="2" fill="#FFFFFF"/><circle cx="42" cy="45" r="2" fill="#FFFFFF"/>',
  bins:
    '<rect width="60" height="60" fill="#E3F1DC"/><path d="M15 21h30l-3 28a4 4 0 0 1-4 3H22a4 4 0 0 1-4-3z" fill="#2F8148"/><rect x="11" y="14" width="38" height="7" rx="3.5" fill="#2B3A55"/><rect x="25" y="9" width="10" height="6" rx="2.5" fill="#2B3A55"/><path d="M24 28l1 16M30 28v16M36 28l-1 16" stroke="#FFFFFF" stroke-width="2.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  groceries: ITEM_ICONS.other,
  floor:
    '<rect width="60" height="60" fill="#D9F0ED"/><path d="M42 8L27 34" stroke="#7A4A2B" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M18 32l18 8-4 13H10c1-8 3-15 8-21z" fill="#F5BE3B"/><path d="M20 28l20 9-3 6-20-9z" fill="#0B766C"/><path d="M18 44l-2 8M25 45l-2 7" stroke="#0B766C" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  plants:
    '<rect width="60" height="60" fill="#F6E9D6"/><path d="M30 36V22" stroke="#2F8148" stroke-width="3.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M30 27C18 28 13 21 12 12c11 0 18 5 18 15z" fill="#2F8148"/><path d="M30 23c0-9 6-14 17-14 0 10-6 15-17 14z" fill="#2F8148"/><rect x="14" y="33" width="32" height="7" rx="2.5" fill="#7A4A2B"/><path d="M17 40h26l-3 11a3 3 0 0 1-3 2H23a3 3 0 0 1-3-2z" fill="#F08A3C"/>',
  pet:
    '<rect width="60" height="60" fill="#FBE4DC"/><path d="M14 34c0-9 7-13 16-13s16 4 16 13z" fill="#7A4A2B"/><path d="M12 34h36l4 13a4 4 0 0 1-4 5H12a4 4 0 0 1-4-5z" fill="#3478D4"/><path d="M25 40a3.500 3.500 0 0 1 5 0 3.500 3.500 0 0 1 5 0c1.500 2-1 5-5 8-4-3-6.500-6-5-8z" fill="#FFFFFF"/>',
} as const;

/** For a tab with nothing in it yet. */
export const EMPTY_DRAWINGS = {
  today:
    '<rect width="60" height="60" fill="#DDEBFF"/><rect x="10" y="13" width="40" height="38" rx="6" fill="#FFFFFF"/><path d="M16 13h28a6 6 0 0 1 6 6v5H10v-5a6 6 0 0 1 6-6z" fill="#3478D4"/><rect x="18" y="8" width="4.5" height="10" rx="2.2" fill="#2B3A55"/><rect x="37.5" y="8" width="4.5" height="10" rx="2.2" fill="#2B3A55"/><path d="M21 37l6.500 6.500L40 31" stroke="#3478D4" stroke-width="4.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  shopping:
    '<rect width="60" height="60" fill="#FFF0C4"/><path d="M20 27l6-14M40 27l-6-14" stroke="#7A4A2B" stroke-width="3.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M13 30h34l-3 17a4 4 0 0 1-4 4H20a4 4 0 0 1-4-4z" fill="#D9A066"/><rect x="9" y="25" width="42" height="7" rx="3.5" fill="#7A4A2B"/><path d="M24 37v8M30 37v8M36 37v8" stroke="#FFFFFF" stroke-width="2.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  meals:
    '<rect width="60" height="60" fill="#FFE9DF"/><circle cx="30" cy="31" r="16" fill="#FFFFFF"/><path d="M30 31m-10 0a10 10 0 0 1 10-10" stroke="#F08A3C" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/><rect x="8" y="16" width="3" height="34" rx="1.5" fill="#2B3A55"/><rect x="4.5" y="12" width="2" height="12" rx="1" fill="#2B3A55"/><rect x="8.5" y="12" width="2" height="12" rx="1" fill="#2B3A55"/><rect x="12.5" y="12" width="2" height="12" rx="1" fill="#2B3A55"/><rect x="4.5" y="21" width="10" height="4" rx="2" fill="#2B3A55"/><path d="M50 12c5 3 6 12 4 19h-4z" fill="#2B3A55"/><rect x="50" y="28" width="3" height="22" rx="1.5" fill="#2B3A55"/>',
  notes:
    '<rect width="60" height="60" fill="#E3F1DC"/><path d="M13 15h34v23L35 50H13z" fill="#F5BE3B"/><path d="M47 38L35 50V38z" fill="#F08A3C"/><g transform="rotate(-5 30 14)"><rect x="20" y="10" width="20" height="9" rx="1" fill="#3478D4"/></g>',
} as const;
