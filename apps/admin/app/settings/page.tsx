"use client";
import React, { useEffect, useState } from "react";
import { AppShell } from "../../components/app-shell";
import { getUiLocale, LOCALE_LABELS, setUiLocale, SUPPORTED_UI_LOCALES } from "../../lib/locale";

export default function SettingsPage() {
  const [saved, setSaved] = useState<string | null>(null);
  const [locale, setLocale] = useState("en");
  const [error, setError] = useState(false);
  useEffect(() => { const value = getUiLocale(); setSaved(value); setLocale(value); }, []);
  const dirty = saved !== null && locale !== saved;
  function apply() {
    if (!dirty) return;
    if (!setUiLocale(locale)) { setError(true); return; }
    setError(false);
    setSaved(locale);
    window.location.reload();
  }
  return <AppShell><div className="mx-auto max-w-2xl space-y-5">
    <div><p className="text-xs font-semibold uppercase tracking-widest text-[#0ea5a4]">Workspace</p><h1 className="mt-1 text-2xl font-bold">Settings</h1><p className="text-sm text-slate-500">Manage preferences for this browser.</p></div>
    <section aria-labelledby="language-heading" className="card space-y-4 p-5" aria-busy={saved === null}>
      <h2 id="language-heading" className="font-semibold">Resource label language</h2>
      <p id="language-help" className="text-sm text-slate-500">Applies to translated resource labels after reload. This preference is shared by accounts using this browser, not stored in your account.</p>
      <label className="block space-y-2 text-sm"><span>Language</span>
        <select aria-describedby="language-help" className="input-base w-full" value={locale} disabled={saved === null} onChange={event => { setLocale(event.target.value); setError(false); }}>
          {saved && !SUPPORTED_UI_LOCALES.some(value => value === saved) && <option value={saved}>{saved} (plugin locale)</option>}
          {SUPPORTED_UI_LOCALES.map(value => <option key={value} value={value}>{LOCALE_LABELS[value]}</option>)}
        </select>
      </label>
      {error && <p role="alert" className="text-sm">Unable to save the language in this browser. Check storage permissions and try again.</p>}
      {dirty && <p role="status" className="text-sm">Unsaved language preference.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary" disabled={!dirty} onClick={apply}>Apply language</button>
        <button type="button" className="btn-secondary" disabled={saved === null || locale === "en"} onClick={() => { setLocale("en"); setError(false); }}>Use default language</button>
      </div>
    </section>
    <section className="card space-y-2 p-5"><h2 className="font-semibold">Appearance</h2><p className="text-sm text-slate-500">The theme switch in the toolbar applies to this browser, including shared devices.</p></section>
    <section className="card space-y-2 p-5"><h2 className="font-semibold">Experimental integrations</h2><p className="text-sm text-slate-500">AI is opt-in and read-only. The deployment operator manages provider credentials. Single sign-on is shown on the login screen only when enabled by the server.</p></section>
  </div></AppShell>;
}
