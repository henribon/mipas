// A stand-in for @supabase/supabase-js. Every query is recorded, and the test decides
// what comes back: `db.respond` answers table queries, `db.storage.respond` answers
// Storage calls and `db.auth` drives sign-in and the session.

export type Op = { name: string; args: any[] };
export type Req = { table: string; ops: Op[] };
export type Res = { data?: any; error?: any };

const TERMINAL_OPS = ['select', 'insert', 'update', 'upsert', 'delete', 'eq', 'in', 'order', 'single', 'maybeSingle'];

export const db = {
  requests: [] as Req[],
  respond: (_req: Req): Res => ({ data: [], error: null }),
  storage: {
    calls: [] as { bucket: string; method: string; args: any[] }[],
    respond: (_bucket: string, _method: string, _args: any[]): Res => ({ data: null, error: null }),
  },
  auth: {
    session: null as any,
    signInResult: (_creds: any): { data: any; error: any } => ({ data: { session: { user: { id: 'u1' } } }, error: null }),
    signOutResult: { error: null } as { error: any },
    signOutCalls: 0,
    listeners: [] as ((event: string, session: any) => void)[],
    unsubscribed: 0,
  },
};

export function emitAuthChange(event: string, session: any) {
  db.auth.listeners.forEach(cb => cb(event, session));
}

export function resetFakeSupabase() {
  db.requests = [];
  db.respond = () => ({ data: [], error: null });
  db.storage.calls = [];
  db.storage.respond = () => ({ data: null, error: null });
  db.auth.session = null;
  db.auth.signInResult = () => ({ data: { session: { user: { id: 'u1' } } }, error: null });
  db.auth.signOutResult = { error: null };
  db.auth.signOutCalls = 0;
  db.auth.listeners = [];
  db.auth.unsubscribed = 0;
}

function query(table: string) {
  const req: Req = { table, ops: [] };
  const builder: any = {};
  TERMINAL_OPS.forEach(name => {
    builder[name] = (...args: any[]) => {
      req.ops.push({ name, args });
      return builder;
    };
  });
  // Awaiting the builder runs the query, once, with every op chained before the await.
  builder.then = (resolve: (v: Res) => any, reject: (e: any) => any) => {
    db.requests.push(req);
    return Promise.resolve(db.respond(req)).then(resolve, reject);
  };
  return builder;
}

function storageFrom(bucket: string) {
  const call = (method: string) => async (...args: any[]) => {
    db.storage.calls.push({ bucket, method, args });
    return db.storage.respond(bucket, method, args);
  };
  return {
    createSignedUrls: call('createSignedUrls'),
    upload: call('upload'),
    remove: call('remove'),
  };
}

export function createClient(_url: string, _key: string, _options?: any) {
  return {
    from: (table: string) => query(table),
    storage: { from: (bucket: string) => storageFrom(bucket) },
    auth: {
      getSession: async () => ({ data: { session: db.auth.session }, error: null }),
      signInWithPassword: async (creds: any) => db.auth.signInResult(creds),
      signOut: async () => {
        db.auth.signOutCalls += 1;
        return db.auth.signOutResult;
      },
      onAuthStateChange: (cb: (event: string, session: any) => void) => {
        db.auth.listeners.push(cb);
        return {
          data: {
            subscription: {
              unsubscribe: () => {
                db.auth.unsubscribed += 1;
              },
            },
          },
        };
      },
    },
  };
}
