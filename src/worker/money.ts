// The day's AI spending limit. The database adds up every cost, this asks it what is left.
import type { SupabaseClient } from '@supabase/supabase-js';
import { dailyLimits, limits } from '../config/limits.ts';
import { must } from '../data/must.ts';

const notThere = (e: unknown) => /schema cache|does not exist/i.test(String(e));

/** What may still be spent today, in dollars. */
export async function moneyLeft(db: SupabaseClient, runId: string | null = null): Promise<number> {
  try { return Number(await must(db.rpc('spend_left', { p_run: runId, p_most_each: limits.maxSpendUsd }))); }
  catch (e) { if (notThere(e)) return limits.maxSpendUsd; throw e; } // setup.sql is from before Stage 4: only the limit per tester applies
}

/** Copies the numbers in limits.ts to the database. Returns false when setup.sql still has to be run again. */
export async function shareLimits(db: SupabaseClient): Promise<boolean> {
  try {
    await must(db.from('app_limits').upsert({ id: 1, tests_a_day: dailyLimits.testsADay, spend_a_day_usd: dailyLimits.spendADayUsd, keep_pictures_days: dailyLimits.keepPicturesDays }));
    return true;
  } catch (e) { if (notThere(e)) return false; throw e; }
}
