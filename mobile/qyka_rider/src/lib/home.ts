import type { ApplicationSummary, Role, User } from '@/lib/types';

// Where someone lands, and whether their staff dashboard is locked. All of it comes from the server's word on who they are
// (their roles and applications), never from anything remembered on this phone.

/** The jobs that have their own dashboard. */
export type StaffRole = 'agent' | 'rider';
export const STAFF: StaffRole[] = ['agent', 'rider'];

export type LockState = 'draft' | 'pending' | 'changes_requested' | 'suspended';
/** A staff dashboard that shows but is mostly switched off: the person hasn't been approved yet, or has been paused. */
export type Lock = { role: StaffRole; state: LockState; application: ApplicationSummary | null };

const OPEN: ApplicationSummary['status'][] = ['draft', 'pending', 'changes_requested'];

export const hasActiveRole = (user: User | null | undefined, role: Role): boolean => !!user?.roles?.some((g) => g.role === role && g.status === 'active');

/** The application for this job that is still being worked on, if any. */
export const openApplication = (user: User | null | undefined, kind: 'agent' | 'rider'): ApplicationSummary | null =>
  user?.applications?.find((a) => a.kind === kind && OPEN.includes(a.status)) ?? null;

/** The most recent application for this job that was turned down (and nothing newer is open). */
export const rejectedApplication = (user: User | null | undefined, kind: 'agent' | 'rider'): ApplicationSummary | null =>
  openApplication(user, kind) ? null : user?.applications?.find((a) => a.kind === kind && a.status === 'rejected') ?? null;

/** Whether this person's dashboard for `role` is locked, and why. Null means it works normally (or isn't theirs at all). */
export function lockFor(user: User | null | undefined, role: StaffRole): Lock | null {
  if (!user) return null;
  const grant = user.roles?.find((g) => g.role === role);
  if (grant?.status === 'active') return null;
  if (grant?.status === 'suspended') return { role, state: 'suspended', application: null };
  const application = openApplication(user, role);
  return application ? { role, state: application.status as LockState, application } : null;
}

export type Home = '/rider';

/**
 * Where someone lands in the rider app:
 *  1. the rider dashboard, if they ride (working or paused), or
 *  2. that dashboard locked, if they have applied to ride and it isn't approved yet, or
 *  3. nowhere (null): customers and agents see a page saying this app is for riders, with a way to apply.
 * The second argument is kept so the session code shared with the main app needn't change; the rider app has no customer side.
 */
export function homeRoute(user: User | null | undefined, preferCustomer?: boolean): Home | null {
  void preferCustomer;
  if (!user) return null;
  const grant = user.roles?.find((g) => g.role === 'rider');
  if (grant?.status === 'active' || grant?.status === 'suspended') return '/rider';
  // Guests and older sessions carry no roles list: trust the role as before.
  if (!user.roles && user.role === 'rider') return '/rider';
  if (openApplication(user, 'rider')) return '/rider';
  return null;
}
