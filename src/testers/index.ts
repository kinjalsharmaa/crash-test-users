import { aarav } from './aarav.ts';
import { lena } from './lena.ts';
import { mei } from './mei.ts';
import { omar } from './omar.ts';
import { rosa } from './rosa.ts';
import type { Tester } from './types.ts';

export const testers: Record<string, Tester> = { rosa, omar, mei, aarav, lena };
