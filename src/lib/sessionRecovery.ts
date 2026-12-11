/** Reconciles simultaneous protected-request failures without stale responses
 * overriding newer server observations. A lock dominates until /me confirms
 * the session no longer exists; errors fail closed. */
export type SessionFailure = 'locked' | 'unauthenticated';
export function classifySessionFailure(status: number, code: string): SessionFailure | null {
  if (status === 423) return 'locked';
  if (status === 401 && code !== 'account_session_expired' && code !== 'gmail_unauthorized') return 'unauthenticated';
  return null;
}
export class SessionRecovery {
  private generation = 0;
  private locked = false;
  version() { return this.generation; }
  invalidate() { this.generation++; this.locked = false; }
  fail(failure: SessionFailure, read: () => Promise<{authenticated:boolean;locked?:boolean}>, apply: (state:SessionFailure) => void, done: () => void = () => {}) {
    this.locked ||= failure === 'locked';
    apply(this.locked ? 'locked' : 'unauthenticated');
    const generation = ++this.generation;
    void read().then(me => {
      if (generation !== this.generation) return;
      // An unlocked /me can race a stale request; keep locked until explicit
      // owner verification. Only missing session warrants a fresh login.
      if (!me.authenticated) { this.locked = false; apply('unauthenticated'); }
      else { this.locked = true; apply('locked'); }
    }).catch(() => {}).finally(() => { if (generation === this.generation) done(); });
  }
}
