// The rows in the database, as both the website and the worker see them. They match supabase/setup.sql.
import type { Decision, Problem } from '../ai/types.ts';

export type TestKind = 'site' | 'practice' | 'demo';
export type TestRow = { id: string; owner: string; compared_with?: string | null; pictures_deleted_at?: string | null; kind: TestKind; link: string; task: string; created_at: string; report: 'waiting' | 'writing' | 'ready'; report_note: string | null; report_cost_usd?: number };
export type RunStatus = 'waiting' | 'running' | 'paused' | 'finished' | 'stuck' | 'stopped';
export type RunRow = {
  id: string; test_id: string; tester: string; status: RunStatus; wanted: 'run' | 'pause' | 'stop'; reason: string | null; message: string | null;
  looking_at: number; created_at: string; started_at: string | null; ended_at: string | null; paused_at: string | null; paused_seconds: number;
  worker_seen_at: string | null; ai: string | null; cost_usd: number;
};
export type StepRow = {
  id: number; test_id: string; run_id: string; n: number; thought: string; mood: Decision['mood']; did: string; x: number | null; y: number | null;
  page_changed: boolean; page_url: string; seconds: number; view: number;
};
export type ProblemRow = Problem & { id: number; run_id: string };
export type FindingRow = { id: number; place: number; title: string; why: string; seriousness: Problem['seriousness']; fix: string | null; before: string | null; after: string | null; guidelines: string[]; problems: number[]; same_as?: number | null };
export type CheckRow = { id: number; rule: string; help: string; help_url: string; impact: string; places: number; example: string };

/** One line of "My tests". */
export type MyTest = Pick<TestRow, 'id' | 'kind' | 'link' | 'task' | 'created_at' | 'report'> & {
  pictures_deleted_at: string | null; problems: number; compared_with: string | null; earlier_problems: number; first_time: boolean;
  runs: Pick<RunRow, 'id' | 'tester' | 'status' | 'reason' | 'looking_at'>[];
};

export const hasEnded = (s: RunStatus) => s === 'finished' || s === 'stuck' || s === 'stopped';
export const practiceName = 'Palm Cinema practice site';
export const screenshotPath = (testId: string, runId: string, n: number) => `${testId}/${runId}/step-${String(n).padStart(2, '0')}.png`;
