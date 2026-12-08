import type { HandlerContext } from '../../../kernel/actions.js';
import { Problem } from '../../../kernel/errors.js';

export const ai = { expose: true, group: 'catalogue' };
export const noAi = { expose: false, group: 'catalogue' };

/** An id from the caller must be one of this business's rows. Row security hides everyone else's. */
export async function must(
  ctx: HandlerContext,
  table: 'party' | 'item' | 'price_list' | 'category' | 'company' | 'payment_term',
  ...ids: (string | undefined)[]
) {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  if (!wanted.length) return;
  const found = await ctx.tx.query(`select 1 from ${table} where id = any($1)`, [wanted]);
  if (found.rowCount !== wanted.length) throw new Problem(404, 'catalogue/not-found', 'Not found');
}

export const today = async (ctx: HandlerContext): Promise<string> =>
  (
    await ctx.tx.query<{ day: string }>(
      "select to_char(now() at time zone timezone, 'YYYY-MM-DD') as day from tenant where id = $1",
      [ctx.tenantId],
    )
  ).rows[0]!.day;

export function taken(error: unknown, message: string): never {
  if ((error as { code?: string }).code === '23505') throw new Problem(409, 'catalogue/exists', message);
  throw error;
}
