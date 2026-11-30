import type { ApplicationSummary, Role, User } from '@/lib/types';

// Where someone lands, and whether the hub dashboard is locked. All of it comes from the server's word on who they are
// (their roles), never from anything remembered on this phone.

/** The jobs that have their own dashboard. This app only has the shopkeeper's. */
export type StaffRole = 'agent' | 'rider' | 'shopkeeper';

export type LockState = 'draft' | 'pending' | 'changes_requested' | 'suspended';
/** A dashboard that shows but is mostly switched off: here, a hub that has been paused. */
export type Lock = { role: StaffRole; state: LockState; application: ApplicationSummary | null };

export const hasActiveRole = (user: User | null | undefined, role: Role): boolean => !!user?.roles?.some((g) => g.role === role && g.status === 'active');

/** Whether this person's hub dashboard is locked, and why. Null means it works normally. Hubs are set up by Qyka, never
 * applied for, so the only lock is a pause. */
export function lockFor(user: User | null | undefined, role: StaffRole): Lock | null {
  if (!user) return null;
  const grant = user.roles?.find((g) => g.role === role);
  if (grant?.status === 'suspended') return { role, state: 'suspended', application: null };
  return null;
}

export type Home = '/shopkeeper';

/** The hub dashboard for a shopkeeper (working or paused); null for anyone else: an applicant, who sees where their registration stands. */
export function homeRoute(user: User | null | undefined): Home | null {
  if (!user) return null;
  const grant = user.roles?.find((g) => g.role === 'shopkeeper');
  if (grant?.status === 'active' || grant?.status === 'suspended') return '/shopkeeper';
  // Older sessions carry no roles list: trust the role as before.
  if (!user.roles && user.role === 'shopkeeper') return '/shopkeeper';
  return null;
}

const OPEN: ApplicationSummary['status'][] = ['draft', 'pending', 'changes_requested'];

/** Their application to run a hub: the one still being worked on, else the most recent (e.g. turned down). Null if none. */
export function hubApplication(user: User | null | undefined): ApplicationSummary | null {
  const mine = (user?.applications ?? []).filter((a) => a.kind === 'shopkeeper' && a.status !== 'withdrawn');
  return mine.find((a) => OPEN.includes(a.status)) ?? mine[0] ?? null;
}
