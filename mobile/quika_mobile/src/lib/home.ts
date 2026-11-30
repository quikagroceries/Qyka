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

export type Home = '/customer/new-order' | '/agent' | '/rider';

/**
 * Which app a signed-in person opens:
 *  1. the job they are working in (they hold it), or
 *  2. that job's dashboard in its "paused" state, or
 *  3. a job they applied for, locked until approval - unless they chose to shop as a customer, or
 *  4. the customer app.
 */
export function homeRoute(user: User | null | undefined, preferCustomer: boolean): Home | null {
  if (!user) return null;
  // Admins use the admin website, and hub shopkeepers the Qyka Hub app: neither has a home in this app.
  if (user.role === 'admin' || user.role === 'shopkeeper') return null;
  if ((STAFF as string[]).includes(user.role)) {
    const role = user.role as StaffRole;
    const grant = user.roles?.find((g) => g.role === role);
    // Guests and older sessions carry no roles list: trust the role as before.
    if (!user.roles || grant?.status === 'active' || grant?.status === 'suspended') return `/${role}`;
  }
  if (!preferCustomer) {
    for (const kind of ['agent', 'rider'] as const) {
      // Only a job they have applied for pulls them to a locked dashboard. A paused one doesn't: if they are in the customer
      // app (the server moves them there when it pauses a job they can fall back from), they stay there.
      const lock = lockFor(user, kind);
      if (lock && lock.state !== 'suspended') return `/${kind}`;
    }
  }
  return '/customer/new-order';
}
