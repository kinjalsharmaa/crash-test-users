/** Supabase puts errors in the reply. This turns them into real errors, so none are missed. */
export async function must<T>(work: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await work;
  if (error) throw new Error(error.message);
  return data as T;
}
