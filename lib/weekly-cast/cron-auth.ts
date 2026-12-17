import {createHmac,timingSafeEqual} from "node:crypto";
export function castCronHeader(secret:string, now=new Date(),scope="auto") {
 const stamp=String(Math.floor(now.getTime()/1000));
 return "CastCron "+stamp+":"+createHmac("sha256",secret).update("cast-cron-v1:"+stamp+":"+scope).digest("hex");
}
export function castCronAuthorized(header:string|null,secret:string,now=new Date(),scope="auto") {
 if(!["auto","weekly","actual","both"].includes(scope) || secret.length<64 || !header || header.length>100)return false;
 const m=header.match(/^CastCron (\d{10}):([a-f0-9]{64})$/);
 if(!m || Math.abs(now.getTime()/1000-Number(m[1]))>300)return false;
 const expected=castCronHeader(secret,new Date(Number(m[1])*1000),scope).split(":")[1];
 return timingSafeEqual(Buffer.from(m[2],"hex"),Buffer.from(expected,"hex"));
}
