import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, open } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const cwd = process.argv[2];
assert(cwd, "Provide generated project directory");
const password = process.env.QA_ADMIN_PASSWORD;
assert(password, "QA_ADMIN_PASSWORD missing");
const email = "admin@example.test";
const api = "http://localhost:4000";
const admin = "http://localhost:3000";
const out = join(process.env.RUNNER_TEMP || cwd, "smoke-results");
await mkdir(out, { recursive: true });
const log = await open(join(out, "runtime.log"), "w");
const child = spawn("pnpm", ["start"], { cwd, detached: true, stdio: ["ignore", log.fd, log.fd], env: {...process.env,NODE_ENV:"production",OPENADMIN_SWAGGER:"0",OPENADMIN_GRAPHQL_INTROSPECTION:"1",OPENADMIN_COMMERCE_ENABLED:"1",STRIPE_SECRET_KEY:"sk_test_ci_placeholder",STRIPE_WEBHOOK_SECRET:"whsec_ci_placeholder",CHECKOUT_SUCCESS_URL:"https://example.test/success",CHECKOUT_CANCEL_URL:"https://example.test/cancel"} });
let browser;
async function waitFor(url) {
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw new Error("Production servers exited");
    try { const r = await fetch(url, { signal: AbortSignal.timeout(3000) }); if (r.ok) return; } catch {}
    await delay(2000);
  }
  throw new Error("Server did not become ready: " + url);
}
async function request(path, method = "GET", body, token) {
  const r = await fetch(api + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await r.json().catch(() => null);
  return { status: r.status, ok: r.ok, data };
}
try {
  await waitFor(api + "/health");
  await waitFor(admin + "/login");
  assert.equal((await request("/admin/resources")).status, 401);
  const login = await request("/auth/login", "POST", { email, password, realm: "admin" });
  assert(login.ok, "Admin login failed: " + login.status);
  const { accessToken, refreshToken } = login.data;
  assert(accessToken && refreshToken);
  // These fixtures belong only to the disposable generated test database.
  assert.equal((await request("/auth/login","POST",{email:"viewer@example.com",password:"password",realm:"admin"})).status,401);
  const appRequire=createRequire(join(cwd,"apps/api/package.json"));
  const rootRequire=createRequire(join(cwd,"package.json"));
  const env=appRequire("dotenv").parse(await (await import("node:fs/promises")).readFile(join(cwd,"apps/api/.env")));
  const {PrismaClient}=rootRequire("@prisma/client");
  const db=new PrismaClient({datasourceUrl:process.env.DATABASE_URL||env.DATABASE_URL});
  const viewerEmail="audit-"+randomBytes(8).toString("hex")+"@example.test";
  const viewerPassword=randomBytes(24).toString("base64url");
  try {
    assert.equal(await db.user.count({where:{email:{in:["viewer@example.com","shopper@example.com"]}}}),0,"Legacy demo accounts must not exist on fresh install");
    const suffix="policy-"+randomBytes(8).toString("hex");
    const reserved=[];
    let ordinary;
    try {
      for(const [index,prefix] of ["ai.","aI.","Ai.","AI."].entries())reserved.push(await db.setting.create({data:{key:prefix+suffix+"-"+index,group:"test",type:"json",value:{fixture:true}}}));
      ordinary=await db.setting.create({data:{key:"public."+suffix,group:"test",type:"json",value:{name:"ok",apiKey:"fixture",nested:[{passwordHash:"fixture",count:1}]}}});
      const list=await request("/admin/resources/settings?search="+suffix+"&limit=1","GET",undefined,accessToken);
      assert(list.ok && list.data.meta.total===1 && list.data.data.length===1,"Reserved settings leaked into count or page");
      assert.equal(list.data.data[0].id,ordinary.id);
      assert.deepEqual(list.data.data[0].value,{name:"ok",nested:[{count:1}]});
      const detail=await request("/admin/resources/settings/"+ordinary.id,"GET",undefined,accessToken);
      assert(detail.ok);assert.deepEqual(detail.data.value,{name:"ok",nested:[{count:1}]});
      const denied=await request("/admin/resources/settings/"+ordinary.id,"PATCH",{value:{name:"ok",nested:[{count:1}]}},accessToken);
      assert.equal(denied.status,403);assert.equal(denied.data.code,"JSON_REDACTED_WRITE_DENIED");
      assert((await request("/admin/resources/settings/"+ordinary.id,"PATCH",{group:"changed"},accessToken)).ok);
      assert.equal((await db.setting.findUniqueOrThrow({where:{id:ordinary.id}})).value.apiKey,"fixture");
      for(const row of reserved){
        assert.equal((await request("/admin/resources/settings/"+row.id,"GET",undefined,accessToken)).status,404);
        assert.equal((await request("/admin/resources/settings/"+row.id,"PATCH",{value:"changed"},accessToken)).status,404);
      }
      const gql=await request("/graphql","POST",{query:"query($search: String){adminResourceList(name: \"settings\", search: $search, limit: 1)}",variables:{search:suffix}},accessToken);
      assert(!gql.data?.errors && gql.data?.data?.adminResourceList?.meta?.total===1,"GraphQL settings scope failed; HTTP "+gql.status+"; codes "+JSON.stringify(gql.data?.errors?.map(e=>e.extensions?.code??"UNKNOWN")??[]));
      assert.deepEqual(gql.data.data.adminResourceList.data[0].value,{name:"ok",nested:[{count:1}]});
    } finally {
      await db.setting.deleteMany({where:{id:{in:[...reserved.map(row=>row.id),...(ordinary?[ordinary.id]:[])]}}});
    }
    const role=await db.role.findUniqueOrThrow({where:{name_realm:{name:"viewer",realm:"admin"}}});
    await db.user.create({data:{email:viewerEmail,passwordHash:await appRequire("bcryptjs").hash(viewerPassword,12),roles:{create:{roleId:role.id}}}});
  } finally {await db.$disconnect();}
  const viewer=await request("/auth/login","POST",{email:viewerEmail,password:viewerPassword,realm:"admin"});
  assert(viewer.ok);
  const viewerToken=viewer.data.accessToken;
  assert((await request("/admin/resources/posts","GET",undefined,viewerToken)).ok);
  for(const [path,method,body] of [
    ["/admin/plugins","POST",{package:"audit-regression-placeholder"}],
    ["/admin/resources/posts","POST",{title:"denied",slug:"denied"}],
    ["/admin/resources/posts/bulk","POST",{action:"delete",ids:["nonexistent"]}],
    ["/admin/resources/files/upload","POST",{filename:"denied.txt",mimeType:"text/plain",contentBase64:"aGk="}],
    ["/admin/ai/config","PUT",{baseUrl:"https://example.test"}],
    ["/admin/resources/orders/nonexistent/refund","POST",{}]
  ]) assert.equal((await request(path,method,body,viewerToken)).status,403,path);
  assert.equal((await request("/admin/resources/files/upload","POST",{filename:"denied.txt",mimeType:"text/plain",contentBase64:"aGk=",targetPath:"audit-proof.txt"},accessToken)).status,400);
  assert.equal((await request("/admin/resources/posts","POST",{title:"unknown",slug:"unknown",unknownField:true},accessToken)).status,400);
  assert.equal((await request("/admin/resources/posts?page=abc","GET",undefined,accessToken)).status,400);
  const reset=await request("/auth/password/forgot","POST",{email:viewerEmail});
  assert(reset.ok && !("token" in reset.data) && !("resetToken" in reset.data));
  assert.equal((await request("/store/session","GET",undefined,accessToken)).data.code,"AUTH_REALM_MISMATCH");
  const pub=await request("/auth/login","POST",{email,password,realm:"public"});
  assert(pub.ok);
  assert.equal((await request("/admin/resources/posts","GET",undefined,pub.data.accessToken)).data.code,"AUTH_REALM_MISMATCH");
  assert.equal((await request("/store/checkout","POST",{})).status,401);
  assert.equal((await request("/store/orders/nonexistent/status")).status,401);
  assert.equal((await request("/store/checkout","POST",{idempotencyKey:"audit-invalid-price",items:[{productId:"nonexistent",quantity:1,price:1}]},pub.data.accessToken)).status,400);
  assert.equal((await request("/store/webhook/mock","POST",{})).status,400);
  const forged=await fetch(api+"/store/webhook/stripe",{method:"POST",headers:{"content-type":"application/json","stripe-signature":"forged"},body:"{}"});
  assert.equal(forged.status,400);
  const introspection=await request("/graphql","POST",{query:"{ __schema { queryType { name } } }"},accessToken);
  assert(Array.isArray(introspection.data?.errors)&&!introspection.data?.data?.__schema,"Production introspection exposed");
  assert.equal((await fetch(api+"/api/docs")).status,404);
  console.log("Audit regression: role/realm, legacy accounts, upload, payment, reset, GraphQL and Swagger checks passed");

  assert((await request("/admin/resources/posts", "GET", undefined, accessToken)).ok);
  for(const query of ["page=0x10","page=1000002&limit=1","search="+ "x".repeat(257),"search=a&search=b","filter%5Bstatus%5D%5Bin%5D=a,,b","filter%5Bstatus%5D%5Bbogus%5D=a","sort=title:sideways"]) {
    const invalid=await request("/admin/resources/posts?"+query,"GET",undefined,accessToken);
    assert.equal(invalid.status,400,"Invalid query must be rejected");
  }
  const invalidGql=await request("/graphql","POST",{query:"query($filter: JSON){adminResourceList(name: \"posts\", filter: $filter)}",variables:{filter:{status:{in:[]}}}},accessToken);
  assert(invalidGql.data?.errors?.length&&!invalidGql.data?.data?.adminResourceList,"Invalid GraphQL filter must be rejected");
  const validGql=await request("/graphql","POST",{query:"query($filter: JSON){adminResourceList(name: \"posts\", filter: $filter)}",variables:{filter:{status:{in:["draft","published"]}}}},accessToken);
  assert(!validGql.data?.errors&&Array.isArray(validGql.data?.data?.adminResourceList?.data),"Valid GraphQL in filter failed");
  const slug = "release-smoke-" + Date.now();
  const post = await request("/admin/resources/posts", "POST", { title: "Release smoke", slug, status: "draft" }, accessToken);
  assert(post.ok, "Create failed: " + post.status);
  const id = post.data.id ?? post.data.data?.id ?? post.data.record?.id;
  assert(id, "Create response has no ID");
  assert((await request("/admin/resources/posts/" + id, "PATCH", { title: "Updated" }, accessToken)).ok);
  assert((await request("/admin/resources/posts/" + id, "DELETE", undefined, accessToken)).ok);
  const uploaded = await request("/admin/resources/files/upload","POST",{filename:"smoke.txt",mimeType:"text/plain",contentBase64:Buffer.from("storage smoke").toString("base64")},accessToken);
  assert(uploaded.ok,"Upload failed: "+uploaded.status);
  for (const invalid of [
    {filename:"mismatch.pdf",mimeType:"text/plain",contentBase64:"aGk="},
    {filename:"invalid.txt",mimeType:"text/plain",contentBase64:"aGl="},
    {filename:"../invalid.txt",mimeType:"text/plain",contentBase64:"aGk="}
  ]) assert.equal((await request("/admin/resources/files/upload","POST",invalid,accessToken)).status,400);
  const fileId=uploaded.data.id;
  assert(fileId);
  const downloaded=await fetch(api+"/admin/resources/files/"+fileId+"/download",{headers:{authorization:"Bearer "+accessToken}});
  assert(downloaded.ok && await downloaded.text()==="storage smoke","Private file roundtrip failed");
  assert.equal(downloaded.headers.get("cache-control"),"no-store");
  assert.match(downloaded.headers.get("content-disposition") || "",/^attachment;/i);
  assert.equal((await fetch(api+"/admin/resources/files/"+fileId+"/download")).status,401);
  assert((await request("/admin/resources/files/"+fileId,"DELETE",undefined,accessToken)).ok);
  const token=await request("/admin/resources/api-tokens","POST",{name:"smoke",scopes:["posts.read"]},accessToken);
  assert(token.ok && token.data.plainToken,"API key issuance failed");
  const key=token.data.plainToken;
  assert((await request("/admin/resources/posts","GET",undefined,key)).ok);
  assert(!(await request("/admin/resources/users","GET",undefined,key)).ok);
  assert(!(await request("/admin/resources/posts","POST",{title:"denied"},key)).ok);
  assert((await request("/admin/resources/api-tokens/"+token.data.id+"/actions/revoke","POST",{},accessToken)).ok);
  assert(!(await request("/admin/resources/posts","GET",undefined,key)).ok);
  const rotated = await request("/auth/refresh", "POST", { refreshToken, realm: "admin" });
  assert(rotated.ok, "Refresh failed: " + rotated.status);
  assert.notEqual(rotated.data.refreshToken, refreshToken);
  assert.equal((await request("/auth/refresh", "POST", { refreshToken, realm: "admin" })).status, 401);
  assert.equal((await request("/auth/me", "GET", undefined, rotated.data.accessToken)).status, 401);
  browser = await chromium.launch({ headless: true });
  // An explicit context supports multiple tabs sharing the same session cookies.
  const context = await browser.newContext({viewport:{width:1440,height:900}});
  const page = await context.newPage();
  await page.goto(admin + "/login");
  await page.screenshot({path:join(out,"login-desktop.png"),fullPage:true});
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(url => !url.pathname.startsWith("/login"), { timeout: 30000 });
  const cookies = (await page.context().cookies()).filter(c => ["oajs_at", "oajs_rt"].includes(c.name));
  assert.equal(cookies.length, 2);
  assert(cookies.every(c => c.httpOnly && c.secure && c.sameSite === "Lax" && c.path === "/" && c.domain === "localhost"));
  assert(!(await page.evaluate(() => document.cookie)).includes("oajs_rt="));
  assert(!(await page.evaluate(() => document.cookie)).includes("oajs_at="));
  const bffResources=await page.request.get(admin + "/api/backend/admin/resources");
  assert(bffResources.ok());
  assert.equal(bffResources.headers()["cache-control"],"no-store");
  assert(bffResources.headers()["content-security-policy"].includes("sandbox"));
  assert.equal((await page.request.get(admin + "/api/backend/store/products")).status(),404);
  assert.equal((await page.request.post(admin + "/api/backend/admin/resources/posts", { headers: { origin: "https://untrusted.example" }, data: {} })).status(), 403);
  // Both tabs share cookies. Use a correctly signed expired JWT, not an invalid signature.
  const second=await context.newPage();
  await second.goto(admin+"/resources/posts");
  await second.getByText("No records found",{exact:true}).waitFor();
  await Promise.all([page.waitForLoadState("networkidle"),second.waitForLoadState("networkidle")]);
  const oldAccess=(await page.context().cookies()).find(c=>c.name==="oajs_at");
  assert(oldAccess);
  const {JwtService}=appRequire("@nestjs/jwt");
  const jwt=new JwtService({secret:process.env.JWT_SECRET||env.JWT_SECRET});
  const claims=jwt.decode(oldAccess.value);
  assert(claims.sub&&claims.sid&&claims.realm==="admin");
  const expired=jwt.sign({sub:claims.sub,sid:claims.sid,realm:claims.realm},{expiresIn:-60});
  assert.equal((await request("/auth/me","GET",undefined,expired)).status,401);
  const refreshResponses=[];
  const onResponse=response=>{if(new URL(response.url()).pathname==="/api/auth/refresh")refreshResponses.push(response.status());};
  page.context().on("response",onResponse);
  await page.context().addCookies([{...oldAccess,value:expired,expires:Math.floor(Date.now()/1000)+600}]);
  await Promise.all([page.goto(admin+"/resources/posts"),second.reload()]);
  await Promise.all([page.getByText("No records found",{exact:true}).waitFor(),second.getByText("No records found",{exact:true}).waitFor()]);
  assert.equal(refreshResponses.filter(s=>s===200).length,1,"Expected one successful rotation across tabs");
  assert(!refreshResponses.includes(401),"Concurrent tabs replayed the token");
  assert((await page.request.get(admin+"/api/backend/auth/me")).ok());
  page.context().off("response",onResponse);
  await second.close();
  await page.goto(admin+"/dashboard");
  await page.screenshot({ path: join(out, "admin.png"), fullPage: true });
  await page.goto(admin + "/resources/posts");
  await page.getByRole("heading",{name:"Posts",exact:true}).waitFor({state:"visible"});
  await page.getByText("No records found",{exact:true}).waitFor({state:"visible"});
  await page.screenshot({path:join(out,"resources-desktop.png"),fullPage:true});
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:join(out,"resources-mobile.png"),fullPage:true});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth + 1),"Mobile page overflows");

  // M3-01: use the same installed app/browser and disposable database, not mocks.
  // The only injected network failure is a single list GET; subsequent retry is real.
  const fixturePrefix = "m3-" + randomBytes(8).toString("hex");
  const categoryA = fixturePrefix + "-a";
  const categoryB = fixturePrefix + "-b";
  const title = fixturePrefix + "-created";
  const changedTitle = fixturePrefix + "-edited";
  const fixtureDb = new PrismaClient({datasourceUrl:process.env.DATABASE_URL||env.DATABASE_URL});
  let viewerContext;
  async function visible(locator) { await locator.waitFor({state:"visible",timeout:15000}); }
  async function absent(locator) { await locator.waitFor({state:"hidden",timeout:15000}); }
  async function capture(name) {
    await page.screenshot({path:join(out,name),fullPage:true,animations:"disabled",timeout:15000});
  }
  async function noOverflow(label) {
    assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1),label+" overflows the mobile viewport");
  }
  async function waitForList(text) { await visible(page.getByText(text,{exact:true})); }
  async function confirmOnce(button, acceptDialog) {
    let seen = false;
    const listener = async dialog => {
      seen = dialog.type() === "confirm";
      if (acceptDialog && seen) await dialog.accept(); else await dialog.dismiss();
    };
    page.once("dialog",listener);
    try { await button.click(); assert(seen,"Expected a native confirmation"); } finally { page.off("dialog",listener); }
  }
  try {
    // Existing seed is deliberately empty: never normalize or reorder someone else's categories.
    assert.equal(await fixtureDb.category.count(),0,"M3 requires an empty disposable category table");
    assert.equal(await fixtureDb.post.count(),0,"M3 requires an empty disposable post table");
    const first = await fixtureDb.category.create({data:{name:categoryA,slug:categoryA,order:0}});
    const secondCategory = await fixtureDb.category.create({data:{name:categoryB,slug:categoryB,order:1}});
    await page.setViewportSize({width:1440,height:900});
    await page.goto(admin+"/resources/posts/create");
    await visible(page.getByRole("heading",{name:"Create Posts"}));
    const titleInput=page.getByLabel("Title",{exact:false});
    await page.getByRole("button",{name:"Save changes"}).click();
    await visible(page.getByText("Required",{exact:true}));
    assert(await titleInput.evaluate(el=>el===document.activeElement),"Required field did not receive focus");
    await titleInput.fill(title);
    await page.getByLabel("Slug",{exact:true}).fill(title);
    await page.getByLabel("Status",{exact:true}).selectOption("draft");
    await page.getByLabel("Category",{exact:true}).click();
    await page.getByRole("searchbox",{name:"Search Category"}).fill(categoryA);
    await visible(page.getByRole("button",{name:categoryA,exact:true}));
    await page.getByRole("button",{name:categoryA,exact:true}).click();
    assert(await page.getByLabel("Category",{exact:true}).evaluate(el=>el===document.activeElement),"Relation focus was not restored");
    await capture("m3-create-desktop.png");
    await page.setViewportSize({width:390,height:844});
    await noOverflow("Create form");
    await capture("m3-create-mobile.png");
    await page.getByRole("button",{name:"Save changes"}).click();
    await page.waitForURL(url=>/^\/resources\/posts\/[^/]+$/.test(url.pathname)&&!url.pathname.endsWith("/create"));
    await visible(page.getByRole("heading",{name:title,exact:true}));
    const created = await fixtureDb.post.findUniqueOrThrow({where:{slug:title}});
    assert.equal(created.categoryId,first.id);
    assert.equal(created.status,"draft");
    await capture("m3-detail-mobile.png");
    await noOverflow("Detail");
    await page.setViewportSize({width:1440,height:900});
    await capture("m3-detail-desktop.png");
    await page.getByRole("link",{name:"Edit",exact:true}).click();
    await visible(page.getByRole("heading",{name:"Edit Posts"}));
    await page.getByLabel("Content",{exact:true}).fill("Synthetic browser QA content");
    await page.getByRole("button",{name:"Save changes"}).click();
    await page.waitForURL(url=>url.pathname==="/resources/posts/"+created.id);
    await visible(page.getByText("Synthetic browser QA content",{exact:true}));
    assert.equal((await fixtureDb.post.findUniqueOrThrow({where:{id:created.id}})).content,"Synthetic browser QA content");

    // 21 synthetic posts yield two pages without changing server limits.
    const viewerOwner = await fixtureDb.user.findUniqueOrThrow({where:{email:viewerEmail}});
    await fixtureDb.post.createMany({data:Array.from({length:21},(_,i)=>({
      title:fixturePrefix+"-row-"+String(i).padStart(2,"0"),
      slug:fixturePrefix+"-row-"+String(i).padStart(2,"0"),
      status:i%2===0?"draft":"published",
      categoryId:secondCategory.id, authorId:viewerOwner.id
    }))});
    await page.goto(admin+"/resources/posts");
    await waitForList("1–20 of 22 records · Page 1 of 2");
    await page.getByRole("button",{name:"Next page"}).click();
    await waitForList("21–22 of 22 records · Page 2 of 2");
    await page.getByLabel("Rows per page").selectOption("50");
    await waitForList("1–22 of 22 records · Page 1 of 1");
    const sortButton=page.getByRole("button",{name:"Sort by Title"});
    await sortButton.focus();
    await sortButton.press("Enter");
    await page.waitForFunction(()=>document.querySelector("th[aria-sort=ascending]")?.textContent?.includes("Title"));
    await waitForList("1–22 of 22 records · Page 1 of 1");
    await page.waitForFunction(name=>document.querySelector("table tbody tr:first-child")?.textContent?.includes(name),title,{timeout:15000});
    await page.getByRole("button",{name:"Filters",exact:true}).click();
    await page.getByLabel("Filter field").selectOption("status");
    await page.getByLabel("Filter value").selectOption("published");
    await page.getByRole("button",{name:"Apply filter"}).click();
    await waitForList("1–10 of 10 records · Page 1 of 1");
    await capture("m3-filtered-desktop.png");
    await page.getByRole("button",{name:"Clear filters"}).click();
    await waitForList("1–22 of 22 records · Page 1 of 1");

    const search=page.getByRole("searchbox",{name:"Search records"});
    await search.fill(title);
    await waitForList("1–1 of 1 records · Page 1 of 1");
    const editorTrigger=page.getByRole("button",{name:"Edit title for "+created.id,exact:true});
    await editorTrigger.click();
    await page.getByLabel("Edit title",{exact:true}).fill(changedTitle);
    await page.getByLabel("Edit title",{exact:true}).press("Escape");
    await visible(editorTrigger);
    assert.equal((await fixtureDb.post.findUniqueOrThrow({where:{id:created.id}})).title,title);
    assert(await editorTrigger.evaluate(el=>el===document.activeElement),"Inline cancel did not restore focus");
    await editorTrigger.click();
    await page.getByLabel("Edit title",{exact:true}).fill(changedTitle);
    await search.click();
    assert.equal((await fixtureDb.post.findUniqueOrThrow({where:{id:created.id}})).title,title,"Blur wrote an unsaved value");
    await page.getByLabel("Edit title",{exact:true}).press("Enter");
    await visible(page.getByText("No records found",{exact:true}));
    assert.equal((await fixtureDb.post.findUniqueOrThrow({where:{id:created.id}})).title,changedTitle);
    await search.fill(changedTitle);
    await waitForList("1–1 of 1 records · Page 1 of 1");

    // Only fail one read; no mutation interception and no fake successful responses.
    let injected=0;
    const listPattern=/\/api\/backend\/admin\/resources\/posts\?/;
    const failRead=async route=>{
      if(route.request().method()==="GET" && injected===0){injected++;await route.abort("failed");}
      else await route.continue();
    };
    await page.route(listPattern,failRead);
    try {
      await page.getByRole("button",{name:"Refresh records"}).click();
      await visible(page.getByRole("button",{name:"Retry",exact:true}));
      assert.equal(injected,1);
    } finally { await page.unroute(listPattern,failRead); }
    await page.getByRole("button",{name:"Retry",exact:true}).click();
    await waitForList("1–1 of 1 records · Page 1 of 1");
    await page.getByLabel("Select all on this page").check();
    await confirmOnce(page.getByRole("button",{name:"Publish",exact:true}),true);
    await waitForList("1 succeeded, 0 failed");
    assert.equal((await fixtureDb.post.findUniqueOrThrow({where:{id:created.id}})).status,"published");
    await waitForList("1–1 of 1 records · Page 1 of 1");
    await page.getByLabel("Select all on this page").check();
    await confirmOnce(page.getByRole("button",{name:"Delete",exact:true}),false);
    assert(await fixtureDb.post.findUnique({where:{id:created.id}}),"Canceled delete removed the record");
    await confirmOnce(page.getByRole("button",{name:"Delete",exact:true}),true);
    await visible(page.getByText("No records found",{exact:true}));
    assert.equal(await fixtureDb.post.findUnique({where:{id:created.id}}),null);

    await page.goto(admin+"/resources/categories");
    await visible(page.getByRole("button",{name:"Move "+secondCategory.id+" up"}));
    await page.getByRole("button",{name:"Move "+secondCategory.id+" up"}).press("Enter");
    await visible(page.getByText("Record order updated.",{exact:true}));
    await page.waitForFunction(name=>document.querySelector("table tbody tr:first-child")?.textContent?.includes(name),categoryB,{timeout:15000});
    assert.equal((await fixtureDb.category.findUniqueOrThrow({where:{id:secondCategory.id}})).order,0);
    assert.equal((await fixtureDb.category.findUniqueOrThrow({where:{id:first.id}})).order,1);

    await page.goto(admin+"/resources/posts");
    await waitForList("1–20 of 21 records · Page 1 of 2");
    await capture("m3-table-desktop.png");
    await page.setViewportSize({width:390,height:844});
    await noOverflow("Populated table");
    await capture("m3-table-mobile.png");

    // M3-02 shell: use actual native browser modal focus, not a DOM mock.
    const menu=page.getByRole("button",{name:"Open navigation"});
    await menu.click();
    const navigation=page.getByRole("dialog",{name:"Workspace navigation"});
    await visible(navigation);
    assert(await navigation.getByRole("button",{name:"Close navigation"}).evaluate(el=>el===document.activeElement));
    await capture("m3-shell-navigation-mobile.png");
    await page.keyboard.press("Escape");
    await absent(navigation);
    assert(await menu.evaluate(el=>el===document.activeElement),"Mobile navigation focus not restored");
    await page.setViewportSize({width:1440,height:900});
    const commandTrigger=page.getByRole("button",{name:"Search resources",exact:true});
    await commandTrigger.click();
    const command=page.getByRole("dialog",{name:"Search workspace"});
    const commandInput=command.getByRole("searchbox",{name:"Search resources"});
    await visible(commandInput);
    assert(await commandInput.evaluate(el=>el===document.activeElement));
    const target=fixturePrefix+"-row-01";
    await commandInput.fill(target);
    const hit=command.getByRole("link",{name:new RegExp(target)});
    await visible(hit);
    await capture("m3-shell-command-desktop.png");
    await page.keyboard.press("Escape");
    await absent(command);
    assert(await commandTrigger.evaluate(el=>el===document.activeElement),"Search focus not restored");
    await commandTrigger.click();
    await commandInput.fill(target);
    await visible(hit);
    await hit.click();
    await visible(page.getByRole("heading",{name:target,exact:true}));

    // A distinct browser context uses a real read-only login, not injected permissions.
    viewerContext=await browser.newContext({viewport:{width:390,height:844}});
    const viewerPage=await viewerContext.newPage();
    await viewerPage.goto(admin+"/login");
    await viewerPage.locator('input[type="email"]').fill(viewerEmail);
    await viewerPage.locator('input[type="password"]').fill(viewerPassword);
    await viewerPage.locator('button[type="submit"]').click();
    await viewerPage.waitForURL(url=>!url.pathname.startsWith("/login"),{timeout:30000});
    await viewerPage.goto(admin+"/resources/posts");
    await visible(viewerPage.getByRole("heading",{name:"Posts",exact:true}));
    await visible(viewerPage.getByRole("region",{name:"Posts",exact:true}));
    await viewerPage.waitForFunction(email=>document.querySelector('a[aria-label="Account"]')?.getAttribute("title")===email,viewerEmail,{timeout:15000});
    await visible(viewerPage.getByText("1–20 of 21 records · Page 1 of 2",{exact:true}));
    await absent(viewerPage.getByRole("link",{name:"Create Posts"}));
    await absent(viewerPage.getByRole("checkbox",{name:"Select all on this page"}));
    await viewerPage.goto(admin+"/resources/posts/create");
    await visible(viewerPage.getByText("You do not have permission to create this resource.",{exact:true}));
    await absent(viewerPage.getByRole("button",{name:"Save changes"}));
    await viewerPage.goto(admin+"/resources/posts/"+encodeURIComponent((await fixtureDb.post.findFirstOrThrow({where:{slug:{startsWith:fixturePrefix+"-row-"}}})).id)+"/edit");
    await visible(viewerPage.getByText("You do not have permission to edit this resource.",{exact:true}));
    await absent(viewerPage.getByRole("button",{name:"Save changes"}));
    console.log("M3 installed browser journey: form/relation, inline save/cancel, paging/filter, retry, bulk and reorder, viewer grants and mobile geometry passed");
  } finally {
    try { if(viewerContext) await viewerContext.close(); }
    finally { try { await fixtureDb.post.deleteMany({where:{slug:{startsWith:fixturePrefix+"-"}}}); await fixtureDb.category.deleteMany({where:{slug:{in:[categoryA,categoryB]}}}); }
    finally { await fixtureDb.$disconnect(); } }
  }

  // Stop page activity before deliberately removing only the access cookie.
  await page.goto("about:blank");
  const finalCookies = await context.cookies(admin);
  const finalAt = finalCookies.find(c => c.name === "oajs_at");
  const finalRt = finalCookies.find(c => c.name === "oajs_rt");
  assert(finalAt && finalRt);
  await context.clearCookies({name:"oajs_at"});
  assert(!(await context.cookies(admin)).some(c=>c.name==="oajs_at"));
  assert((await context.request.post(admin + "/api/auth/logout", { headers: { origin: admin } })).ok());
  assert(!(await context.cookies(admin)).some(c=>["oajs_at","oajs_rt"].includes(c.name)));
  assert.equal((await context.request.get(admin + "/api/backend/admin/resources")).status(), 401);
  // Browser cleanup alone is insufficient: the actual server family is revoked.
  assert.equal((await request("/auth/me","GET",undefined,finalAt.value)).status,401);
  assert.equal((await request("/auth/refresh","POST",{refreshToken:finalRt.value,realm:"admin"})).status,401);
  console.log("Installed tarball: HTTP CRUD, refresh replay, browser secure cookies, CSRF, refresh-only logout and revocation passed");
} finally {
  if (browser) await browser.close();
  try { process.kill(-child.pid, "SIGTERM"); } catch {}
  await log.close();
}
