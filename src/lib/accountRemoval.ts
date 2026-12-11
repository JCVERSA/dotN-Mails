/** Result of an account deletion without initiating any session recovery itself. */
export type AccountRemovalResult = 'removed' | 'not_removed' | 'unconfirmed' | 'session_changed';

type Failure = { status?: number; code?: string };

export async function executeAccountRemoval(
  id: string,
  operations: { remove: (id: string) => Promise<void>; list: () => Promise<Array<{id: string}>> }
): Promise<AccountRemovalResult> {
  try {
    await operations.remove(id);
    return 'removed';
  } catch (error) {
    const failure: Failure = typeof error === 'object' && error !== null ? error : {};
    if ((failure.status === 423 || failure.status === 401) && failure.code === 'account_removal_confirmed') return 'removed';
    // The API client already triggers the global session recovery for these.
    if (failure.status === 423 || failure.status === 401) return 'session_changed';
    // Only errors known to be rejected before any mutation are definitive.
    if ((failure.status === 403 && failure.code === 'invalid_csrf_token') ||
        (failure.status === 400 && failure.code === 'invalid_account_id')) return 'not_removed';
    // A missing row confirms absence, but a present row cannot prove an earlier
    // DELETE isn't still in flight. Never report definitive failure from it.
    try {
      const accounts = await operations.list();
      return accounts.some(account => account.id === id) ? 'unconfirmed' : 'removed';
    } catch { return 'unconfirmed'; }
  }
}
