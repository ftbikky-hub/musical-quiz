import {SharedLogin} from "@/components/account/SharedLogin";
import {safeReturn} from "@/lib/shared-auth-cookie";
export default async function LoginPage({searchParams}:{searchParams:Promise<{redirectTo?:string}>}){
  const target=safeReturn((await searchParams).redirectTo);
  return <main className="max-w-md mx-auto w-full p-6 space-y-6"><h1 className="text-2xl font-semibold">あなたの観劇履歴書へ</h1><p>既存のSupabaseアカウントでログインしてください。</p><SharedLogin target={target}/></main>;
}
