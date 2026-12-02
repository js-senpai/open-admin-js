"use client";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { Bot,Bell,ChevronRight,Database,FileText,Gauge,History,Image,Menu,Moon,Puzzle,Search,Settings,Sun,Users,X,Terminal } from "lucide-react";
import { api,type ResourceMeta } from "../lib/api";
import { normalizeWorkspaceQuery,workspaceHitLinks } from "../lib/workspace-search";
import { Logo } from "./logo";
import { ResourceAccessContext } from "./resource-access-context";

type Me={name?:string|null;email:string;permissions:string[]};
type Session={me:Me;resources:ResourceMeta[]};
type SearchResult={key:string;hits?:ReturnType<typeof workspaceHitLinks>;failed?:boolean};
type Modal="navigation"|"search"|null;
const icons={FileText,Users,Image,History,Bell,Settings,Database,Gauge,Puzzle};
const direct:Record<string,string>={"api-tokens":"/api-tokens",files:"/files","audit-logs":"/audit-logs",notifications:"/notifications"};
function resourceHref(resource:ResourceMeta) {
  return Object.hasOwn(direct,resource.name) ? direct[resource.name]! : "/resources/"+encodeURIComponent(resource.name);
}
function resourceIcon(resource:ResourceMeta) {
  return resource.icon && Object.hasOwn(icons,resource.icon) ? icons[resource.icon as keyof typeof icons] : Database;
}

export function AppShell({children}:{children:React.ReactNode}){
  const pathname=usePathname(),{resolvedTheme,setTheme}=useTheme();
  const [session,setSession]=useState<Session|null>(null);
  const [navError,setNavError]=useState(false);
  const [navRevision,setNavRevision]=useState(0);
  const [modal,setModal]=useState<Modal>(null);
  const [query,setQuery]=useState("");
  const [revision,setRevision]=useState(0);
  const [result,setResult]=useState<SearchResult|null>(null);
  const [mounted,setMounted]=useState(false);
  const [aiEnabled,setAiEnabled]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const input=useRef<HTMLInputElement>(null);
  const navClose=useRef<HTMLButtonElement>(null);
  const returnFocus=useRef<HTMLElement|null>(null);
  const modeRef=useRef<Modal>(null);
  const lastPath=useRef(pathname);
  const me=session?.me;
  const resources=session?.resources;
  const normalized=normalizeWorkspaceQuery(query);
  const key=JSON.stringify([normalized,revision]);
  const current=result?.key===key ? result : null;

  useEffect(()=>{
    setMounted(true);
    const controller=new AbortController();
    Promise.all([api<Me>("/auth/me",{signal:controller.signal}),api<ResourceMeta[]>("/admin/resources",{signal:controller.signal})])
      .then(([me,resources])=>{
        if(controller.signal.aborted) return;
        if(!me || typeof me.email!=="string" || !Array.isArray(me.permissions) || !me.permissions.every(p=>typeof p==="string") || !Array.isArray(resources)) throw Error("Invalid workspace metadata");
        const visible=resources.filter(r=>r && typeof r.name==="string" && /^[A-Za-z0-9_-]{1,128}$/.test(r.name) && typeof r.label==="string" && r.permissions && typeof r.permissions==="object");
        setSession({me,resources:visible});
        api<{enabled:boolean}>("/admin/ai/status",{signal:controller.signal}).then(value=>{if(!controller.signal.aborted)setAiEnabled(value?.enabled===true);}).catch(()=>{});
      })
      .catch(()=>{if(!controller.signal.aborted){setSession(null);setNavError(true);}});
    return ()=>controller.abort();
  },[navRevision]);

  function retryNavigation(){
    setResult(null);setRevision(n=>n+1);
    setSession(null);setNavError(false);setAiEnabled(false);setNavRevision(n=>n+1);
  }

  function changeModal(next:Modal){
    if(next===modeRef.current) return;
    if(next && !modeRef.current) returnFocus.current=document.activeElement instanceof HTMLElement ? document.activeElement : null;
    modeRef.current=next;
    setModal(next);
    setQuery("");
    setResult(null);
    setRevision(n=>n+1);
  }

  useEffect(()=>{
    if(lastPath.current===pathname) return;
    lastPath.current=pathname;
    returnFocus.current=null;
    changeModal(null);
  },[pathname]);

  useEffect(()=>{
    const keydown=(event:KeyboardEvent)=>{
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="k"&&!event.repeat){
        if(document.querySelector("dialog[open]") && !dialog.current?.open) return;
        event.preventDefault();
        changeModal(modeRef.current==="search"?null:"search");
      }
    };
    const resize=()=>{if(window.innerWidth>=768&&modeRef.current==="navigation")changeModal(null);};
    document.addEventListener("keydown",keydown);
    window.addEventListener("resize",resize);
    return ()=>{document.removeEventListener("keydown",keydown);window.removeEventListener("resize",resize);};
  },[]);

  useEffect(()=>{
    const element=dialog.current;
    if(!element) return;
    if(modal){
      if(!element.open) element.showModal();
      if(modal==="search") input.current?.focus(); else navClose.current?.focus();
    } else {
      if(element.open) element.close();
      const target=returnFocus.current;
      returnFocus.current=null;
      if(target?.isConnected && window.getComputedStyle(target).display!=="none") target.focus();
      else if(target?.isConnected) document.getElementById("workspace-main")?.focus();
    }
  },[modal]);

  useEffect(()=>{
    if(modal!=="search"||!resources||normalized.length<2) return;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      const qs=new URLSearchParams({q:normalized,limit:"6"});
      api<unknown>("/admin/resources/search?"+qs,{signal:controller.signal})
        .then(raw=>{if(!controller.signal.aborted)setResult({key,hits:workspaceHitLinks(raw,resources)});})
        .catch(()=>{if(!controller.signal.aborted)setResult({key,failed:true});});
    },220);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[modal,normalized,key,resources]);

  const can=(p:string)=>Boolean(me?.permissions.includes("*")||me?.permissions.includes(p));
  const nav=(href:string,title:string,Icon:React.ElementType)=>{
    const active=pathname===href||pathname.startsWith(href+"/");
    return <Link key={href} href={href} aria-current={active?"page":undefined} className={"oc-nav-item"+(active?" is-active":"")} onClick={()=>changeModal(null)}><Icon size={17} aria-hidden/><span>{title}</span>{active&&<ChevronRight size={14} aria-hidden/>}</Link>;
  };
  const sidebar=<><div className="oc-workspace"><div className="oc-workspace-icon"><Terminal size={19} aria-hidden/></div><div><strong>Workspace</strong><small>RESOURCE ENGINE</small></div></div>
    <nav aria-label="Workspace navigation" className="oc-sidebar-nav"><p>Overview</p>{nav("/dashboard","Dashboard",Gauge)}<p>Resources</p>
      {navError?<div role="alert" className="px-2 py-2 text-xs">Unable to load resources.<button type="button" className="btn-ghost mt-2" onClick={retryNavigation}>Retry navigation</button></div>:!session?<small role="status">Loading…</small>:resources?.filter(r=>!["settings","notifications","audit-logs","job-logs"].includes(r.name)).map(r=>nav(resourceHref(r),r.label,resourceIcon(r)))}
      <p>Operations</p>{can("jobs.read")&&nav("/jobs","Jobs",Gauge)}{resources?.some(r=>r.name==="job-logs")&&nav("/resources/job-logs","Job logs",History)}{resources?.some(r=>r.name==="notifications")&&nav("/notifications","Notifications",Bell)}{resources?.some(r=>r.name==="audit-logs")&&nav("/audit-logs","Audit logs",History)}<p>Workspace</p>{can("system-logs.read")&&nav("/system-logs","System logs",FileText)}{can("*")&&nav("/plugins","Plugins",Puzzle)}{aiEnabled&&nav("/assistant","Assistant",Bot)}{nav("/settings","Settings",Settings)}
    </nav><div className="oc-sidebar-foot"><span className="oc-status-dot"/><span>Open Core<small>Development workspace</small></span></div></>;
  const currentResource=resources?.find(r=>pathname===resourceHref(r)||pathname.startsWith(resourceHref(r)+"/"));
  const searchStatus=!session ? navError?"Navigation unavailable. Retry navigation first.":"Loading workspace…" : normalized.length<2?"Type at least 2 characters.":!current?"Searching…":current.failed?"Search unavailable. Try again.":!current.hits?.length?"No matches.":null;

  return <div className="oc-shell"><a href="#workspace-main" className="oc-skip-link">Skip to content</a>
    <header className="oc-topbar"><button type="button" className="oc-top-icon oc-mobile-menu" aria-label="Open navigation" aria-haspopup="dialog" aria-expanded={modal==="navigation"} onClick={()=>changeModal("navigation")}><Menu size={20}/></button>
      <Link href="/dashboard"><Logo compact/></Link><span className="oc-top-caption">ADMIN / WORKSPACE</span>
      <button className="oc-top-search" type="button" aria-label="Search resources" aria-haspopup="dialog" onClick={()=>changeModal("search")}><Search size={16}/><span>Search resources</span><kbd>Ctrl K</kbd></button>
      <div className="oc-top-actions"><button className="oc-top-icon oc-mobile-search" type="button" aria-label="Search resources" aria-haspopup="dialog" onClick={()=>changeModal("search")}><Search size={18}/></button><button type="button" className="oc-top-icon" aria-label={mounted&&resolvedTheme==="dark"?"Switch to light mode":"Switch to dark mode"} onClick={()=>setTheme(resolvedTheme==="dark"?"light":"dark")}>{mounted&&resolvedTheme==="dark"?<Sun size={18}/>:<Moon size={18}/>}</button>{resources?.some(r=>r.name==="notifications")&&<Link href="/notifications" className="oc-top-icon" aria-label="Notifications"><Bell size={18}/></Link>}<Link className="oc-account" href="/profile" aria-label="Account" title={me?.email}>{me?.name?.[0]?.toUpperCase()??me?.email?.[0]?.toUpperCase()??"A"}</Link></div>
    </header>
    <aside className="oc-sidebar">{sidebar}</aside>
    <main id="workspace-main" tabIndex={-1} className="oc-main-area"><div className="oc-breadcrumb"><Link href="/dashboard">Workspace</Link><ChevronRight size={12} aria-hidden/><span>{currentResource?.label??(pathname.split("/")[1]||"overview").replaceAll("-"," ")}</span></div><div className="oc-content"><ResourceAccessContext.Provider value={{grants:me?.permissions??null,loading:!session&&!navError}}>{children}</ResourceAccessContext.Provider></div></main>
    <dialog ref={dialog} aria-label={modal==="navigation"?"Workspace navigation":"Search workspace"} className={modal==="navigation"?"oc-mobile-dialog":"oc-command-dialog"} onClose={()=>{if(!dialog.current?.open)changeModal(null);}} onCancel={event=>{event.preventDefault();changeModal(null);}} onClick={event=>{if(event.target===event.currentTarget)changeModal(null);}}>
      {modal==="navigation"?<div className="oc-mobile-dialog-panel"><button ref={navClose} type="button" className="oc-mobile-close" aria-label="Close navigation" onClick={()=>changeModal(null)}><X size={20}/></button>{sidebar}</div>:modal==="search"?<>
        <div className="oc-command-head"><Search size={20} aria-hidden/><input ref={input} type="search" aria-label="Search resources" maxLength={256} placeholder="Search by name or title…" value={query} onChange={event=>{setQuery(event.target.value.slice(0,256));setRevision(n=>n+1);setResult(null);}}/><button type="button" aria-label="Close search" onClick={()=>changeModal(null)}><X size={18}/></button></div>
        <div className="oc-command-results" aria-busy={Boolean(session&&normalized.length>=2&&!current)}>{searchStatus&&<p role={current?.failed?"alert":"status"}>{searchStatus}</p>}{current?.failed&&<button type="button" className="btn-ghost mx-3 mb-3" onClick={()=>{setResult(null);setRevision(n=>n+1);}}>Retry search</button>}{current?.hits?.map(hit=><Link key={JSON.stringify([hit.resource,hit.id])} href={hit.href} onClick={()=>changeModal(null)}><Database size={16} aria-hidden/><span><strong>{hit.title}</strong><small>{hit.resourceLabel}</small></span><ChevronRight size={16} aria-hidden/></Link>)}</div>
      </>:null}
    </dialog>
  </div>;
}
