import React from "react";

export function Logo({compact=false}:{compact?:boolean}){return <span className={"oc-brand-mark"+(compact?" oc-brand-compact":"")} aria-label="OpenAdminJS"><svg viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" d="M29 13a19 19 0 1 0 0 38h9l11-23 7 15H45l-4 8h18L42 13h-8L21 42a11 11 0 1 1 8-21l3-7z"/></svg><span>OpenAdmin<span className="oc-brand-accent">JS</span></span></span>}
