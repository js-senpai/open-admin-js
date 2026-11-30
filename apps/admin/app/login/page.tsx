"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Lock, Loader2, Mail } from "lucide-react";
import { Logo } from "../../components/logo";
import { safeNextParam } from "./safe-next-param";

const UNAVAILABLE = "Sign-in is temporarily unavailable. Please try again.";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [oidcEnabled, setOidcEnabled] = useState(false);
  const inFlight = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/auth/oidc/status", {signal:controller.signal, credentials:"same-origin", cache:"no-store"})
      .then(async response => {
        if (!response.ok) return;
        const data: unknown = await response.json();
        if (!controller.signal.aborted && data && typeof data === "object" && "enabled" in data && data.enabled === true) setOidcEnabled(true);
      }).catch(() => {});
    if (new URLSearchParams(window.location.search).has("sso_error")) setError("Single sign-on could not be completed.");
    return () => controller.abort();
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    const next = safeNextParam(new URLSearchParams(window.location.search).get("next"));
    inFlight.current = true;
    setError("");
    setLoading(true);
    let succeeded = false;
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: formData.get("email"), password: formData.get("password"), realm: "admin" })
      });
      if (!res.ok) {
        setError(res.status === 429 ? "Too many sign-in attempts. Please try again later." :
          res.status === 400 || res.status === 401 || res.status === 403 ? "Invalid email or password. Please try again." : UNAVAILABLE);
        return;
      }
      const data: unknown = await res.json();
      if (!data || typeof data !== "object" || !("ok" in data) || data.ok !== true) {
        setError(UNAVAILABLE);
        return;
      }
      router.push(next);
      succeeded = true;
    } catch {
      setError(UNAVAILABLE);
    } finally {
      // Clear the password after every attempt; keep email for explicit retry.
      const password = form.elements.namedItem("password");
      if (password instanceof HTMLInputElement) password.value = "";
      if (!succeeded) {
        inFlight.current = false;
        setLoading(false);
      }
    }
  }

  return <main className="oc-login">
    <section className="oc-login-story"><Logo/><div className="oc-login-copy"><p className="oc-kicker"><span/> OPEN CORE / WORKSPACE</p><h1>Define once.<br/><em>Build your admin.</em></h1><p>One resource model. A connected workspace for your data, access and operations.</p><div className="oc-login-terminal"><div><span>● ● ●</span><small>resource.ts</small></div><pre>{'defineResource({\n  name: "posts",\n  model: "post",\n  permissions: { read: "posts.read" },\n  fields: { title: { type: "text" } }\n});'}</pre></div></div><p className="oc-login-footer">NESTJS / PRISMA / NEXT.JS</p></section>
    <section className="oc-login-panel"><div className="oc-login-form"><p className="oc-kicker oc-kicker-dark"><span/> SECURE SIGN IN</p><h2>Welcome back.</h2><p className="oc-login-subtitle">Sign in to continue to your admin panel</p>
      <form method="post" action="/api/auth/login" onSubmit={submit} aria-busy={loading} className="space-y-5"><label className="block space-y-2"><span className="text-sm font-semibold">Email address</span><div className="oc-login-input"><Mail size={17}/><input required disabled={loading} name="email" type="email" placeholder="you@company.com" autoComplete="email" className="input-base"/></div></label>
      <label className="block space-y-2"><span className="text-sm font-semibold">Password</span><div className="oc-login-input"><Lock size={17}/><input required disabled={loading} name="password" type="password" placeholder="Enter your password" autoComplete="current-password" className="input-base"/></div></label>
      {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      <button type="submit" disabled={loading} className="btn-primary w-full py-3">{loading ? <><Loader2 className="h-4 w-4 animate-spin"/>Signing in...</> : <>Sign in<ArrowRight size={17}/></>}</button></form>
      {oidcEnabled&&!loading&&<a href="/api/auth/oidc/start" className="btn-secondary mt-3 block w-full text-center">Sign in with SSO</a>}
      <p className="oc-login-meta"><Lock size={13}/> Session protected by HttpOnly cookies</p></div></section>
  </main>;
}
