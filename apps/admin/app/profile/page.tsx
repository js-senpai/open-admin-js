"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "../../components/app-shell";
import { api } from "../../lib/api";

type Profile = {
  id: string;
  email: string;
  name?: string | null;
  roles: string[];
  permissions: string[];
};
type ReadState = { status: "loading" | "error" } | { status: "ready"; profile: Profile };

function isProfile(value: unknown): value is Profile {
  if (!value || typeof value !== "object") return false;
  const profile = value as Partial<Profile>;
  return typeof profile.id === "string" && typeof profile.email === "string" &&
    (profile.name == null || typeof profile.name === "string") &&
    Array.isArray(profile.roles) && profile.roles.every(role => typeof role === "string") &&
    Array.isArray(profile.permissions) && profile.permissions.every(permission => typeof permission === "string");
}

export default function ProfilePage() {
  const router = useRouter();
  const [read, setRead] = useState<ReadState>({ status: "loading" });
  const [revision, setRevision] = useState(0);
  const [logoutError, setLogoutError] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const logoutInFlight = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    api<unknown>("/auth/me", { signal: controller.signal }).then(value => {
      if (controller.signal.aborted) return;
      if (!isProfile(value)) throw new Error("Invalid profile metadata");
      setRead({ status: "ready", profile: value });
    }).catch(() => {
      if (!controller.signal.aborted) setRead({ status: "error" });
    });
    return () => controller.abort();
  }, [revision]);

  function retryProfile() {
    setRead({ status: "loading" });
    setRevision(value => value + 1);
  }

  async function logout() {
    if (logoutInFlight.current) return;
    logoutInFlight.current = true;
    setLoggingOut(true);
    setLogoutError(false);
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {
      logoutInFlight.current = false;
      setLoggingOut(false);
      setLogoutError(true);
      return;
    }
    // Legacy cleanup only. HttpOnly BFF cookies are authoritative.
    for (const key of ["openadminjs.accessToken", "openadminjs.refreshToken"]) {
      try { localStorage.removeItem(key); } catch { /* storage may be disabled */ }
    }
    router.replace("/login");
  }

  const profile = read.status === "ready" ? read.profile : null;
  return (
    <AppShell>
      <div className="mx-auto max-w-2xl space-y-5 animate-in">
        <div className="stagger-1">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#0ea5a4]">Account</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Profile</h1>
          <p className="text-sm text-slate-500">Your authenticated user profile and access scopes.</p>
        </div>
        <section aria-label="Account information" className="card stagger-2 overflow-hidden" aria-busy={read.status === "loading"}>
          {read.status === "loading" && <p role="status" className="p-6 text-sm">Loading profile…</p>}
          {read.status === "error" && <div className="space-y-3 p-6">
            <p role="alert" className="text-sm">Unable to load profile. Please try again.</p>
            <button type="button" className="btn-secondary" onClick={retryProfile}>Retry profile</button>
          </div>}
          {profile && <>
            <div className="flex items-center gap-4 p-6">
              <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2454ff] to-[#0ea5a4] text-xl font-bold text-white">
                {(profile.name || profile.email).charAt(0).toUpperCase() || "A"}
              </span>
              <div className="min-w-0 break-all">
                <p className="font-semibold">{profile.name || "Unnamed account"}</p>
                <p className="text-sm text-slate-500">{profile.email}</p>
              </div>
            </div>
            <dl className="grid gap-4 border-t border-slate-200 p-6 dark:border-slate-700">
              <div><dt className="text-xs font-semibold uppercase tracking-widest">Email</dt><dd className="break-all text-sm">{profile.email}</dd></div>
              <div><dt className="text-xs font-semibold uppercase tracking-widest">Name</dt><dd className="break-all text-sm">{profile.name || "Not provided"}</dd></div>
              <div><dt className="mb-2 text-xs font-semibold uppercase tracking-widest">Roles</dt><dd className="flex flex-wrap gap-2">
                {profile.roles.length ? [...new Set(profile.roles)].map(role => <span key={role} className="badge badge-blue break-all">{role}</span>) : <span className="text-sm">No roles assigned.</span>}
              </dd></div>
              <div><dt className="mb-2 text-xs font-semibold uppercase tracking-widest">Permissions</dt><dd className="flex flex-wrap gap-2">
                {profile.permissions.length ? [...new Set(profile.permissions)].map(permission => <span key={permission} className="badge badge-teal break-all">{permission}</span>) : <span className="text-sm">No permissions assigned.</span>}
              </dd></div>
            </dl>
          </>}
        </section>
        <section aria-label="Session" className="card space-y-3 p-6">
          {logoutError && <p role="alert" className="text-sm">Unable to sign out. Please try again.</p>}
          <button type="button" onClick={logout} disabled={loggingOut} className="btn-primary">
            {loggingOut ? "Signing out…" : "Sign out"}
          </button>
        </section>
      </div>
    </AppShell>
  );
}
