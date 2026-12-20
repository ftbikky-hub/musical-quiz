"use client";
import {useEffect} from "react";
import {supabase} from "@/lib/supabase/client";
export default function Page(){
 useEffect(()=>{void(async()=>{await supabase.auth.signOut({scope:"local"});await fetch("/auth/session",{method:"DELETE"});window.location.replace("/login")})()},[]);
 return <main className="p-8">ログアウトしています…</main>;
}