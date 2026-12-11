/** Network outcomes are explicitly distinguished from server-confirmed state. */
export type SecurityAction = 'lock' | 'logout';
export type SecurityOutcome = {kind:'locked'|'logged_out'|'unconfirmed'; authenticated?:boolean; lockReason?:string | null};
export async function executeSecurityAction(action:SecurityAction, operations:{lock:()=>Promise<unknown>;logout:()=>Promise<unknown>;me:()=>Promise<{authenticated:boolean;locked?:boolean;lockReason?:string|null}>}): Promise<SecurityOutcome> {
  try { await (action === 'lock' ? operations.lock() : operations.logout()); return {kind:action === 'lock' ? 'locked' : 'logged_out'}; }
  catch {
    try {
      const me = await operations.me();
      if (!me.authenticated) return {kind:'logged_out'};
      if (action === 'lock' && me.locked) return {kind:'locked',lockReason:me.lockReason};
      return {kind:'unconfirmed',authenticated:true};
    } catch {return {kind:'unconfirmed'};}
  }
}
