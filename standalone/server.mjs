// Standalone server for a VPS/Docker. The cloud Site uses its own verified identity instead.
import http from "node:http";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync, chmodSync, statSync, readdirSync, createReadStream, existsSync } from "node:fs";
import { writeFile, readFile, rename } from "node:fs/promises";
import { scryptSync, randomBytes, createHash, timingSafeEqual, randomUUID } from "node:crypto";
import path from "node:path";
import worker from "../dist/server/index.js";
const DATA=path.resolve(process.env.DATA_DIR||"./data"),PORT=Number(process.env.PORT||8000);
const origin=new URL(process.env.PUBLIC_ORIGIN||"http://localhost:8000");const secure=origin.protocol==="https:";
if(!secure&&!["localhost","127.0.0.1","::1"].includes(origin.hostname))throw Error("HTTPS obligatorio para publicar el sistema.");
mkdirSync(DATA,{recursive:true,mode:0o700});chmodSync(DATA,0o700);
const sql=new DatabaseSync(path.join(DATA,"club.sqlite"));sql.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;");
if(!sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='records'").get()){sql.exec("BEGIN");try{sql.exec(readFileSync(new URL("../drizzle/0000_initial.sql",import.meta.url),"utf8").replaceAll("--> statement-breakpoint",""));sql.exec("COMMIT");}catch(e){sql.exec("ROLLBACK");throw e;}}

if(!sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='private_credentials'").get()){sql.exec("BEGIN");try{sql.exec(readFileSync(new URL("../drizzle/0001_private_security.sql",import.meta.url),"utf8").replaceAll("--> statement-breakpoint",""));sql.exec("COMMIT");}catch(e){sql.exec("ROLLBACK");throw e;}}
if(!sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='backup_jobs'").get()){sql.exec("BEGIN");try{sql.exec(readFileSync(new URL("../drizzle/0002_backups.sql",import.meta.url),"utf8").replaceAll("--> statement-breakpoint",""));sql.exec("COMMIT");}catch(e){sql.exec("ROLLBACK");throw e;}}
sql.exec("CREATE TABLE IF NOT EXISTS local_accounts(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,salt TEXT NOT NULL,hash TEXT NOT NULL); CREATE TABLE IF NOT EXISTS local_sessions(token TEXT PRIMARY KEY,user_id TEXT NOT NULL,expires INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS local_attempts(key TEXT PRIMARY KEY,count INTEGER NOT NULL,until INTEGER NOT NULL);");
const hex=b=>b.toString("hex"),digest=s=>createHash("sha256").update(s).digest("hex");
function passHash(password,salt){return hex(scryptSync(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024}));}
function account(email,password,id=randomUUID()){const salt=hex(randomBytes(24));sql.prepare("INSERT INTO local_accounts VALUES(?,?,?,?)").run(id,email,salt,passHash(password,salt));return id;}
if(!sql.prepare("SELECT 1 FROM club_admin").get()){
 const email=(process.env.ADMIN_EMAIL||"").trim().toLowerCase(),pw=process.env.ADMIN_PASSWORD||"";
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||pw.length<14||pw.length>200)throw Error("Configura ADMIN_EMAIL y ADMIN_PASSWORD (mínimo 14 caracteres) en el primer inicio.");
 sql.exec("BEGIN");try{const id=account(email,pw);sql.prepare("INSERT INTO club_admin VALUES(1,?,?,?)").run(id,email,new Date().toISOString());sql.exec("COMMIT");}catch(e){sql.exec("ROLLBACK");throw e;}console.log("Administrador configurado.");
}
const wrap=(query,params=[])=>({query,params,bind(...p){return wrap(query,p)},async all(){return{results:sql.prepare(query).all(...params)}},async first(){return sql.prepare(query).get(...params)||null},async run(){return{meta:{changes:Number(sql.prepare(query).run(...params).changes)}}}});
const bucketDir=path.join(DATA,"bucket");mkdirSync(bucketDir,{recursive:true,mode:0o700});
function objPath(k){if(!(/^(docs|excel)\/[a-zA-Z0-9.-]+$/.test(k)||/^backup\/[a-f0-9-]{36}\/(base-de-datos.json|tesoreria.xlsx|manifest.json)$/.test(k)))throw Error("Clave de archivo inválida.");return path.join(bucketDir,k);}
const env={LOCAL_AUTH:true,DB:{prepare:q=>wrap(q),async batch(q){sql.exec("BEGIN IMMEDIATE");try{const result=q.map(x=>({meta:{changes:Number(sql.prepare(x.query).run(...x.params).changes)}}));sql.exec("COMMIT");return result;}catch(e){sql.exec("ROLLBACK");throw e;}}},BUCKET:{async put(k,v){const f=objPath(k),dir=path.dirname(f);mkdirSync(dir,{recursive:true,mode:0o700});const tmp=f+"."+randomUUID()+".tmp";await writeFile(tmp,v,{mode:0o600});await rename(tmp,f);},async get(k){const f=objPath(k);return existsSync(f)?{body:await readFile(f)}:null;},async list(opts={}){const prefix=opts.prefix||"excel/";const p=path.join(bucketDir,prefix);return {objects:existsSync(p)?readdirSync(p).filter(x=>statSync(path.join(p,x)).isFile()).map(x=>({key:prefix+x,uploaded:statSync(path.join(p,x)).mtime,size:statSync(path.join(p,x)).size})):[],truncated:false};}}};
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"same-origin"};
function response(body,status=200,extra={}){return new Response(body,{status,headers:{...headers,...extra}})}
function redirect(to="/",extra={}){return response("",303,{Location:to,...extra})}
const cookie=(token,age)=>"sallac_session="+token+"; Path=/; HttpOnly; SameSite=Strict; Max-Age="+age+(secure?"; Secure":"");
function user(req){const token=(req.headers.cookie||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("sallac_session="))?.slice(15);if(!token||!/^[a-f0-9]{64}$/.test(token))return null;return sql.prepare("SELECT a.id,a.email FROM local_sessions s JOIN local_accounts a ON a.id=s.user_id WHERE s.token=? AND s.expires>?").get(digest(token),Date.now())||null;}
const admin=u=>u&&sql.prepare("SELECT 1 FROM club_admin WHERE user_id=?").get(u.id);
const enc=x=>String(x??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
function loginPage(error=""){return response('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Acceso | Sallac</title><link rel="stylesheet" href="/style.css"><main style="max-width:480px;margin:7vh auto"><section class="card"><img src="/escudo.png" width="90" alt="Escudo"><h1>Acceso privado</h1><p class="muted">Club Deportivo Sallac · Pchirhua</p>'+(error?'<div class="notice warning">'+enc(error)+'</div>':'')+'<form method="post" action="/auth/login"><label>Correo electrónico<input name="email" type="email" required autocomplete="username"></label><br><br><label>Contraseña<input type="password" name="password" required autocomplete="current-password"></label><br><br><button class="primary" type="submit">Iniciar sesión</button> <a class="secondary" href="/">Volver</a></form></section></main></html>',error?401:200,{"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src \'self\'; style-src \'self\' \'unsafe-inline\'; form-action \'self\'; frame-ancestors \'none\'"});}
async function body(req){const parts=[];let size=0;for await(const c of req){size+=c.length;if(size>8*1024*1024)throw Error("Solicitud demasiado grande.");parts.push(c);}return Buffer.concat(parts);}
async function route(req){
 const url=new URL(req.url,origin),u=user(req),method=req.method;
 if(method!=="GET"&&!url.pathname.startsWith("/api/backup-sync/")&&req.headers.origin!==origin.origin)return response("Origen no autorizado",403);
 if(url.pathname==="/auth/login"){
 if(method==="GET")return loginPage();if(method!=="POST")return response("Método no permitido",405);
 const input=new URLSearchParams((await body(req)).toString()),email=(input.get("email")||"").toLowerCase().trim(),pw=input.get("password")||"";
 if(email.length>200||pw.length>200)return loginPage("Credenciales incorrectas.");
 const key=digest(email),t=Date.now(),attempt=sql.prepare("SELECT count,until FROM local_attempts WHERE key=?").get(key);
 if(attempt&&attempt.until>t&&attempt.count>=8)return loginPage("Demasiados intentos. Espera 15 minutos.");
 const a=sql.prepare("SELECT * FROM local_accounts WHERE email=?").get(email);const tested=passHash(pw,a?.salt||"f".repeat(48));
 if(!a||!timingSafeEqual(Buffer.from(tested,"hex"),Buffer.from(a.hash,"hex"))){sql.prepare("INSERT INTO local_attempts VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN until>? THEN count+1 ELSE 1 END,until=CASE WHEN until>? THEN until ELSE excluded.until END").run(key,t+900000,t,t);return loginPage("Credenciales incorrectas.");}
 sql.prepare("DELETE FROM local_attempts WHERE key=?").run(key);sql.prepare("DELETE FROM local_sessions WHERE expires<?").run(t);const token=hex(randomBytes(32));sql.prepare("INSERT INTO local_sessions VALUES(?,?,?)").run(digest(token),a.id,t+12*3600000);return redirect("/",{"Set-Cookie":cookie(token,43200)});
 }
 if(url.pathname==="/auth/logout"){if(method==="GET")return response('<form method="post" action="/auth/logout"><button>Cerrar sesión</button></form>',200,{"Content-Type":"text/html; charset=utf-8"});const token=(req.headers.cookie||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("sallac_session="))?.slice(15);if(token)sql.prepare("DELETE FROM local_sessions WHERE token=?").run(digest(token));if(u)sql.prepare("DELETE FROM private_sessions WHERE user_id=?").run(u.id);return redirect("/",{"Set-Cookie":cookie("",0)});}
 if(url.pathname==="/auth/editor"){if(!admin(u)||method!=="POST")return response(JSON.stringify({error:"Acceso reservado."}),403,{"Content-Type":"application/json"});const verified=await worker.fetch(new Request(new URL("/api/me",origin),{headers:{"oai-authenticated-user-id":u.id,"oai-authenticated-user-email":u.email,Cookie:req.headers.cookie||""}}),env);if(!(await verified.json()).admin)return response(JSON.stringify({error:"Desbloquea la sesión privada."}),403,{"Content-Type":"application/json"});const data=JSON.parse((await body(req)).toString()),email=String(data.email||"").trim().toLowerCase(),password=randomBytes(21).toString("base64url");
 if(!sql.prepare("SELECT 1 FROM grants WHERE email=?").get(email))return response(JSON.stringify({error:"Guarda primero los permisos del colaborador."}),400,{"Content-Type":"application/json"});
 const a=sql.prepare("SELECT id FROM local_accounts WHERE email=?").get(email);if(a){const salt=hex(randomBytes(24));sql.prepare("UPDATE local_accounts SET salt=?,hash=? WHERE id=?").run(salt,passHash(password,salt),a.id);sql.prepare("DELETE FROM local_sessions WHERE user_id=?").run(a.id);sql.prepare("DELETE FROM private_sessions WHERE user_id=?").run(a.id);}else account(email,password);
 return response(JSON.stringify({password}),200,{"Content-Type":"application/json"});}
 const h=new Headers();for(const [k,v] of Object.entries(req.headers))if(v!==undefined&&!k.startsWith("oai-")&&!["host","content-length","transfer-encoding"].includes(k))h.set(k,Array.isArray(v)?v.join(", "):v);
 if(u){h.set("oai-authenticated-user-id",u.id);h.set("oai-authenticated-user-email",u.email);}
 const request=new Request(url,{method,headers:h,...(["GET","HEAD"].includes(method)?{}:{body:await body(req)})});return worker.fetch(request,env);
}
http.createServer(async(req,res)=>{try{const result=await route(req);res.writeHead(result.status,Object.fromEntries(result.headers));if(result.body)for await(const chunk of result.body)res.write(chunk);res.end();}catch(e){console.error("Server request failed",e.message);res.writeHead(500,headers);res.end("Error del servidor.");}}).listen(PORT,"0.0.0.0",()=>console.log("Sallac escuchando en puerto "+PORT));
