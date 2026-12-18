import "server-only";
import { getWindsorTikTokAllTime } from "./windsor/tiktok";
import { PausedFeed } from "../analytics/quality";

export type Metrics = Record<string, number | null>;
export function count(value: unknown) {
  if (typeof value !== "number" && !(typeof value === "string" && /^\d+$/.test(value))) return null;
  return Number.isSafeInteger(Number(value)) && Number(value) >= 0 ? Number(value) : null;
}

export function period(days: 7 | 30, now = Date.now()) {
  const day = (ago: number) => new Date(now - ago * 86400000).toISOString().slice(0,10);
  return {startDate:day(days), endDate:day(1)};
}

async function query(url: string, fields: Record<string,string>, token: string) {
  const response = await fetch(url+"?"+new URLSearchParams(fields), {
    cache:"no-store", redirect:"error", signal:AbortSignal.timeout(12000),
    headers:{Authorization:"Bearer "+token},
  });
  if (!response.ok) throw new Error("Provider unavailable");
  return response.json();
}

export async function youtube(days: 7 | 30): Promise<Metrics> {
  const {GOOGLE_CLIENT_ID:client_id, GOOGLE_CLIENT_SECRET:client_secret, GOOGLE_REFRESH_TOKEN:refresh_token}=process.env;
  if (!client_id || !client_secret || !refresh_token) throw new Error("setup");
  const auth=await fetch("https://oauth2.googleapis.com/token",{
    method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000),
    body:new URLSearchParams({client_id,client_secret,refresh_token,grant_type:"refresh_token"}),
  });
  if (!auth.ok) throw new Error("Authorization failed");
  const token=(await auth.json()).access_token;
  if (!token) throw new Error("Missing access token");
  const data=await query("https://www.googleapis.com/youtube/v3/channels",{mine:"true",part:"statistics"},token);
  const stats=data.items?.[0]?.statistics;
  if (!stats) throw new Error("Missing channel");
  const result:Metrics={"Subscribers":stats.hiddenSubscriberCount?null:count(stats.subscriberCount),"Channel views":count(stats.viewCount),"Videos":count(stats.videoCount)};
  try {
    const report=await query("https://youtubeanalytics.googleapis.com/v2/reports",{
      ids:"channel==MINE",metrics:"views,likes,comments,shares,estimatedMinutesWatched",...period(days)
    },token);
    const labels:Record<string,string>={views:"Views",likes:"Likes",comments:"Comments",shares:"Shares",estimatedMinutesWatched:"Minutes watched"};
    report.columnHeaders?.forEach(({name}:{name:string},i:number)=>{
      if(Object.hasOwn(labels,name)) result[labels[name]+" · "+days+"d"]=count(report.rows?.[0]?.[i]);
    });
  } catch { result["Period report"]=null; }
  return result;
}

export async function instagram(days:7|30):Promise<Metrics>{
  const token=process.env.INSTAGRAM_ACCESS_TOKEN;
  if(!token) throw new Error("setup");
  const base="https://graph.instagram.com";
  const account=await query(base+"/me",{fields:"user_id,followers_count,media_count"},token);
  if(!/^\d+$/.test(account.user_id)) throw new Error("Missing account");
  const result:Metrics={Followers:count(account.followers_count),Posts:count(account.media_count)};
  const dates=period(days);
  const since=Date.parse(dates.startDate)/1000;
  try {
    const insights=await query(base+"/"+account.user_id+"/insights",{
      metric:"views,reach,total_interactions",period:"day",metric_type:"total_value",
      since:String(since),until:String(since+days*86400)
    },token);
    for (const key of ["views","reach","total_interactions"]) {
      const item=insights.data?.find((row:{name:string})=>row.name===key);
      result[key.replace("_"," ")+" · "+days+"d"]=count(item?.total_value?.value);
    }
  } catch { result["Period insights"]=null; }
  return result;
}

export async function studio(days:7|30) {
  const sources: [string,()=>Promise<Metrics>][]=[
    ["YouTube",()=>youtube(days)],["Instagram",()=>instagram(days)],
    ["TikTok",async()=>{
      if(!process.env.WINDSOR_API_KEY) throw new Error("setup");
      const t=await getWindsorTikTokAllTime();
      return {Followers:t.followers,Likes:t.likes,Videos:t.videos};
    }]
  ];
  return Promise.all(sources.map(async ([name,load])=>{
    try {return {name,metrics:await load(),status:""};}
    catch(e){return {name,metrics:null,status:e instanceof PausedFeed?"Windsor paused":e instanceof Error && e.message==="setup"?"Setup required":"Check connection"};}
  }));
}
