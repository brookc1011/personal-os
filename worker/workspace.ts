// One Durable Object per workspace (D-003). It is the single writer for that
// workspace's records, so each sync runs as one atomic transaction.
import { DurableObject } from 'cloudflare:workers';
import { ServerStore, type Row, type StoreResult } from './store';

/** Plain shape for RPC: an HTTP status and the JSON body as text (RPC types reject `unknown`). */
export interface RpcReply {
  status: number;
  json: string;
}

function reply<T>(r: StoreResult<T>): RpcReply {
  return r.ok
    ? { status: 200, json: JSON.stringify(r.body) }
    : { status: r.status, json: JSON.stringify({ error: r.error }) };
}

export class Workspace extends DurableObject<Env> {
  private store: ServerStore;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    this.store = new ServerStore({
      exec: (query, ...params) => sql.exec(query, ...params).toArray() as Row[],
      transaction: (fn) => ctx.storage.transactionSync(fn),
    });
    ctx.blockConcurrencyWhile(async () => this.store.migrate());
  }

  sync(email: string, body: unknown): RpcReply {
    return reply(this.store.sync(email, body, new Date().toISOString()));
  }

  exportAll(email: string): RpcReply {
    return reply(this.store.exportAll(email, new Date().toISOString()));
  }
}
