"use client";
import {useEffect,useState,type FormEvent} from "react";
import {supabase} from "@/lib/supabase/client";
import {safeReturn} from "@/lib/shared-auth-cookie";
export async function shareSession(token:string) {
  return fetch("/auth/session",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({access_token:token})});
}
export function SharedLogin({target}:{target:string}) {
  const [message,setMessage]=useState(""),[busy,setBusy]=useState(false);
  useEffect(()=>{
    let active=true;
    void (async()=>{
      const {data}=await supabase.auth.getSession();
      const response=data.session ? await shareSession(data.session.access_token) :
        await fetch("/cast/weekly/shared-session",{method:"POST"});
      if(active&&response.ok)window.location.replace(safeReturn(target));
    })().catch(()=>{});
    return ()=>{active=false};
  },[target]);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setMessage("");
    const form=new FormData(event.currentTarget);
    try{
      const {data,error}=await supabase.auth.signInWithPassword({email:String(form.get("email")||""),password:String(form.get("password")||"")});
      if(error||!data.session)throw new Error("ログインできません。既存アカウントのメールアドレスとパスワードを確認してください。");
      if(!(await shareSession(data.session.access_token)).ok)throw new Error("ログイン状態を共有できませんでした。");
      window.location.assign(safeReturn(target));
    }catch(e){setMessage(e instanceof Error?e.message:"ログインできません。");setBusy(false)}
  }
  return <form onSubmit={submit} className="space-y-4">
    <label className="block">メールアドレス<input className="block border rounded-lg p-3 w-full" type="email" name="email" autoComplete="username" required/></label>
    <label className="block">パスワード<input className="block border rounded-lg p-3 w-full" type="password" name="password" autoComplete="current-password" required/></label>
    <button disabled={busy} className="bg-violet-900 text-white rounded-lg p-3 w-full">{busy?"確認中…":"ログイン"}</button>
    <button type="button" disabled={busy} className="border border-violet-300 rounded-lg p-3 w-full" onClick={()=>{setBusy(true);void supabase.auth.signInWithOAuth({provider:"github",options:{redirectTo:window.location.origin+"/login?redirectTo="+encodeURIComponent(safeReturn(target))}}).then(({error})=>{if(error){setMessage("GitHubログインを開始できません。");setBusy(false)}})}}>既存のGitHubアカウントで続ける</button>
    <p role="status">{message}</p>
    <p className="text-sm">観劇履歴・予定・写真で同じログインを利用します。</p>
    <a href="/cast/weekly?tab=alerts" className="text-sm underline">既存の所有者パスワードを設定・再設定する</a>
  </form>;
}
export function SharedSessionBridge(){
  useEffect(()=>{
    const sync=(token?:string)=>{if(token)void shareSession(token).catch(()=>{})};
    void supabase.auth.getSession().then(({data})=>sync(data.session?.access_token));
    const {data}=supabase.auth.onAuthStateChange((event,session)=>{
      if(session)setTimeout(()=>sync(session.access_token),0);
      else if(event==="SIGNED_OUT")void fetch("/auth/session",{method:"DELETE"});
    });
    return ()=>data.subscription.unsubscribe();
  },[]);
  return null;
}
