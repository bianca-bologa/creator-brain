/* A recording stand-in for the supabase-js query builder: every chained call is logged, and the awaited result is
   whatever the test queued for that table. */
export type Call = { table: string; ops: [string, ...unknown[]][] };
type Result = { data: unknown; error: { code?: string; message?: string } | null };

export function mockDb(results: Record<string, Result | Result[]>) {
  const calls: Call[] = [];
  const queues = Object.fromEntries(Object.entries(results).map(([k, v]) => [k, Array.isArray(v) ? [...v] : [v]]));
  const from = (table: string) => {
    const call: Call = { table, ops: [] };
    calls.push(call);
    const next = (): Result => { const q = queues[table] ?? []; return (q.length > 1 ? q.shift() : q[0]) ?? { data: null, error: null }; };
    const builder: Record<string, unknown> = {};
    for (const op of ['select', 'insert', 'update', 'delete', 'eq', 'not', 'order', 'limit', 'single', 'maybeSingle']) {
      builder[op] = (...args: unknown[]) => { call.ops.push([op, ...args]); return builder; };
    }
    builder.then = (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(next()).then(resolve, reject);
    return builder;
  };
  const rpc = (fn: string, args: unknown) => {
    const call: Call = { table: `rpc:${fn}`, ops: [['rpc', args]] };
    calls.push(call);
    const q = queues[`rpc:${fn}`] ?? [];
    return Promise.resolve((q.length > 1 ? q.shift() : q[0]) ?? { data: null, error: null });
  };
  return { db: { from, rpc } as never, calls };
}

export const opsOf = (c: Call | undefined, name: string) => (c?.ops ?? []).filter((o) => o[0] === name).map((o) => o.slice(1));
