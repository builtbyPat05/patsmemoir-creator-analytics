import { timingSafeEqual, createHash } from "node:crypto";
import { studio, period } from "@/lib/integrations/direct";

const headers = {"Cache-Control":"private, no-store","X-Robots-Tag":"noindex","Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"};
const digest=(value:string)=>createHash("sha256").update(value).digest();

export async function GET(request:Request) {
  const password=process.env.STUDIO_PASSWORD;
  if (!password || password.length<24) return new Response("Studio is disabled.",{status:404,headers});
  const expected="Basic "+Buffer.from("patrick:"+password).toString("base64");
  if(!timingSafeEqual(digest(expected),digest(request.headers.get("authorization")??"")))
    return new Response("Owner access required",{status:401,headers:{...headers,"WWW-Authenticate":'Basic realm="PatsMemoir Studio"'}});
  const days=new URL(request.url).searchParams.get("days")==="30"?30:7;
  const {startDate,endDate}=period(days);
  const cards=(await studio(days)).map(({name,metrics,status})=>
    '<section><h2>'+name+'</h2>'+(metrics?Object.entries(metrics).map(([label,n])=>
      '<p>'+label+'<b>'+(n===null?"Unavailable":n.toLocaleString("en-US"))+'</b></p>').join(""):status)+'</section>').join("");
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PatsMemoir | Private studio</title>
  <style>body{background:#121210;color:#faf5ea;font:16px/1.55 system-ui;margin:6vw auto;padding:20px;max-width:1100px}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:16px}section{padding:24px;background:#22221f;border:1px solid #494842;border-radius:20px}p{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}a{color:#8cdecc;margin-right:18px}nav{margin:25px 0}small{color:#cbc6bb}h2{margin-top:0}</style>
  <small>PATSMEMOIR / OWNER STUDIO</small><h1>Channel activity</h1><nav><a href="?days=7">7 days</a><a href="?days=30">30 days</a>${startDate} – ${endDate}</nav><main>${cards}</main>
  <p>Unmarked counts are account totals. TikTok totals come from Windsor. YouTube and Instagram use direct reports. Reporting dates and delays vary by provider.</p></html>`,{headers});
}
