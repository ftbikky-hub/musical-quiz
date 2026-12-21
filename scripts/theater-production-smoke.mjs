import assert from "node:assert/strict";
const origin="https://musical-quiz-delta.vercel.app";
for(const path of ["/theater-log","/api/activity","/api/plans","/archive","/cast/weekly","/theater-seats","/api/theater-log/catalog"]){
 const r=await fetch(origin+path,{redirect:"manual",signal:AbortSignal.timeout(30000)});
 const location=r.headers.get("location");
 if(path==="/theater-log"){assert.ok([307,308,302,303].includes(r.status));assert.ok(location?.startsWith("/login"));}
 else if(path.startsWith("/api/")){assert.equal(r.status,401);}
 else assert.equal(r.status,200);
 console.log("PRODUCTION_SMOKE",JSON.stringify({path,status:r.status,loginRedirect:path==="/theater-log"&&location?.startsWith("/login")}));
}
