/** الجزء المستخدم من Cloudflare D1. */
export type Bind = string | number | null;
export interface Stmt {
  bind(...v: Bind[]): Stmt;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number; last_row_id: number } }>;
}
export interface Db {
  prepare(sql: string): Stmt;
  /** تُنفَّذ كلها معاً أو لا يُنفَّذ منها شيء. */
  batch(list: Stmt[]): Promise<unknown>;
}
export type Env = { DB: Db; ANTHROPIC_API_KEY?: string; ANTHROPIC_BASE_URL?: string };
export type Ctx = { request: Request; env: Env; waitUntil(p: Promise<unknown>): void };

export const reply = (v: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  Response.json(v, { status, headers: { 'cache-control': 'no-store', ...headers } });

/** تعليم المستخدم المجهول بكوكي عشوائي لا يحمل أي معلومة عنه. */
export function visitor(req: Request): { uid: string; headers: Record<string, string> } {
  const m = /(?:^|;\s*)lp_ai=([a-f0-9]{32})(?:;|$)/.exec(req.headers.get('cookie') ?? '');
  if (m?.[1]) return { uid: m[1], headers: {} };
  const uid = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { uid, headers: { 'set-cookie': `lp_ai=${uid}; Path=/api/ai; HttpOnly; Secure; SameSite=Lax; Max-Age=34560000` } };
}

/** طلبات الكتابة تُقبل من صفحات الموقع نفسه فقط. */
export const sameSite = (req: Request): boolean => {
  const o = req.headers.get('origin');
  return !o || o === new URL(req.url).origin;
};
