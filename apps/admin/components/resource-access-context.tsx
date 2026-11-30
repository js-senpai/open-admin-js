"use client";
import {createContext,useContext,useMemo} from "react";
import type {ResourceMeta} from "../lib/api";
import {projectResourceAccess} from "../lib/resource-access";
export const ResourceAccessContext=createContext<{grants:readonly string[] | null;loading:boolean}>({grants:null,loading:true});
export function useResourceAccess(metadata:ResourceMeta | null | undefined) {
  const {grants,loading}=useContext(ResourceAccessContext);
  const resource=useMemo(()=>metadata ? projectResourceAccess(metadata,loading ? null : grants) : null,[metadata,grants,loading]);
  return {resource,loading};
}
