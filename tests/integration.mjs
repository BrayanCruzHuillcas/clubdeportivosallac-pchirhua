import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { DatabaseSync } from "node:sqlite";
import worker from "../dist/server/index.js";
const sqlite=new DatabaseSync(":memory:");
for(const file of fs.readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())sqlite.exec(fs.readFileSync("drizzle/"+file,"utf8").replaceAll("--> statement-breakpoint",""));
const wrap=(sql,params=[])=>({bind(...p){return wrap(sql,p)},async all(){return {results:sqlite.prepare(sql).all(...params)}},async first(){return sqlite.prepare(sql).get(...params)||null},async run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...params).changes)}}}});
let failCapture=false;const bucket=new Map(),env={DB:{prepare:sql=>wrap(sql),async batch(q){sqlite.exec("BEGIN");try{const r=[];for(const x of q)r.push(await x.run());sqlite.exec("COMMIT");return r}catch(e){sqlite.exec("ROLLBACK");throw e}}},BUCKET:{async put(k,v){if(failCapture&&k.startsWith("backup/"))throw Error("Test R2 outage");bucket.set(k,v)},async get(k){return bucket.has(k)?{body:bucket.get(k)}:null},async list(opts={}){return {objects:[...bucket].filter(([key])=>key.startsWith(opts.prefix||"")).map(([key,v])=>({key,uploaded:new Date(),size:v.length})),truncated:false}}}};
const owner={id:"owner123",email:"owner@test.example"},editor={id:"editor123",email:"editor@test.example"};
const cookies=new Map();
async function req(path,method="GET",body,who,origin="https://test.example"){let headers={"User-Agent":"Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36"};if(who){headers["oai-authenticated-user-id"]=who.id;headers["oai-authenticated-user-email"]=who.email;if(cookies.has(who.id))headers.Cookie=cookies.get(who.id);}if(method!=="GET"){headers.Origin=origin;headers["Content-Type"]="application/json";}const response=await worker.fetch(new Request("https://test.example"+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})}),env);if(who&&response.headers.has("Set-Cookie"))cookies.set(who.id,response.headers.get("Set-Cookie").split(";")[0]);return response;}
const assertStatus=async(p,s)=>{let r=await p;assert.equal(r.status,s,await r.clone().text());return r;};
await assertStatus(req("/"),200);
const appManifest=await (await assertStatus(req("/manifest.webmanifest"),200)).json();assert.equal(appManifest.short_name,"CD Sallac");assert.equal(appManifest.display,"standalone");assert.equal(appManifest.icons.length,2);
const dal=await (await assertStatus(req("/.well-known/assetlinks.json"),200)).json();assert.equal(dal[0].target.package_name,"pe.clubdeportivosallac.pchirhua");assert.match(dal[0].target.sha256_cert_fingerprints[0],/^([A-F0-9]{2}:){31}[A-F0-9]{2}$/);
await assertStatus(req("/icons/club-192.png"),200);await assertStatus(req("/icons/club-512.png"),200);
const apk=await assertStatus(req("/descargar-app"),302);assert(apk.headers.get("Location").endsWith("/android/release/CD-Sallac.apk"));
const front=await (await req("/app.js")).text();
assert(front.includes('<a class="nav-item" href="/descargar-app"'));
assert(front.includes('$("nav").innerHTML=h+apkLink();'));
assert.equal((front.match(/href="\/descargar-app"/g)||[]).length,1);
assert(!front.slice(front.indexOf("function dashboard()"),front.indexOf("function locked(")).includes("apkLink("));
// Mobile file providers sometimes report an empty or octet-stream MIME; detect bytes.
const encoderSource=front.slice(front.indexOf("async function encodeAttachment("),front.indexOf('$("recordForm").addEventListener("submit"'));
const mobileEncode=vm.runInNewContext(encoderSource+"\nencodeAttachment",{Uint8Array,btoa});
const mobilePng=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Xfp0AAAAASUVORK5CYII=","base64");
const mobileFile=await mobileEncode(new File([mobilePng],"foto.png",{type:""}));
assert.equal(mobileFile.mime,"image/png");assert.equal(mobileFile.base64,mobilePng.toString("base64"));
await assert.rejects(mobileEncode(new File(["not an image"],"foto.heic",{type:"image/heic"})),/Formato no compatible/);
await assert.rejects(mobileEncode(new File([new Uint8Array(5000001)],"grande.jpg")),/supera 5 MB/);


await assertStatus(req("/api/data"),200);
await assertStatus(req("/api/excel?scope=private"),403);
await assertStatus(req("/api/activate","POST",{code:"wrong"},owner),503);
env.ADMIN_BOOTSTRAP_HASH="0".repeat(64);
await assertStatus(req("/api/activate","POST",{code:"wrong"},owner),403);
const key=process.env.TEST_BOOTSTRAP;
if(key){env.ADMIN_BOOTSTRAP_HASH=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(key))).toString("hex");await assertStatus(req("/api/activate","POST",{code:key},owner),200);}
else sqlite.prepare("INSERT INTO club_admin VALUES(1,?,?,?)").run(owner.id,owner.email,new Date().toISOString());
await assertStatus(req("/api/activate","POST",{code:key},editor),409);
const txn={fecha:"2026-12-29",tipo:"Ingreso",responsable:"Persona de prueba",concepto:"Prueba",categoria:"Aporte",monto:"10.10",cantidad:"3"};
await assertStatus(req("/api/records/fin","POST",txn),403);
const privatePass="Test-only long passphrase 68";
await assertStatus(req("/api/records/fin","POST",txn,owner),403);
await assertStatus(req("/api/excel?scope=private","GET",undefined,owner),403);
await assertStatus(req("/api/grants","POST",{email:editor.email,modules:["fin"]},owner),403);
await assertStatus(req("/api/security/enroll","POST",{password:privatePass}),403);
await assertStatus(req("/api/security/enroll","POST",{password:"short"},owner),400);
const sec=await assertStatus(req("/api/security/enroll","POST",{password:privatePass},owner),200);
assert.match(sec.headers.get("Set-Cookie"),/__Host-sallac_private=.*HttpOnly; SameSite=Strict; Max-Age=900; Secure/);
assert.equal((await(await req("/api/me","GET",undefined,owner)).json()).admin,true);
await assertStatus(req("/api/security/enroll","POST",{password:privatePass},owner),409);
await assertStatus(req("/api/records/fin","POST",txn,owner,"https://evil.example"),403);
await assertStatus(req("/api/records/fin","POST",{...txn,monto:"-2"},owner),400);
await assertStatus(req("/api/records/fin","POST",txn,owner),200);
await assertStatus(req("/api/records/players","POST",{nombre:"Jugador de prueba",numero:3,posicion:"Defensa",estado:"Activo",dni:"12345678",telefono:"999999999"},owner),200);
let pub=await(await req("/api/data")).json();
assert.equal(pub.summary.ingresos,3030);assert.equal(pub.rows.find(r=>r.module==="players").data.dni,undefined);
let admin=await(await req("/api/data","GET",undefined,owner)).json();
assert.equal(admin.rows.find(r=>r.module==="players").data.dni,"12345678");
const player=admin.rows.find(r=>r.module==="players");
// Seed historical loans and funds directly, as if saved before the module retirement.
const legacyLoan={fecha:"2026-12-29",jugador:player.id,concepto:"Historical loan",monto:4000,abonado:1000,pendiente:3000,estado:"Pendiente"};
const legacyFund={fecha:"2026-12-29",tipo:"Ingreso",concepto:"Historical fund",categoria:"Fondo recibido",monto:25000,archivo:{key:"docs/11111111-1111-4111-8111-111111111111",mime:"application/pdf",ext:"pdf"}};
const insertLegacy=sqlite.prepare("INSERT INTO records(id,module,data,archived,created_at,updated_at) VALUES(?,?,?,?,?,?)");
insertLegacy.run("historical-loan","loans",JSON.stringify(legacyLoan),0,new Date().toISOString(),new Date().toISOString());
insertLegacy.run("historical-fund","fondo",JSON.stringify(legacyFund),0,new Date().toISOString(),new Date().toISOString());
insertLegacy.run("historical-archived-loan","loans",JSON.stringify(legacyLoan),1,new Date().toISOString(),new Date().toISOString());
bucket.set("docs/11111111-1111-4111-8111-111111111111",Buffer.from("%PDF-1.7\nHistoric receipt"));
for(const m of ["loans","fondo"]){
 await assertStatus(req("/api/records/"+m,"POST",{},owner),404);
 await assertStatus(req("/api/records/"+m+"/historical-"+(m==="loans"?"loan":"fund"),"PUT",{version:1},owner),404);
 await assertStatus(req("/api/excel?module="+m),404);
 await assertStatus(req("/api/excel?scope=private&module="+m,"GET",undefined,owner),404);
}
await assertStatus(req("/api/file/historical-fund","GET",undefined,owner),404);
await assertStatus(req("/api/restore","POST",{id:"historical-archived-loan",version:1},owner),409);
assert(!(await(await req("/api/archives","GET",undefined,owner)).json()).some(r=>r.module==="loans"||r.module==="fondo"));
await assertStatus(req("/api/grants","POST",{email:editor.email,modules:["loans","fondo"]},owner),400);
const ac=await(await req("/api/me","GET",undefined,owner)).json();assert(!ac.edit.includes("loans")&&!ac.edit.includes("fondo"));

// Legacy rows must remain recoverable but never accessible in retired modules.
sqlite.prepare("INSERT INTO records(id,module,data,created_at,updated_at) VALUES(?,?,?,?,?)").run("historical-attendance","attendance",JSON.stringify({fecha:"2026-12-29",jugador:player.id,estado:"Presente"}),new Date().toISOString(),new Date().toISOString());
sqlite.prepare("INSERT INTO records(id,module,data,created_at,updated_at) VALUES(?,?,?,?,?)").run("historical-auqui","auqui",JSON.stringify({fecha:"2026-12-29",tipo:"Ingreso",concepto:"Histórico",categoria:"Fondo recibido",monto:1234}),new Date().toISOString(),new Date().toISOString());
await assertStatus(req("/api/records/attendance","POST",{fecha:"2026-12-29",jugador:player.id,estado:"Presente"},owner),404);
await assertStatus(req("/api/records/auqui","POST",{},owner),404);
await assertStatus(req("/api/excel?module=auqui"),404);
const hidden=await(await req("/api/data","GET",undefined,owner)).json();assert(!hidden.rows.some(r=>["attendance","auqui","loans","fondo"].includes(r.module)));assert(!("auqui" in hidden.summary)&&!("fondo" in hidden.summary));

assert.equal((await(await req("/api/data")).json()).rows.some(r=>r.module==="loans"),false);
await assertStatus(req("/api/grants","POST",{email:editor.email,modules:["fin"]},owner),200);
await assertStatus(req("/api/records/fin","POST",txn,editor),403);
await assertStatus(req("/api/security/enroll","POST",{password:privatePass+" editor"},editor),200);
await assertStatus(req("/api/records/fin","POST",txn,editor),200);
await assertStatus(req("/api/excel?module=loans","GET",undefined,editor),404);
await assertStatus(req("/api/excel?module=fin"),200);
await assertStatus(req("/api/records/players","POST",{},editor),403);
const row=(await(await req("/api/data")).json()).rows.find(r=>r.module==="fin");
await assertStatus(req("/api/records/fin/"+row.id,"PUT",{...txn,version:row.version,monto:"12.00"},editor),200);
await assertStatus(req("/api/records/fin/"+row.id,"PUT",{...txn,version:row.version},editor),409);
await assertStatus(req("/api/records/fin/"+row.id,"DELETE",{version:row.version+1},editor),403);
await assertStatus(req("/api/grants","DELETE",{email:editor.email},owner),200);
await assertStatus(req("/api/records/fin","POST",txn,editor),403);
await assertStatus(req("/api/records/fin/"+row.id,"DELETE",{version:row.version+1},owner),200);
await assertStatus(req("/api/backups"),403);
assert((await(await req("/api/backups","GET",undefined,owner)).json()).length>=7);
const archived=(await(await req("/api/archives","GET",undefined,owner)).json())[0];
await assertStatus(req("/api/restore","POST",{id:archived.id,version:archived.version},owner),200);
await assertStatus(req("/api/records/fin/"+row.id,"DELETE",{version:archived.version+1},owner),200);
const pubX=await req("/api/excel"),privX=await req("/api/excel?scope=private","GET",undefined,owner);assert.equal(pubX.status,200);assert.equal(privX.status,200);
const pubBytes=Buffer.from(await pubX.arrayBuffer()),privBytes=Buffer.from(await privX.arrayBuffer());
for(const x of [pubBytes,privBytes]){assert(!x.includes(Buffer.from('name="Prestamos"')));assert(!x.includes(Buffer.from('name="Fondo prestamo"')));assert(!x.includes(Buffer.from("Fondo de préstamo - saldo")));}
fs.writeFileSync("/tmp/sallac-public-test.xlsx",pubBytes);fs.writeFileSync("/tmp/sallac-private-test.xlsx",privBytes);assert(bucket.size>=7);
await assertStatus(req("/api/security/lock","POST",{},owner),200);
await assertStatus(req("/api/archives","GET",undefined,owner),403);
assert.equal((await(await req("/api/data","GET",undefined,owner)).json()).rows.some(r=>r.module==="loans"||r.data.dni),false);
for(let i=0;i<5;i++)await assertStatus(req("/api/security/unlock","POST",{password:"wrong"},owner),403);
await assertStatus(req("/api/security/unlock","POST",{password:privatePass},owner),429);
sqlite.prepare("UPDATE private_credentials SET locked_until=? WHERE user_id=?").run(Date.now()-1,owner.id);
await assertStatus(req("/api/security/unlock","POST",{password:privatePass},owner),200);
await assertStatus(req("/api/security/change","POST",{current:privatePass,password:privatePass+" updated"},owner),200);
sqlite.prepare("UPDATE private_sessions SET expires_at=0 WHERE user_id=?").run(owner.id);
await assertStatus(req("/api/excel?scope=private","GET",undefined,owner),403);
await assertStatus(req("/api/security/unlock","POST",{password:privatePass+" updated"},owner),200);
// Complete backups: verify retired data, archived records, document bytes and atomic outbox retry.
await assertStatus(req("/api/drive-backup/status"),403);
await assertStatus(req("/api/backup-sync/next","POST",{}),403);
const pairing=await (await assertStatus(req("/api/drive-backup/pair","POST",{},owner),200)).json();assert.match(pairing.token,/^[a-f0-9]{64}$/);
const encoded=Buffer.from("%PDF-1.7\nTest document").toString("base64");
await assertStatus(req("/api/records/receipts","POST",{fecha:"2026-12-29",concepto:"Recibo de prueba",monto:"25.00",archivo:{mime:"application/pdf",base64:encoded}},owner),200);
const receiptKey=[...bucket.keys()].find(k=>k.startsWith("docs/")&&k!=="docs/11111111-1111-4111-8111-111111111111");assert(receiptKey);
// Movement from the Android-like client with a real PNG attachment, delivered to backup.
await assertStatus(req("/api/records/fin","POST",{...txn,concepto:"Movimiento móvil con comprobante",archivo:mobileFile},owner),200);
const mobileMovement=(await (await req("/api/data","GET",undefined,owner)).json()).rows.find(r=>r.data.concepto==="Movimiento móvil con comprobante");
assert(mobileMovement?.data.archivo?.key);
const mobileKey=mobileMovement.data.archivo.key;
assert.equal((await (await req("/api/data")).json()).rows.find(r=>r.id===mobileMovement.id).data.archivo,undefined);
await assertStatus(req("/api/file/"+mobileMovement.id),403);
const mobileDownload=await assertStatus(req("/api/file/"+mobileMovement.id,"GET",undefined,owner),200);
assert.equal(mobileDownload.headers.get("Content-Type"),"image/png");
assert.deepEqual(Buffer.from(await mobileDownload.arrayBuffer()),mobilePng);

failCapture=true;
const outage=await(await assertStatus(req("/api/records/fin","POST",{...txn,concepto:"Exact snapshot before retry"},owner),200)).json();assert.equal(outage.backup,"pending");
const pending=sqlite.prepare("SELECT id FROM backup_jobs WHERE status='pending' ORDER BY created_at DESC LIMIT 1").get();assert(pending);
assert(sqlite.prepare("SELECT count(*) AS n FROM backup_rows WHERE job_id=?").get(pending.id).n>0);
failCapture=false;
await assertStatus(req("/api/records/fin","POST",{...txn,concepto:"Later movement"},owner),200);
async function sync(p,method="GET",body,token=pairing.token){return worker.fetch(new Request("https://test.example"+p,{method,headers:{"X-Sallac-Backup-Key":token,"Content-Type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})}),env);}
await assertStatus(sync("/api/backup-sync/next","POST",{},"0".repeat(64)),403);
let jobs=0,sawReceipt=false,sawPending=false,sawLegacy=false,sawMobile=false;
while(jobs<100){
 const j=(await(await assertStatus(sync("/api/backup-sync/next","POST",{}),200)).json()).job;if(!j)break;
 const dbEntry=j.files.find(x=>x.name==="base-de-datos.json");
 assert(dbEntry);const response=await assertStatus(sync("/api/backup-sync/object?id="+j.id+"&key="+encodeURIComponent(dbEntry.key)),200);const data=await response.json();
 assert.equal(data.job_id,j.id);assert(!data.tables.private_credentials.some(x=>"digest" in x||"salt" in x));assert(!("private_sessions" in data.tables));
 if(["historical-auqui","historical-attendance","historical-loan","historical-fund","historical-archived-loan"].every(id=>data.tables.records.some(x=>x.id===id))){
  sawLegacy=true;assert(j.files.some(f=>f.key==="docs/11111111-1111-4111-8111-111111111111"));
  const historicBook=j.files.find(f=>f.name==="tesoreria.xlsx");const bytes=Buffer.from(await (await assertStatus(sync("/api/backup-sync/object?id="+j.id+"&key="+encodeURIComponent(historicBook.key)),200)).arrayBuffer());
  assert(bytes.includes(Buffer.from('name="Prestamos"'))&&bytes.includes(Buffer.from('name="Fondo prestamo"')));
 }
 if(j.id===pending.id){sawPending=true;assert(data.tables.records.some(x=>JSON.parse(x.data).concepto==="Exact snapshot before retry"));assert(!data.tables.records.some(x=>JSON.parse(x.data).concepto==="Later movement"));}
 if(j.files.some(f=>f.key===receiptKey)){sawReceipt=true;const b=await assertStatus(sync("/api/backup-sync/object?id="+j.id+"&key="+encodeURIComponent(receiptKey)),200);assert.equal(Buffer.from(await b.arrayBuffer()).toString("base64"),encoded);}
 if(j.files.some(f=>f.key===mobileKey)){sawMobile=true;const b=await assertStatus(sync("/api/backup-sync/object?id="+j.id+"&key="+encodeURIComponent(mobileKey)),200);assert.deepEqual(Buffer.from(await b.arrayBuffer()),mobilePng);}

 await assertStatus(sync("/api/backup-sync/object?id="+j.id+"&key=docs/not-authorized"),403);
 await assertStatus(sync("/api/backup-sync/ack","POST",{id:j.id,folder_id:"test-folder-123456"}),200);jobs++;
}
assert(jobs>5&&sawReceipt&&sawPending&&sawLegacy&&sawMobile);assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM backup_jobs WHERE status!='synced'").get().n,0);
// Integrated treasury: every source remains single and the derived income is never persisted twice.
const ledger=async()=>await (await assertStatus(req("/api/data"),200)).json();
const initial=await ledger(),baseIncome=initial.summary.ingresos,baseExpense=initial.summary.egresos;
const finCount=sqlite.prepare("SELECT COUNT(*) n FROM records WHERE module='fin'").get().n;
const support={fecha:"2026-12-29",nombre:"Apoyo de prueba",concepto:"Aporte integrado único",tipo:"Económico",monto:"300.10"};
const sponsor={fecha:"2026-12-30",nombre:"Patrocinador de prueba",concepto:"Patrocinio integrado único",monto:"500.20",estado:"Pendiente"};
await assertStatus(req("/api/records/apoyos","POST",support),403);
await assertStatus(req("/api/records/apoyos","POST",support,owner),200);
await assertStatus(req("/api/records/apoyos","POST",{...support,concepto:"Apoyo no monetario",tipo:"En especie",monto:"180.00"},owner),200);
await assertStatus(req("/api/records/sponsors","POST",sponsor,owner),200);
let state=await ledger(),apoyo=state.rows.find(r=>r.module==="apoyos"&&r.data.concepto===support.concepto),patro=state.rows.find(r=>r.module==="sponsors"&&r.data.concepto===sponsor.concepto);
assert(apoyo&&patro);
const apId="auto-apoyos-"+apoyo.id,spId="auto-sponsors-"+patro.id;
function checkIntegrated(d,ap,sp){
 assert.equal(d.summary.ingresos,baseIncome+ap+sp);
 assert.equal(d.summary.egresos,baseExpense);
 assert.equal(d.summary.saldo,baseIncome+ap+sp-baseExpense);
 assert.equal(d.summary.ingresosDirectos,baseIncome);
 assert.equal(d.summary.apoyosEconomicos,ap);
 assert.equal(d.summary.patrociniosIngresados,sp);
 assert.equal(d.rows.filter(r=>r.id===apId).length,ap?1:0);
 assert.equal(d.rows.filter(r=>r.id===spId).length,sp?1:0);
 assert.equal(d.rows.filter(r=>r.module==="fin"&&r.sourceModule).length,Number(!!ap)+Number(!!sp));
 assert.equal(d.rows.filter(r=>r.module==="fin"&&r.data.tipo==="Ingreso").reduce((sum,r)=>sum+r.data.total,0),d.summary.ingresos);
 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM records WHERE module='fin'").get().n,finCount);
}
checkIntegrated(state,30010,0);
assert.equal(state.rows.find(r=>r.id===apId).data.origen,"Apoyo económico");
await assertStatus(req("/api/records/fin/"+apId,"PUT",{...txn,version:apoyo.version},owner),409);
await assertStatus(req("/api/records/fin/"+apId,"DELETE",{version:apoyo.version},owner),409);
await assertStatus(req("/api/records/sponsors/"+patro.id,"PUT",{...sponsor,estado:"Confirmado",version:patro.version},owner),200);
state=await ledger();checkIntegrated(state,30010,0);
patro=state.rows.find(r=>r.id===patro.id);
await assertStatus(req("/api/records/sponsors/"+patro.id,"PUT",{...sponsor,estado:"Entregado",version:patro.version},owner),200);
state=await ledger();checkIntegrated(state,30010,50020);
assert.equal(state.rows.find(r=>r.id===spId).data.origen,"Patrocinio entregado");
assert.equal(state.rows.find(r=>r.id===spId).sourceId,patro.id);
const deliveredJob=sqlite.prepare("SELECT id FROM backup_jobs WHERE reason='Editar sponsors' ORDER BY rowid DESC LIMIT 1").get().id;
function zipMember(bytes,name){
 const b=Buffer.from(bytes);
 for(let p=0;p+30<=b.length&&b.readUInt32LE(p)===0x04034b50;){
  const size=b.readUInt32LE(p+18),n=b.readUInt16LE(p+26),extra=b.readUInt16LE(p+28),start=p+30+n+extra;
  if(b.toString("utf8",p+30,p+30+n)===name)return b.toString("utf8",start,start+size);
  p=start+size;
 }
 throw Error("Missing XLSX member "+name);
}
function checkWorkbook(bytes,amount){
 const moves=zipMember(bytes,"xl/worksheets/sheet2.xml"),summary=zipMember(bytes,"xl/worksheets/sheet1.xml");
 assert.equal(moves.split(sponsor.concepto).length-1,1);
 assert.equal(moves.split(support.concepto).length-1,1);
 assert(!moves.includes("Apoyo no monetario"));
 assert(moves.includes("Patrocinio entregado")&&moves.includes("Apoyo económico"));
 assert(summary.includes('<c r="B2"><v>'+amount+'</v></c>'));
}
let xlsx=await assertStatus(req("/api/excel?module=fin"),200);
checkWorkbook(await xlsx.arrayBuffer(),(baseIncome+30010+50020)/100);
let privBook=await assertStatus(req("/api/excel?scope=private","GET",undefined,owner),200);
checkWorkbook(await privBook.arrayBuffer(),(baseIncome+30010+50020)/100);
patro=state.rows.find(r=>r.id===patro.id);
await assertStatus(req("/api/records/sponsors/"+patro.id,"PUT",{...sponsor,monto:"600.40",estado:"Entregado",version:patro.version},owner),200);
state=await ledger();checkIntegrated(state,30010,60040);
patro=state.rows.find(r=>r.id===patro.id);
await assertStatus(req("/api/records/sponsors/"+patro.id,"PUT",{...sponsor,monto:"600.40",estado:"Pendiente",version:patro.version},owner),200);
state=await ledger();checkIntegrated(state,30010,0);
patro=state.rows.find(r=>r.id===patro.id);
await assertStatus(req("/api/records/sponsors/"+patro.id,"PUT",{...sponsor,monto:"600.40",estado:"Entregado",version:patro.version},owner),200);
state=await ledger();checkIntegrated(state,30010,60040);
apoyo=state.rows.find(r=>r.id===apoyo.id);
await assertStatus(req("/api/records/apoyos/"+apoyo.id,"PUT",{...support,tipo:"En especie",version:apoyo.version},owner),200);
state=await ledger();checkIntegrated(state,0,60040);
apoyo=state.rows.find(r=>r.id===apoyo.id);
await assertStatus(req("/api/records/apoyos/"+apoyo.id,"PUT",{...support,monto:"350.30",version:apoyo.version},owner),200);
state=await ledger();checkIntegrated(state,35030,60040);
patro=state.rows.find(r=>r.id===patro.id);
await assertStatus(req("/api/records/sponsors/"+patro.id,"DELETE",{version:patro.version},owner),200);
state=await ledger();checkIntegrated(state,35030,0);
const archivedSponsor=(await (await req("/api/archives","GET",undefined,owner)).json()).find(r=>r.id===patro.id);
await assertStatus(req("/api/restore","POST",{id:archivedSponsor.id,version:archivedSponsor.version},owner),200);
state=await ledger();checkIntegrated(state,35030,60040);
// Captured Excel uses the original state at that mutation, JSON stores source rows only.
const savedBook=await assertStatus(req("/api/drive-backup/download?id="+deliveredJob+"&file=tesoreria.xlsx","GET",undefined,owner),200);
checkWorkbook(await savedBook.arrayBuffer(),(baseIncome+30010+50020)/100);
const savedJson=await (await assertStatus(req("/api/drive-backup/download?id="+deliveredJob+"&file=base-de-datos.json","GET",undefined,owner),200)).json();
assert.equal(savedJson.tables.records.filter(r=>r.module==="fin").length,finCount);
assert(!savedJson.tables.records.some(r=>r.id.startsWith("auto-")));
assert.equal(JSON.parse(savedJson.tables.records.find(r=>r.id===patro.id).data).estado,"Entregado");
assert(front.includes('Ver origen')&&front.includes('Solo el estado Entregado suma el monto a tesorería.'));
console.log("PASS: integrated treasury, pending/confirmed/delivered transitions, in-kind exclusion, stable source references, edit/archive/restore, no duplicate DB rows, public/private Excel and exact backup");

await assertStatus(req("/api/drive-backup/revoke","POST",{},owner),200);await assertStatus(sync("/api/backup-sync/next","POST",{}),403);
console.log("PASS: transactional full backup, retired history preservation, immutable documents, retry exact snapshot, sync authentication and acknowledgements");
console.log("PASS: step-up enrollment, lockout, session expiry, change key, private redaction, module exports,  public reads, admin activation, permissions, revocation, CSRF, validation, cent arithmetic, privacy, retired module controls, version conflict, archival, Excel snapshots");

console.log("PASS: mobile file selection with empty MIME, file-format and size validation, private movement attachment and matching backup bytes");
