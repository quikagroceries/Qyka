import type { Errors } from '@/components/apply/GuarantorSection';

/** Where each field the server can complain about shows up in a form: the form's own key, and the step it's on. */
export type ErrorTable = Record<string, [key: string, step: number]>;

/** Turns the server's "what to fix" list into the form's own errors, and finds the first step that has one to jump to. */
export function mapServerErrors(fields: Record<string, string> | undefined, table: ErrorTable): { errors: Errors; firstStep: number | null } {
  const errors: Errors = {};
  let first: number | null = null;
  for (const [serverKey, message] of Object.entries(fields ?? {})) {
    const target = table[serverKey];
    if (!target) continue;
    errors[target[0]] = message;
    first = first === null ? target[1] : Math.min(first, target[1]);
  }
  return { errors, firstStep: first };
}
