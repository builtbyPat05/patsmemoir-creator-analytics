/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS loader isolates server modules for fixture tests. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const Module = require("node:module");
const ts = require("typescript");

// Load the application's TypeScript and @/ aliases without a Next.js server.
require.extensions[".ts"] = (module, filename) => {
  const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(compiled.outputText, filename);
};
const originalLoad = Module._load;
Module._load = function (name, parent, isMain) {
  if (name === "server-only") return {};
  if (name.startsWith("@/")) name = path.resolve(__dirname, "../src", name.slice(2));
  return originalLoad.call(this, name, parent, isMain);
};
const { hasMetrics, coversPeriod, unavailable } = require("../src/lib/analytics/quality.ts");
const { mergeRange } = require("../src/lib/analytics/merge.ts");
const { getWindsorYoutubeAnalytics } = require("../src/lib/integrations/windsor/youtube.ts");
const { getWindsorTikTokAnalytics } = require("../src/lib/integrations/windsor/tiktok.ts");
const { getLiveDashboard } = require("../src/lib/analytics/live-dashboard.ts");
function channel(views, rate, previousViews = views) {
  return {
    views, engagementRate: rate, followers: 10, postsPublished: 0,
    previous: { views: previousViews, engagementRate: rate, followers: 10 },
    changes: { views: 0, engagementRate: 0, followers: 0, postsPublished: 0 },
    performanceData: [{ date: "2026-11-09", views, engagement: rate, followers: 10 }],
    topPosts: [],
  };
}
test("zero is a valid metric; missing, blank, invalid and negative values are unavailable", () => {
  assert.equal(hasMetrics({ views: 0 }, ["views"]), true);
  for (const value of [null, undefined, "", " ", "oops", -1, Infinity]) {
    assert.equal(hasMetrics({ views: value }, ["views"]), false);
  }
});
test("period includes both calendar boundaries, across a month transition", () => {
  const dates = new Set(["2026-10-30", "2026-10-31", "2026-11-01"]);
  assert.equal(coversPeriod(dates, "2026-11-01", 3), true);
  dates.delete("2026-10-30");
  assert.equal(coversPeriod(dates, "2026-11-01", 3), false);
});
test("engagement is view weighted: 10 interactions + 60 interactions / 400 views = 17.5%", () => {
  const result = mergeRange([channel(100, 10), channel(300, 20)]);
  assert.equal(result.engagementRate, 17.5);
  assert.equal(result.performanceData[0].engagement, 17.5);
});
test("a drop to zero retains the previous denominator", () => {
  const result = mergeRange([channel(0, 0, 100), channel(100, 10, 100)]);
  assert.equal(result.changes.views, -50);
});
test("unavailable channel is omitted and all-unavailable remains explicit", () => {
  assert.equal(mergeRange([channel(100, 10), unavailable("missing")]).views, 100);
  assert.ok(mergeRange([unavailable("missing")]).unavailableReason);
});

function mockProvider({ missingDay = false, failTikTok = false, invalidBody = false } = {}) {
  process.env.WINDSOR_API_KEY = "fixture-only";
  global.fetch = async (input) => {
    const url = new URL(input);
    if (failTikTok && url.pathname.includes("tiktok")) return { ok: false, status: 503 };
    if (invalidBody) return { ok: true, json: async () => ({ data: {} }) };
    const fields = url.searchParams.get("fields").split(",");
    let rows = [];
    if (fields.includes("date") && !fields.includes("video")) {
      const endDay = Math.floor(Date.now() / 86400000) - 1;
      rows = Array.from({ length: 730 }, (_, index) => {
        const row = Object.fromEntries(fields.map((field) => [field, 0]));
        row.date = new Date((endDay - index) * 86400000).toISOString().slice(0, 10);
        return row;
      });
      if (missingDay) rows.shift();
    } else if (fields.includes("subscriber_count") || fields.includes("total_followers_count")) {
      rows = [Object.fromEntries(fields.map((field) => [field, 0]))];
    }
    return { ok: true, json: async () => ({ data: rows }) };
  };
}
test("adapters accept explicit zero daily activity and use completed UTC days", async () => {
  mockProvider();
  for (const load of [getWindsorYoutubeAnalytics, getWindsorTikTokAnalytics]) {
    const data = (await load())["7d"];
    assert.equal(data.unavailableReason, undefined);
    assert.equal(data.views, 0);
    assert.equal(data.performanceData.length, 7);
    const yesterday = new Date((Math.floor(Date.now() / 86400000) - 1) * 86400000).toISOString().slice(0, 10);
    assert.equal(data.performanceData.at(-1).date, yesterday);
  }
});
test("adapters flag missing reporting days", async () => {
  mockProvider({ missingDay: true });
  assert.ok((await getWindsorYoutubeAnalytics())["7d"].unavailableReason);
  assert.ok((await getWindsorTikTokAnalytics())["30d"].unavailableReason);
});
test("malformed provider envelope rejects the request", async () => {
  mockProvider({ invalidBody: true });
  await assert.rejects(getWindsorYoutubeAnalytics, /unexpected response/);
});
test("platform failure leaves healthy-channel overview available through normal loader", async () => {
  mockProvider({ failTikTok: true });
  const result = await getLiveDashboard();
  assert.equal(result.connected.youtube, true);
  assert.equal(result.connected.tiktok, false);
  assert.equal(result.overview["7d"].unavailableReason, undefined);
  assert.ok(result.platforms.tiktok["7d"].unavailableReason);
});

const { responseRate, gap } = require("../src/lib/analytics/compare.ts");
test("response rate uses only comparable interactions",()=>assert.equal(responseRate("200",8,2),5));
test("real zero engagement remains visible",()=>assert.equal(responseRate(250,0,0),0));
test("missing and zero denominators never create a winner",()=>{
  for(const v of [0,null,-1,"",NaN]) assert.equal(responseRate(v,2,3),null);
  assert.equal(gap(responseRate(200,null,3),5),"Incomplete metrics");
});
test("comparison reports points, ties and direction",()=>{
  assert.match(gap(4,6),/TikTok leads by 2.00/);
  assert.match(gap(5,5),/Even/);
  assert.match(gap(6,4),/YouTube/);
});

const { validateFeed, PausedFeed } = require("../src/lib/analytics/quality.ts");
test("rejects provider plan notices even inside HTTP 200 results",()=>{
  assert.throws(()=>validateFeed([{views:10},{video_id:"Uh-oh! These are not your real numbers: reads are paused because ..."}]),PausedFeed);
  assert.doesNotThrow(()=>validateFeed([{video_caption:"We paused filming",views:0}]));
});

const direct = require("../src/lib/integrations/direct.ts");
test("studio keeps missing counts distinct from zero",()=>{
  assert.equal(direct.count("0"),0);
  for(const v of [false,null,"",undefined,-1,"unknown"]) assert.equal(direct.count(v),null);
});
test("studio excludes today across year boundaries",()=>{
  assert.deepEqual(direct.period(7,Date.parse("2026-01-03T12:00Z")),{startDate:"2025-12-27",endDate:"2026-01-02"});
});
test("owner route fails closed and handles partial provider access",async()=>{
  const {GET}=require("../src/app/studio/route.ts");
  const previous={...process.env};
  const priorFetch=global.fetch;
  let calls=0;
  try{
    delete process.env.STUDIO_PASSWORD;
    delete process.env.WINDSOR_API_KEY;
    const url="https://example.org/studio";
    assert.equal((await GET(new Request(url))).status,404);
    process.env.STUDIO_PASSWORD="fixture-only-password-123456";
    Object.assign(process.env,{GOOGLE_CLIENT_ID:"example",GOOGLE_CLIENT_SECRET:"fixture-secret",GOOGLE_REFRESH_TOKEN:"fixture-refresh",INSTAGRAM_ACCESS_TOKEN:"fixture-instagram"});
    global.fetch=async input=>{
      calls++;
      const u=new URL(input);
      if(u.hostname==="oauth2.googleapis.com")return Response.json({access_token:"fixture-youtube"});
      if(u.pathname.endsWith("/channels"))return Response.json({items:[{statistics:{viewCount:"12345",hiddenSubscriberCount:true}}]});
      if(u.pathname==="/me")return Response.json({user_id:"123",followers_count:99});
      if(u.pathname.endsWith("/insights"))return Response.json({data:[{name:"reach",total_value:{value:654}}]});
      return new Response("",{status:403});
    };
    assert.equal((await GET(new Request(url))).status,401);
    assert.equal(calls,0);
    const r=await GET(new Request(url,{headers:{authorization:"Basic "+Buffer.from("patrick:"+process.env.STUDIO_PASSWORD).toString("base64")}}));
    assert.equal(r.status,200);
    assert.match(r.headers.get("cache-control"),/no-store/);
    const html=await r.text();
    assert.match(html,/12,345/);
    assert.match(html,/654/);
    assert.match(html,/Period report<b>Unavailable/);
    assert.doesNotMatch(html,/fixture-/);
  } finally {process.env=previous;global.fetch=priorFetch;}
});

test("TikTok-only reports exclude unidentified placeholders and other accounts", async () => {
  const {getWindsorTikTokAllTime}=require("../src/lib/integrations/windsor/tiktok.ts");
  const previous=global.fetch;
  const env={...process.env};
  try {
    process.env.WINDSOR_TIKTOK_ONLY="true";
    process.env.WINDSOR_API_KEY="fixture-only";
    global.fetch=async (url)=>{
      assert.ok(url.searchParams.get("fields").split(",").includes("account_name"));
      return {ok:true,json:async()=>({data:[
        {account_name:"someone_else",total_followers_count:123},
        {total_followers_count:0},
        {account_name:"@PatsMemoir",total_followers_count:42,total_likes:71,videos_count:2},
      ]})};
    };
    assert.equal((await getWindsorTikTokAllTime()).followers,42);
  } finally {
    global.fetch=previous;
    for(const key of ["WINDSOR_TIKTOK_ONLY","WINDSOR_API_KEY"]) {
      if(env[key]===undefined) delete process.env[key];
      else process.env[key]=env[key];
    }
  }
});
