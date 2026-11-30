'use client';

import { useEffect, useState } from "react";
import StatTile from "@/components/ui/StatTile";
import { usePageSearch } from "@/components/layout/PageSearchContext";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import { api } from "@/lib/api";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Input from "@/components/ui/Input";
import SectionHeader from "@/components/ui/SectionHeader";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { useAuth } from "@/components/auth/AuthProvider";
import { errMsg } from "@/lib/hubUtils";
import { isSuper, LEVEL_LABEL, type AdminLevel } from "@/lib/adminLevel";

const LEVELS: [AdminLevel, string][] = [
  ["support", "Runs day-to-day: orders, people, hubs, applications. Can't change money rules or wallets."],
  ["owner", "Everything, including money rules, platform settings and the audit log. Can't add or change admins."],
  ["super", "Everything, and manages the admins: adds, promotes, demotes and removes them, and resets their 2FA."],
];

const LEVEL_TONE: Record<string, string> = {
  super: "bg-ink text-white",
  owner: "bg-brand-orange/15 text-brand-orange-dark",
  support: "bg-sunken text-muted",
};

// Readable but unguessable: no 0/O/1/l/I so it survives being read out loud.
function generatePassword() {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint32Array(14));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

function adminNote(a) {
  if (a.is_bootstrap) return "Super admin account (set on the server)";
  if (!a.has_password) return "Legacy phone admin - can't sign in; remove it";
  if (a.must_change_password) return "Hasn't signed in and set a password yet";
  return null;
}

function AddAdminCard({ onAdded }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState(generatePassword);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<any>(null);
  const [level, setLevel] = useState<AdminLevel>("support");
  // The email already has a Qyka account: ask before turning that account into the admin.
  const [existing, setExisting] = useState(false);

  async function add(convert: boolean) {
    setError(""); setBusy(true);
    try {
      const admin = await api.addAdmin({ email, full_name: name || undefined, temporary_password: password, level, ...(convert ? { convert_existing: true } : {}) });
      setAdded({ email: admin.email, password, level: admin.level, converted: convert });
      setEmail(""); setName(""); setPassword(generatePassword()); setExisting(false);
      onAdded();
    } catch (err: any) {
      const msg = String(err.message || "");
      if (msg.startsWith("409") && msg.includes("non-admin account")) setExisting(true);
      else if (msg.startsWith("409") && msg.includes("already an admin")) setError("That email is already an admin. Change their level in the list below instead.");
      else setError(errMsg(err) || "Could not add the admin.");
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    void add(false);
  }

  return (
    <Card className="mb-6">
      <SectionHeader icon="plus" title="Add an admin" subtitle="They'll sign in with this email and the temporary password, then set their own password and two-factor sign-in." className="mb-4" />
      <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2">
        <Input type="email" placeholder="Email" value={email} onChange={(e) => { setEmail(e.target.value); setExisting(false); }} required />
        <Input placeholder="Full name (optional)" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="flex gap-2 sm:col-span-2">
          <Input value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required
            aria-label="Temporary password" className="font-mono" />
          <Button type="button" variant="neutral" onClick={() => setPassword(generatePassword())} className="shrink-0 text-sm">
            New
          </Button>
        </div>
        <div className="sm:col-span-2">
          <p className="mb-1 text-sm font-semibold text-ink/80">Access level</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {LEVELS.map(([key, body]) => [key, LEVEL_LABEL[key], body] as const).map(([key, title, body]) => (
              <label
                key={key}
                className={"flex cursor-pointer gap-3 rounded-2xl border-2 p-3 " + (level === key ? "border-brand-orange bg-brand-orange/10" : "border-line")}
              >
                <input type="radio" name="level" checked={level === key} onChange={() => setLevel(key)} className="mt-1 accent-brand-orange" />
                <span>
                  <span className="block font-semibold text-ink">{title}</span>
                  <span className="block text-sm text-muted">{body}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
        {error && <p className="text-sm text-red-600 sm:col-span-2">{error}</p>}
        {existing ? (
          <div className="space-y-3 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 text-sm text-ink sm:col-span-2">
            <p className="font-semibold">{email} already uses the Qyka app. Turn that account into {level === "super" ? "a super admin" : level === "owner" ? "an owner" : "a support admin"}?</p>
            <ul className="list-disc space-y-1 pl-5 text-muted">
              <li>They&apos;re signed out of the Qyka app on every phone, and that account stops being a customer account. Their past orders stay on record.</li>
              <li>They sign in here with the temporary password, choose their own, and set up two-factor sign-in.</li>
              <li>It won&apos;t go through while they still work as an agent, rider or shopkeeper, have an order in progress, or have money in their wallet.</li>
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button type="button" busy={busy} onClick={() => void add(true)}>Turn it into an admin account</Button>
              <Button type="button" variant="neutral" onClick={() => setExisting(false)} disabled={busy}>Use a different email</Button>
            </div>
          </div>
        ) : (
          <div className="sm:col-span-2">
            <Button type="submit" busy={busy}>Add admin</Button>
          </div>
        )}
      </form>
      {added && (
        <div className="mt-4 rounded-2xl bg-brand-green/10 p-4 text-sm text-ink">
          <p className="font-semibold">{added.email} is now {added.level === "super" ? "a super admin" : added.level === "owner" ? "an owner" : "a support admin"}{added.converted ? " (their app account was turned into an admin account and signed out)" : ""}.</p>
          <p className="mt-1 text-muted">Send them this temporary password privately - it won&apos;t be shown again:</p>
          <p className="mt-2 select-all break-all font-mono text-base">{added.password}</p>
        </div>
      )}
    </Card>
  );
}

/** The signed-in admin's own 2FA: how many recovery codes are left, and a fresh set (needs a code from the app). */
function MyTwoFactorCard() {
  const [info, setInfo] = useState<any>(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    api.myTwoFactor().then(setInfo).catch(() => setInfo(null));
  }, [codes]);
  if (!info) return null;
  return (
    <Card className="mb-6">
      <SectionHeader
        icon="shield"
        title="Your two-factor sign-in"
        subtitle={info.enabled ? `On. ${info.recovery_codes_left} recovery code${info.recovery_codes_left === 1 ? "" : "s"} left.` : "Off. You'll be asked to set it up at your next sign-in."}
        className="mb-3"
      />
      {info.enabled && !codes && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setError(""); setBusy(true);
            try {
              setCodes((await api.newRecoveryCodes(code)).recovery_codes);
              setCode("");
            } catch (err) {
              setError(errMsg(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Input inputMode="numeric" placeholder="Code from your app" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} className="max-w-[200px]" />
          <Button type="submit" variant="neutral" className="text-sm" busy={busy} disabled={code.length !== 6}>Get new recovery codes</Button>
          {error && <p className="w-full text-sm text-red-600">{error}</p>}
        </form>
      )}
      {codes && (
        <div className="space-y-2">
          <p className="text-sm text-muted">Your old recovery codes no longer work. Save these somewhere safe. They won&apos;t be shown again.</p>
          <ul className="grid grid-cols-2 gap-2 rounded-xl bg-sunken p-4 font-mono text-sm text-ink sm:grid-cols-5">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
        </div>
      )}
    </Card>
  );
}

function AdminAdmins() {
  const { user } = useAuth();
  const canManage = isSuper(user);
  const [admins, setAdmins] = useState<any>(null);
  const [confirmingId, setConfirmingId] = useState<any>(null);
  const [busyId, setBusyId] = useState<any>(null);
  const [error, setError] = useState("");
  const search = usePageSearch("Search admins…");

  async function refresh() {
    try {
      setAdmins(await api.listAdmins());
      setError("");
    } catch (e: any) {
      setError("Could not load admins. (" + e.message + ")");
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function handleLevel(a, level: AdminLevel) {
    if (level === a.level) return;
    setError(""); setBusyId(a.id);
    try {
      await api.setAdminLevel(a.id, level);
      await refresh();
    } catch (e: any) {
      setError("Could not change the level: " + errMsg(e));
    } finally {
      setBusyId(null);
    }
  }

  async function handleReset(a) {
    if (!window.confirm(`Switch off two-factor sign-in for ${a.full_name || a.email}? They'll set it up again at their next sign-in. Only do this if you've confirmed it's really them (for example, they lost their phone).`)) return;
    setError(""); setBusyId(a.id);
    try {
      await api.resetAdminTwoFactor(a.id);
      await refresh();
    } catch (e: any) {
      setError("Could not reset two-factor sign-in: " + errMsg(e));
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemove(id) {
    setError(""); setBusyId(id);
    try {
      await api.removeAdmin(id);
      setConfirmingId(null);
      await refresh();
    } catch (e: any) {
      setError("Could not remove this admin: " + e.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <AdminPageHeader icon="shield" section="People" title="Admins" description="Everyone who can sign in to this dashboard. Super admins manage the admins; owners can do everything else; support runs day-to-day operations. Every admin signs in with a password and a code from an authenticator app.">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <StatTile label="Admins" value={admins?.length ?? "—"} />
          <StatTile label="Awaiting first sign-in" value={admins ? admins.filter((a) => a.must_change_password).length : "—"} />
          <StatTile label="Without 2FA yet" value={admins ? admins.filter((a) => !a.two_factor).length : "—"} />
        </div>
      </AdminPageHeader>

      <MyTwoFactorCard />

      {canManage ? (
        <AddAdminCard onAdded={refresh} />
      ) : (
        <p className="mb-6 rounded-2xl bg-sunken px-4 py-3 text-sm text-muted">Only a super admin can add, change or remove admins.</p>
      )}

      {error && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}

      {admins === null ? (
        <div className="space-y-2">{[0, 1].map((i) => <CardSkeleton key={i} />)}</div>
      ) : (
        <div className="space-y-2">
          {admins.filter((a) => !search || [a.full_name, a.email, a.phone].some((v) => String(v || "").toLowerCase().includes(search))).map((a) => {
            const isMe = a.id === user?.id;
            const note = adminNote(a);
            return (
              <Card key={a.id} className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold text-ink">
                    {a.full_name || a.email || a.phone}
                    {isMe && <span className="ml-2 text-sm font-normal text-muted">(you)</span>}
                  </div>
                  <div className="text-sm text-muted">
                    {a.email || a.phone}
                    <span className={"ml-2 rounded-full px-2 py-0.5 text-xs font-bold " + (LEVEL_TONE[a.level] || LEVEL_TONE.support)}>
                      {LEVEL_LABEL[a.level as AdminLevel] || a.level}
                    </span>
                    <span className={"ml-1.5 rounded-full px-2 py-0.5 text-xs font-bold " + (a.two_factor ? "bg-brand-green/10 text-brand-green" : "bg-amber-50 text-amber-700")}>
                      {a.two_factor ? "2FA on" : "No 2FA yet"}
                    </span>
                  </div>
                  {note && <div className="mt-1 text-sm text-amber-700">{note}</div>}
                </div>
                {canManage && !isMe && (
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {!a.is_bootstrap && (
                      <select
                        value={a.level}
                        disabled={busyId === a.id}
                        onChange={(e) => handleLevel(a, e.target.value as AdminLevel)}
                        aria-label={`Level for ${a.email}`}
                        className="min-h-[40px] rounded-xl border border-line-strong bg-surface px-3 text-sm text-ink"
                      >
                        {LEVELS.map(([key]) => <option key={key} value={key}>{LEVEL_LABEL[key]}</option>)}
                      </select>
                    )}
                    {a.two_factor && (
                      <Button variant="neutral" className="text-sm" busy={busyId === a.id} onClick={() => handleReset(a)}>
                        Reset 2FA
                      </Button>
                    )}
                    {a.is_bootstrap ? null : confirmingId === a.id ? (
                      <div className="flex items-center gap-2">
                        <span className="text-sm text-muted">Remove admin access?</span>
                        <Button variant="neutral" onClick={() => setConfirmingId(null)} disabled={busyId === a.id} className="text-sm">
                          Cancel
                        </Button>
                        <Button onClick={() => handleRemove(a.id)} busy={busyId === a.id} className="text-sm">
                          Remove
                        </Button>
                      </div>
                    ) : (
                      <Button variant="neutral" onClick={() => setConfirmingId(a.id)} className="text-sm">
                        Remove
                      </Button>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default AdminAdmins;
