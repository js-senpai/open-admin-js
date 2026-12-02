"use client";
import React,{useContext,useEffect,useRef,useState} from "react";
import {AppShell} from "../../components/app-shell";
import {ResourceAccessContext} from "../../components/resource-access-context";
import {api} from "../../lib/api";
type NotificationRecord={id:string;title:string;body:string|null;readAt:string|null;createdAt:string};
type ListResponse={data:NotificationRecord[];meta:{total:number;page:number;limit:number;pages:number}};
const PAGE_SIZE=20;
function isNotification(value:unknown):value is NotificationRecord{
 if(!value||typeof value!=="object")return false;const row=value as Partial<NotificationRecord>;
 return typeof row.id==="string"&&typeof row.title==="string"&&(row.body===null||typeof row.body==="string")&&(row.readAt===null||typeof row.readAt==="string")&&typeof row.createdAt==="string";
}
function isList(value:unknown):value is ListResponse{
 if(!value||typeof value!=="object")return false;const result=value as Partial<ListResponse>;
 return Array.isArray(result.data)&&result.data.length<=PAGE_SIZE&&result.data.every(isNotification)&&Boolean(result.meta)&&Number.isSafeInteger(result.meta?.total)&&(result.meta?.total??-1)>=0&&Number.isSafeInteger(result.meta?.page)&&Number.isSafeInteger(result.meta?.limit)&&Number.isSafeInteger(result.meta?.pages)&&(result.meta?.pages??0)>=1;
}
function formatDate(value:string){const date=new Date(value);return Number.isNaN(date.getTime())?"—":date.toLocaleString();}
function NotificationsContent(){
 const {grants,loading:accessLoading}=useContext(ResourceAccessContext);
 const can=(permission:string)=>Boolean(grants?.includes("*")||grants?.includes(permission));
 const canRead=!accessLoading&&can("notifications.read"),canCreate=!accessLoading&&can("notifications.create"),canUpdate=!accessLoading&&can("notifications.update"),canDelete=!accessLoading&&can("notifications.delete");
 const [rows,setRows]=useState<NotificationRecord[]>([]),[total,setTotal]=useState(0),[pages,setPages]=useState(1),[page,setPage]=useState(1),[revision,setRevision]=useState(0),[loading,setLoading]=useState(false),[loadError,setLoadError]=useState(false),[error,setError]=useState(""),[title,setTitle]=useState(""),[body,setBody]=useState(""),[mutation,setMutation]=useState("");
 const mutationInFlight=useRef(false);
 useEffect(()=>{
  if(!canRead)return;const controller=new AbortController();setLoading(true);setLoadError(false);
  const query=new URLSearchParams({sort:"createdAt:desc",page:String(page),limit:String(PAGE_SIZE)});
  api<unknown>("/admin/resources/notifications?"+query,{signal:controller.signal}).then(value=>{
   if(controller.signal.aborted)return;if(!isList(value)||value.meta.page!==page||value.meta.limit!==PAGE_SIZE)throw Error("Invalid notification response");
   setRows(value.data);setTotal(value.meta.total);setPages(value.meta.pages);if(page>value.meta.pages)setPage(value.meta.pages);
  }).catch(()=>{if(!controller.signal.aborted)setLoadError(true);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[canRead,page,revision]);
 async function createNotification(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();if(!canCreate||!title.trim()||mutationInFlight.current)return;
  mutationInFlight.current=true;setMutation("create");setError("");
  try{await api("/admin/resources/notifications",{method:"POST",body:JSON.stringify({title:title.trim(),body:body.trim()||null})});setTitle("");setBody("");setPage(1);setRevision(value=>value+1);}
  catch{setError("Unable to create the notification. Review your access and try again.");}
  finally{mutationInFlight.current=false;setMutation("");}
 }
 async function act(row:NotificationRecord,action:"mark-read"|"mark-unread"){
  if(!canUpdate||mutationInFlight.current)return;mutationInFlight.current=true;setMutation(row.id);setError("");
  try{await api("/admin/resources/notifications/"+encodeURIComponent(row.id)+"/actions/"+action,{method:"POST"});setRevision(value=>value+1);}
  catch{setError("Unable to update the notification. Review your access and try again.");}
  finally{mutationInFlight.current=false;setMutation("");}
 }
 async function remove(row:NotificationRecord){
  if(!canDelete||mutationInFlight.current||!window.confirm("Delete this notification? This cannot be undone."))return;
  mutationInFlight.current=true;setMutation(row.id);setError("");
  try{await api("/admin/resources/notifications/"+encodeURIComponent(row.id),{method:"DELETE"});setRevision(value=>value+1);}
  catch{setError("Unable to delete the notification. Review your access and try again.");}
  finally{mutationInFlight.current=false;setMutation("");}
 }
 return <div className="space-y-5">
  <div><p className="text-xs font-bold uppercase tracking-wide text-[#0b8585]">Workspace communication</p><h1 className="mt-1 text-3xl font-bold tracking-normal text-[#24324b]">Notifications</h1><p className="text-sm text-[#637083]">Your scoped inbox and notification administration.</p></div>
  {accessLoading&&<p role="status" className="text-sm text-slate-500">Checking notification permissions…</p>}
  {!accessLoading&&!canRead&&<p role="alert" className="text-sm text-slate-600">You do not have permission to view notifications.</p>}
  {canRead&&<>
   {error&&<p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
   {canCreate&&<section aria-labelledby="create-notification-heading" className="rounded-2xl border border-[#e4e8f0] bg-white p-5 shadow-[0_12px_34px_rgba(36,50,75,0.07)]"><h2 id="create-notification-heading" className="text-lg font-bold text-[#24324b]">Create notification</h2><form onSubmit={createNotification} className="mt-4 grid gap-3"><label className="grid gap-1 text-sm"><span>Title</span><input required value={title} onChange={event=>setTitle(event.target.value)} disabled={Boolean(mutation)} className="rounded-xl border border-[#e4e8f0] bg-[#f6f8fc] px-3 py-2 text-sm"/></label><label className="grid gap-1 text-sm"><span>Body (optional)</span><textarea value={body} onChange={event=>setBody(event.target.value)} disabled={Boolean(mutation)} className="min-h-24 rounded-xl border border-[#e4e8f0] bg-[#f6f8fc] px-3 py-2 text-sm"/></label><button type="submit" disabled={Boolean(mutation)||!title.trim()} className="w-fit rounded-xl bg-gradient-to-r from-[#2454ff] to-[#0ea5a4] px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{mutation==="create"?"Creating…":"Create notification"}</button></form></section>}
   <section aria-labelledby="notification-inbox-heading" className="rounded-2xl border border-[#e4e8f0] bg-white p-5 shadow-[0_12px_34px_rgba(36,50,75,0.07)]"><div className="flex flex-wrap items-center justify-between gap-2"><h2 id="notification-inbox-heading" className="text-lg font-bold text-[#24324b]">Inbox</h2><span className="text-xs text-slate-500">{total} notifications</span></div>
    {loadError&&<p role="alert" className="mt-3 text-sm text-red-700">Unable to load notifications. <button type="button" className="underline" onClick={()=>setRevision(value=>value+1)}>Retry</button></p>}
    {loading&&<p role="status" className="mt-3 text-sm text-[#637083]">Loading notifications…</p>}
    {!loading&&!loadError&&rows.length===0&&<p className="mt-3 text-sm text-[#637083]">No notifications yet.</p>}
    <div className="mt-4 space-y-3">{rows.map(row=><article key={row.id} className="rounded-xl border border-[#eef2fb] bg-[#f9fbff] p-3"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-[#24324b]">{row.title}</h3><span className={`rounded-full px-2 py-1 text-xs font-semibold ${row.readAt?"bg-[#e5ecff] text-[#2454ff]":"bg-[#e9fbfa] text-[#0b8585]"}`}>{row.readAt?"Read":"Unread"}</span></div>{row.body&&<p className="mt-1 whitespace-pre-wrap break-words text-sm text-[#637083]">{row.body}</p>}<p className="mt-1 text-xs text-[#8a95a8]">{formatDate(row.createdAt)}</p>
     {(canUpdate||canDelete)&&<div className="mt-2 flex flex-wrap items-center gap-2">{canUpdate&&<button type="button" disabled={Boolean(mutation)} onClick={()=>act(row,row.readAt?"mark-unread":"mark-read")} className="rounded-lg border border-[#dce4f6] bg-white px-3 py-1.5 text-xs font-semibold text-[#24324b] disabled:opacity-50">{mutation===row.id?"Updating…":row.readAt?"Mark unread":"Mark read"}</button>}{canDelete&&<button type="button" disabled={Boolean(mutation)} onClick={()=>remove(row)} className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 disabled:opacity-50">Delete</button>}</div>}
    </article>)}</div>
    {pages>1&&<nav aria-label="Notification pages" className="mt-4 flex items-center justify-end gap-3 text-sm"><button type="button" disabled={page<=1||loading} onClick={()=>setPage(value=>Math.max(1,value-1))} className="btn-secondary">Previous</button><span aria-live="polite">Page {page} of {pages}</span><button type="button" disabled={page>=pages||loading} onClick={()=>setPage(value=>Math.min(pages,value+1))} className="btn-secondary">Next</button></nav>}
   </section>
  </>}
 </div>;
}
export default function NotificationsPage(){return <AppShell><NotificationsContent/></AppShell>;}
