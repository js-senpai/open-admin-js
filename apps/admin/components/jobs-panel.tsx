"use client";
import React from "react";
import { useContext,useEffect,useRef,useState } from "react";
import { ApiError,api } from "../lib/api";
import { ResourceAccessContext } from "./resource-access-context";
type JobLog={id:string;name:string;status:string;createdAt:string};
type JobStats={counts:Record<"waiting"|"active"|"completed"|"failed"|"delayed",number>;recent:JobLog[];availability:"disabled"|"unavailable"|"available"};
const states=["waiting","active","completed","failed","delayed"] as const;
function isJobStats(value:unknown):value is JobStats {
 if(!value||typeof value!=="object")return false;
 const item=value as Partial<JobStats>;
 if(!item.counts||typeof item.counts!=="object"||!Array.isArray(item.recent)||!["disabled","unavailable","available"].includes(String(item.availability)))return false;
 if(!states.every(key=>Number.isSafeInteger(item.counts?.[key])&&(item.counts?.[key]??-1)>=0))return false;
 return item.recent.length<=10&&item.recent.every(row=>row&&typeof row.id==="string"&&typeof row.name==="string"&&typeof row.status==="string"&&typeof row.createdAt==="string");
}
function formatDate(value:string){const date=new Date(value);return Number.isNaN(date.getTime())?"—":date.toLocaleString();}
export function JobsPanel(){
 const {grants,loading:accessLoading}=useContext(ResourceAccessContext);
 const can=(permission:string)=>Boolean(grants?.includes("*")||grants?.includes(permission));
 const canRead=!accessLoading&&can("jobs.read"),canDispatch=!accessLoading&&can("jobs.dispatch");
 const [stats,setStats]=useState<JobStats|null>(null),[loading,setLoading]=useState(false),[loadError,setLoadError]=useState(false),[revision,setRevision]=useState(0),[submitting,setSubmitting]=useState(false),[dispatchError,setDispatchError]=useState(""),[message,setMessage]=useState("");
 const requestId=useRef<string|null>(null),dispatching=useRef(false);
 useEffect(()=>{
  if(!canRead)return;
  const controller=new AbortController();setLoading(true);setLoadError(false);
  api<unknown>("/jobs/stats",{signal:controller.signal}).then(value=>{
   if(controller.signal.aborted)return;
   if(!isJobStats(value))throw Error("Invalid queue telemetry");
   setStats(value);
  }).catch(()=>{if(!controller.signal.aborted)setLoadError(true);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[canRead,revision]);
 async function dispatch(){
  if(!canDispatch||dispatching.current||stats?.availability==="disabled")return;
  if(!requestId.current){if(!window.crypto?.randomUUID){setDispatchError("Secure request IDs are unavailable. Open the workspace over HTTPS or localhost.");return;}requestId.current=window.crypto.randomUUID();}
  dispatching.current=true;setSubmitting(true);setDispatchError("");setMessage("");
  try{
   await api("/jobs/dispatch?requestId="+encodeURIComponent(requestId.current),{method:"POST"});
   requestId.current=null;setMessage("Sync job accepted. Follow its progress in recent job history.");setRevision(value=>value+1);
  }catch(error){
   if(error instanceof ApiError&&error.status===409){requestId.current=null;setDispatchError("This job reached a terminal failure. Review its history before starting a new sync job.");}
   else if(error instanceof ApiError&&error.status===400){requestId.current=null;setDispatchError("The job request was rejected. Review the request and try again.");}
   else setDispatchError("The queue outcome is unknown or temporarily unavailable. Retry with the same request ID.");
  }finally{dispatching.current=false;setSubmitting(false);}
 }
 if(accessLoading)return <p role="status" className="text-sm text-slate-500">Checking job permissions…</p>;
 if(!canRead)return <p role="alert" className="text-sm text-slate-600">You do not have permission to view job telemetry.</p>;
 const telemetryAvailable=stats?.availability==="available";
 return <div className="space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm text-[#637083] dark:text-zinc-300">Queue telemetry and durable lifecycle history.</p>{stats&&<p role="status" className="mt-1 text-xs text-slate-500">Queue: {stats.availability==="available"?"Connected":stats.availability==="disabled"?"Not configured":"Temporarily unavailable"}</p>}</div>
   <div className="flex flex-wrap gap-2"><button type="button" onClick={()=>setRevision(value=>value+1)} disabled={loading} className="btn-secondary">{loading?"Refreshing…":"Refresh"}</button>{canDispatch&&<button type="button" onClick={dispatch} disabled={submitting||loading||!stats||stats.availability==="disabled"} className="rounded-xl bg-[#0b8585] px-4 py-2 text-sm font-semibold text-white shadow transition hover:bg-[#0a7474] disabled:cursor-not-allowed disabled:opacity-60">{submitting?"Dispatching…":requestId.current?"Retry sync job":"Dispatch sync job"}</button>}</div>
  </div>
  {loadError&&<div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">Unable to load job telemetry. <button type="button" className="underline" onClick={()=>setRevision(value=>value+1)}>Retry</button></div>}
  {dispatchError&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{dispatchError}</p>}
  {message&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
  {stats?.availability==="disabled"&&<p role="status" className="text-sm text-slate-600 dark:text-slate-300">Redis is not configured. Queue counters and dispatch are unavailable; durable database history remains visible.</p>}
  {stats?.availability==="unavailable"&&<p role="status" className="text-sm text-slate-600 dark:text-slate-300">Queue telemetry is temporarily unavailable. Durable database history remains visible.</p>}
  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{states.map(key=><div key={key} className="rounded-xl border border-[#e4e8f0] bg-[#fafcff] p-4 dark:border-zinc-800 dark:bg-zinc-900"><p className="text-xs uppercase tracking-wide text-[#637083]">{key}</p><p className="mt-2 text-2xl font-semibold text-[#24324b] dark:text-zinc-100" aria-label={key+" jobs"}>{telemetryAvailable?stats?.counts[key]??0:"—"}</p></div>)}</div>
  <section aria-labelledby="recent-jobs-heading" className="overflow-hidden rounded-xl border border-[#e4e8f0] dark:border-zinc-800"><div className="flex items-center justify-between gap-2 bg-[#f4f7fb] px-4 py-3 dark:bg-zinc-900"><h2 id="recent-jobs-heading" className="font-semibold">Recent job history</h2><span className="text-xs text-slate-500">{stats?.recent.length??0} records</span></div><div className="overflow-x-auto"><table className="w-full min-w-[480px] text-left text-sm"><thead className="text-[#637083] dark:text-zinc-300"><tr><th scope="col" className="px-4 py-3 font-medium">Job</th><th scope="col" className="px-4 py-3 font-medium">Status</th><th scope="col" className="px-4 py-3 font-medium">Created</th></tr></thead><tbody>{stats?.recent.map(row=><tr key={row.id} className="border-t border-[#e4e8f0] dark:border-zinc-800"><td className="px-4 py-3 text-[#24324b] dark:text-zinc-100">{row.name}</td><td className="px-4 py-3 capitalize text-[#637083] dark:text-zinc-300">{row.status.replaceAll("."," ")}</td><td className="px-4 py-3 whitespace-nowrap text-[#637083] dark:text-zinc-300">{formatDate(row.createdAt)}</td></tr>)}{!stats?.recent.length&&<tr><td className="px-4 py-5 text-[#637083] dark:text-zinc-300" colSpan={3}>{loading?"Loading job history…":"No jobs logged yet."}</td></tr>}</tbody></table></div></section>
 </div>;
}
