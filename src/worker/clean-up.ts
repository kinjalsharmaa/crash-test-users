// Deletes screenshots nobody should have any more: from deleted tests, and from tests older than 30 days.
import type { SupabaseClient } from '@supabase/supabase-js';
import { must } from '../data/must.ts';

export async function cleanUp(db: SupabaseClient, log: (line: string) => void = () => {}): Promise<number> {
  const files = db.storage.from('screenshots');
  const old = await must<{ test_id: string }[]>(db.rpc('pictures_to_delete'));
  for (const { test_id } of old) {
    // Pictures are saved as <test>/<run>/step-01.png, so look in each run's folder
    for (const run of await must<{ name: string }[]>(files.list(test_id, { limit: 1000 }))) {
      const pictures = await must<{ name: string }[]>(files.list(`${test_id}/${run.name}`, { limit: 1000 }));
      if (pictures.length) await must(files.remove(pictures.map((p) => `${test_id}/${run.name}/${p.name}`)));
    }
    await must(db.rpc('pictures_are_deleted', { p_test: test_id })); // only after they are really gone
    log(`Deleted the screenshots of test ${test_id.slice(0, 8)}.`);
  }
  return old.length;
}
