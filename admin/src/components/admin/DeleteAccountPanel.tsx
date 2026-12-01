'use client';

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";

/** The server's own words from "409: {...}", and the wallet balance when that's what stopped it. */
function parseError(e: any): { message: string; walletBalance: string | null } {
  const raw = String(e?.message || e || "");
  const m = raw.match(/^\d+:\s*(\{[\s\S]*\})$/);
  if (m) {
    try {
      const d = JSON.parse(m[1]).detail;
      if (typeof d === "string") return { message: d, walletBalance: null };
      if (d && typeof d.message === "string") return { message: d.message, walletBalance: d.wallet_balance ?? null };
      if (Array.isArray(d)) return { message: "Check the reason (at least 10 characters) and try again.", walletBalance: null };
    } catch {
      /* fall through */
    }
  }
  return { message: raw || "Something went wrong", walletBalance: null };
}

/**
 * Super admins only: permanently delete an account so its phone number and email can be used again. An account with no
 * history is erased outright; one with orders or money is anonymised (the records stay, the person doesn't). Confirmed
 * by typing the account's own phone or email back, with a reason for the audit log. See backend admin/force_delete.py.
 */
export default function DeleteAccountPanel({ detail }: { detail: any }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [reason, setReason] = useState("");
  const [writeOff, setWriteOff] = useState(false);
  const [walletBalance, setWalletBalance] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<any>(null);

  const identity = detail.phone || detail.email || "";
  const matches = !!identity && confirm.trim().toLowerCase() === identity.toLowerCase();

  async function submit() {
    setError(""); setBusy(true);
    try {
      setResult(await api.forceDeleteUser(detail.id, { confirm: confirm.trim(), reason: reason.trim(), write_off_wallet: writeOff }));
    } catch (e) {
      const { message, walletBalance: bal } = parseError(e);
      setError(message);
      if (bal) setWalletBalance(bal);
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <div className="space-y-2 rounded-2xl bg-brand-green/10 p-4 text-sm text-ink">
        <p className="font-semibold">
          {result.result === "erased"
            ? "Account deleted. Everything about it is gone."
            : "Account deleted. Their orders and payments stay on record without their details."}
        </p>
        <p className="text-muted">{identity} can be used to sign up again.</p>
        {result.wallet_written_off ? <p className="text-muted">₦{Number(result.wallet_written_off).toLocaleString()} in their wallet was written off.</p> : null}
        {result.id_photos_left_on_cloudinary ? (
          <p className="text-amber-700">{result.id_photos_left_on_cloudinary} ID photo(s) couldn&apos;t be removed from Cloudinary. Remove them there by hand.</p>
        ) : null}
        <Link href="/admin/users" className="inline-block font-semibold text-brand-orange-dark hover:underline">Back to Users</Link>
      </div>
    );
  }

  if (!open) {
    return (
      <Button fullWidth variant="neutral" className="!text-red-600" onClick={() => setOpen(true)}>
        Delete account…
      </Button>
    );
  }

  return (
    <div className="space-y-3 rounded-2xl border-2 border-red-200 bg-red-50/60 p-4 text-sm">
      <p className="font-semibold text-ink">Delete this account for good?</p>
      <ul className="list-disc space-y-1 pl-5 text-muted">
        <li>Their phone number and email are freed, so they (or anyone) can sign up with them again.</li>
        <li>If the account has never ordered or handled money, everything about it is erased.</li>
        <li>If it has, their name, contacts, addresses, ID photos and bank details are wiped, but the orders and payments stay on record.</li>
        <li>This can&apos;t be undone. To block someone without freeing their number, suspend them instead.</li>
      </ul>
      <label className="block">
        <span className="mb-1 block text-xs font-semibold text-ink/70">Type {identity} to confirm</span>
        <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={identity} autoComplete="off" />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-semibold text-ink/70">Reason (kept in the audit log)</span>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Test account, number needed again" />
      </label>
      {walletBalance ? (
        <label className="flex items-start gap-2 rounded-xl bg-white p-3">
          <input type="checkbox" checked={writeOff} onChange={(e) => setWriteOff(e.target.checked)} className="mt-0.5 accent-red-600" />
          <span className="text-ink">Write off the ₦{Number(walletBalance).toLocaleString()} in their wallet and delete anyway</span>
        </label>
      ) : null}
      {error && <p className="text-sm font-semibold text-red-700">{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="neutral" disabled={busy} onClick={() => { setOpen(false); setError(""); setConfirm(""); }}>Cancel</Button>
        <Button
          busy={busy}
          disabled={!matches || reason.trim().length < 10 || (!!walletBalance && !writeOff)}
          className="!bg-red-600 !text-white hover:!bg-red-700"
          onClick={submit}
        >
          Delete account
        </Button>
      </div>
    </div>
  );
}
