const PUBLIC=ACTIVE_MODULES.filter(m=>MODULES[m].public);
const EDITABLE=ACTIVE_MODULES.filter(m=>m!=="receipts");
const HEADERS={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"same-origin","X-Frame-Options":"SAMEORIGIN"};
const js=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{...HEADERS,"Content-Type":"application/json; charset=utf-8"}});
const fail=(msg,status=400)=>js({error:msg},status);
const now=()=>new Date().toISOString();
const dbRows=async(env,sql,...bind)=>(await env.DB.prepare(sql).bind(...bind).all()).results;
const allRecords=async env=>(await dbRows(env,"SELECT id,module,data,version,updated_at FROM records WHERE archived=0 ORDER BY updated_at DESC")).map(r=>({...r,data:JSON.parse(r.data)}));
const sha=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(s))),b=>b.toString(16).padStart(2,"0")).join("");
async function identity(req,env){
 const id=req.headers.get("oai-authenticated-user-id")||"",email=(req.headers.get("oai-authenticated-user-email")||"").toLowerCase();
 const owner=await env.DB.prepare("SELECT user_id FROM club_admin WHERE singleton=1").first();
 let admin=!!id&&owner?.user_id===id,grant=id&&email?await env.DB.prepare("SELECT modules FROM grants WHERE email=?").bind(email).first():null;
 const edit=admin?ACTIVE_MODULES:grant?JSON.parse(grant.modules).filter(m=>EDITABLE.includes(m)):[];
 return {id,email,admin,edit,allowed:[...new Set([...PUBLIC,...edit])],activated:!!owner};
}
const sanitize=(r,admin)=>({...r,data:Object.fromEntries(Object.entries(r.data).filter(([k])=>admin||!PRIVATE.has(k)))});
async function snapshot(env){
 const rows=await allRecords(env), bytes=exportBook(rows,Object.keys(MODULES),true);
 const key="excel/"+now().replaceAll(":","-")+"-"+crypto.randomUUID()+".xlsx";
 await env.BUCKET.put(key,bytes,{httpMetadata:{contentType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}});return key;
}
async function saved(env,id){let excel=false;try{await snapshot(env);excel=true;}catch(e){console.error("Excel snapshot failed",e.message);}const ready=id?await captureBackup(env,id):false;return {ok:true,excel,backup:ready?"ready":"pending",drive:"pending"};}
async function handle(req,env){
 const url=new URL(req.url),p=url.pathname,method=req.method;
 if(!p.startsWith("/api/")){
 if(p==="/escudo.png")return new Response(Uint8Array.from(atob(LOGO),x=>x.charCodeAt(0)),{headers:{"Content-Type":"image/png","Cache-Control":"public,max-age=86400"}});
 if(method!=="GET")return fail("Método no permitido",405);
 if(p==="/app.js")return new Response(UI_JS,{headers:{...HEADERS,"Content-Type":"application/javascript; charset=utf-8"}});
 if(p==="/style.css")return new Response(UI_CSS,{headers:{...HEADERS,"Content-Type":"text/css; charset=utf-8"}});
 return new Response(UI_HTML,{headers:{...HEADERS,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'","Permissions-Policy":"camera=(), microphone=(), geolocation=()"}});
 }
 if(p.startsWith("/api/backup-sync/"))return syncBackup(req,env,p);
 if(!["GET","POST","PUT","DELETE"].includes(method))return fail("Método no permitido",405);
 if(method!=="GET"&&(req.headers.get("Origin")!==url.origin||!req.headers.get("Content-Type")?.startsWith("application/json")))return fail("Solicitud de origen no permitido.",403);
 const identityAuth=await identity(req,env);
 const security=await securityState(req,env,identityAuth);
 const auth=security.unlocked?identityAuth:{...identityAuth,admin:false,edit:[],allowed:PUBLIC};
 if(p==="/api/me"&&method==="GET")return js({standalone:!!env.LOCAL_AUTH,signedIn:!!auth.id,email:auth.email,admin:auth.admin,edit:auth.edit,allowed:auth.allowed,activated:auth.activated,owner:identityAuth.admin,permissions:identityAuth.edit,security});
 if(p.startsWith("/api/security/"))return securityRoute(req,env,identityAuth,security,p);
 if(p.startsWith("/api/drive-backup/"))return adminBackup(req,env,auth,p);
 if(p==="/api/activate"&&method==="POST"){
 if(!auth.id||!auth.email)return fail("Inicia sesión primero.",401);
 if(auth.activated)return fail("Ya existe un administrador.",409);
 if(!env.ADMIN_BOOTSTRAP_HASH)return fail("Activación no configurada en el servidor.",503);
 const data=await req.json();if(typeof data.code!=="string"||data.code.length>100||await sha(data.code.trim())!==env.ADMIN_BOOTSTRAP_HASH)return fail("Clave de activación incorrecta.",403);
 try{const job=await backupMutation(env,[env.DB.prepare("INSERT INTO club_admin VALUES(1,?,?,?)").bind(auth.id,auth.email,now())],"Activación de administrador");return js(await saved(env,job.id));}catch{return fail("Administrador ya registrado.",409);}
 }
 if(p==="/api/data"&&method==="GET"){
 const rows=await allRecords(env);return js({rows:rows.filter(r=>auth.allowed.includes(r.module)).map(r=>sanitize(r,auth.admin)),summary:publicSummary(rows.filter(r=>!RETIRED.has(r.module))),updated:rows.find(r=>!RETIRED.has(r.module))?.updated_at||null});
 }
 if(p==="/api/excel"&&method==="GET"){
 const priv=url.searchParams.get("scope")==="private";if(priv&&!auth.admin)return fail("Acceso reservado al administrador.",403);
 const module=url.searchParams.get("module");
 const allowed=priv?ACTIVE_MODULES:PUBLIC;
 if(module&&RETIRED.has(module))return fail("Módulo retirado.",404);
 if(module&&!allowed.includes(module)&&!auth.allowed.includes(module))return fail("Módulo protegido.",403);
 if(module&&!Object.hasOwn(MODULES,module))return fail("Módulo no encontrado.",404);
 const selection=module?[module]:allowed;
 const rows=(await allRecords(env)).filter(r=>!RETIRED.has(r.module)), bytes=exportBook(rows,selection,priv);
 return new Response(bytes,{headers:{...HEADERS,"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":'attachment; filename="Sallac-'+(priv?"privado":"publico")+'.xlsx"'}});
 }
 if(p==="/api/grants"){
 if(!auth.admin)return fail("Solo el administrador puede gestionar accesos.",403);
 if(method==="GET")return js((await dbRows(env,"SELECT * FROM grants ORDER BY email")).map(g=>({...g,modules:JSON.stringify(JSON.parse(g.modules).filter(m=>EDITABLE.includes(m)))})));
 const d=await req.json(),email=String(d.email||"").trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>200||email===auth.email)return fail("Correo no válido.");
 if(method==="POST"){const modules=Array.isArray(d.modules)?[...new Set(d.modules.filter(m=>EDITABLE.includes(m)))]:[];if(!modules.length)return fail("Selecciona al menos un permiso.");
 const job=await backupMutation(env,[env.DB.prepare("INSERT INTO grants VALUES(?,?,?) ON CONFLICT(email) DO UPDATE SET modules=excluded.modules").bind(email,JSON.stringify(modules),now()),env.DB.prepare("INSERT INTO audit(actor,action,module,record_id,after_data,created_at) VALUES(?,?,?,?,?,?)").bind(auth.email,"Conceder","accesos",email,JSON.stringify(modules),now())],"Permisos concedidos");return js(await saved(env,job.id));}
 if(method==="DELETE"){const job=await backupMutation(env,[env.DB.prepare("DELETE FROM grants WHERE email=?").bind(email),env.DB.prepare("DELETE FROM private_sessions WHERE user_id IN (SELECT user_id FROM private_credentials WHERE email=?)").bind(email),env.DB.prepare("INSERT INTO audit(actor,action,module,record_id,created_at) VALUES(?,?,?,?,?)").bind(auth.email,"Revocar","accesos",email,now())],"Permisos revocados");return js(await saved(env,job.id));}
 }

 if(p==="/api/backups"&&method==="GET"){
 if(!auth.admin)return fail("Acceso reservado.",403);
 const list=await env.BUCKET.list({prefix:"excel/",limit:1000});
 return js(list.objects.map(o=>({key:o.key,uploaded:o.uploaded,size:o.size})).sort((a,b)=>b.key.localeCompare(a.key)).slice(0,100));
 }
 if(p==="/api/backup"&&method==="GET"){
 if(!auth.admin)return fail("Acceso reservado.",403);
 const key=url.searchParams.get("key")||"";
 if(!/^excel\/[a-zA-Z0-9.-]+\.xlsx$/.test(key))return fail("Archivo no válido.");
 const obj=await env.BUCKET.get(key);if(!obj)return fail("Respaldo no encontrado.",404);
 return new Response(obj.body,{headers:{...HEADERS,"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":'attachment; filename="Sallac-respaldo.xlsx"'}});
 }
 if(p==="/api/archives"&&method==="GET"){
 if(!auth.admin)return fail("Acceso reservado.",403);
 const r=await dbRows(env,"SELECT id,module,data,updated_at,version FROM records WHERE archived=1 AND module NOT IN ('attendance','auqui') ORDER BY updated_at DESC LIMIT 300");
 return js(r.map(x=>({...x,data:JSON.parse(x.data)})));
 }
 if(p==="/api/restore"&&method==="POST"){
 if(!auth.admin)return fail("Acceso reservado.",403);
 const d=await req.json(),record=await env.DB.prepare("SELECT * FROM records WHERE id=? AND archived=1").bind(String(d.id||"")).first();
 if(!record||record.version!==d.version)return fail("Registro no encontrado o actualizado.",409);
 if(RETIRED.has(record.module))return fail("Módulo histórico retirado.",409);
 const data=JSON.parse(record.data);
 if(["attendance","loans"].includes(record.module)&&!await env.DB.prepare("SELECT id FROM records WHERE id=? AND module='players' AND archived=0").bind(data.jugador).first())return fail("Restaura primero al jugador vinculado.",409);
 let job;try{job=await backupMutation(env,[env.DB.prepare("INSERT INTO audit(actor,action,module,record_id,after_data,created_at) SELECT ?,?,?,?,?,? FROM records WHERE id=? AND archived=1 AND version=?").bind(auth.email,"Restaurar",record.module,record.id,record.data,now(),record.id,d.version),env.DB.prepare("UPDATE records SET archived=0,version=version+1,updated_at=? WHERE id=? AND archived=1 AND version=?").bind(now(),record.id,d.version)],"Restaurar "+record.module);if(!job.results[1].meta.changes)return fail("Registro actualizado.",409);}catch(e){return fail("El registro entra en conflicto con otro registro activo.",409);}
 return js(await saved(env,job.id));
 }
 if(p==="/api/audit"&&method==="GET"){if(!auth.admin)return fail("Acceso reservado.",403);return js(await dbRows(env,"SELECT id,actor,action,module,record_id,created_at FROM audit ORDER BY id DESC LIMIT 300"));}
 const file=p.match(/^\/api\/file\/([a-z0-9-]+)$/);
 if(file&&method==="GET"){if(!auth.admin)return fail("Documento privado.",403);const row=await env.DB.prepare("SELECT data FROM records WHERE id=? AND archived=0").bind(file[1]).first();if(!row)return fail("Archivo no encontrado.",404);const f=JSON.parse(row.data).archivo;if(!f)return fail("Archivo no encontrado.",404);const object=await env.BUCKET.get(f.key);if(!object)return fail("Archivo no encontrado.",404);return new Response(object.body,{headers:{...HEADERS,"Content-Type":f.mime,"Content-Disposition":'attachment; filename="comprobante.'+f.ext+'"',"Content-Security-Policy":"default-src 'none'"}});}
 const match=p.match(/^\/api\/records\/([a-z]+)(?:\/([a-z0-9-]+))?$/);
 if(match){
 const [,m,id]=match;if(!Object.hasOwn(MODULES,m)||RETIRED.has(m))return fail("Módulo no encontrado",404);
 if(!auth.edit.includes(m))return fail("No tienes permiso para editar este módulo.",403);
 if(method==="DELETE"&&!auth.admin)return fail("Solo el administrador puede archivar registros.",403);
 if(!["POST","PUT","DELETE"].includes(method))return fail("Método no permitido.",405);
 if((method==="POST"&&id)||(method!=="POST"&&!id))return fail("Ruta no válida.",400);
 const input=await req.json(),t=now(),rid=id||crypto.randomUUID(),prior=id?await env.DB.prepare("SELECT * FROM records WHERE module=? AND id=? AND archived=0").bind(m,id).first():null;
 if(id&&!prior)return fail("Registro no encontrado.",404);
 if(prior&&input.version!==prior.version)return fail("El registro cambió; actualiza la pantalla.",409);
 let data;
 if(method!=="DELETE"){
 try{data=validate(m,input);if(m==="players"&&!auth.admin){const old=prior?JSON.parse(prior.data):{};data.dni=old.dni||"";data.telefono=old.telefono||"";}
 if(["attendance","loans"].includes(m)){let player=await env.DB.prepare("SELECT id FROM records WHERE id=? AND module='players' AND archived=0").bind(data.jugador).first();if(!player)throw Error("Selecciona un jugador registrado.");}
 if(m==="attendance"){let dup=await env.DB.prepare("SELECT id FROM records WHERE module='attendance' AND archived=0 AND json_extract(data,'$.jugador')=? AND json_extract(data,'$.fecha')=? AND id<>?").bind(data.jugador,data.fecha,rid).first();if(dup)throw Error("Ya existe una asistencia para este jugador y fecha.");}
 if(m==="receipts"||m==="fondo"||m==="fin"){
 if(prior) data.archivo=JSON.parse(prior.data).archivo;
 if(input.archivo){if(!auth.admin)throw Error("Solo el administrador puede adjuntar documentos.");const f=input.archivo;
 if(!["image/jpeg","image/png","application/pdf"].includes(f.mime)||typeof f.base64!=="string"||f.base64.length>7e6)throw Error("Archivo inválido (JPG, PNG o PDF, máximo 5 MB).");
 const raw=Uint8Array.from(atob(f.base64),c=>c.charCodeAt(0));if(raw.length>5e6||raw.length<8)throw Error("Archivo inválido.");
 const ext=({"image/jpeg":"jpg","image/png":"png","application/pdf":"pdf"})[f.mime];
 if((ext==="jpg"&&!(raw[0]===255&&raw[1]===216))||(ext==="png"&&!(raw[0]===137&&raw[1]===80&&raw[2]===78&&raw[3]===71))||(ext==="pdf"&&String.fromCharCode(...raw.slice(0,5))!=="%PDF-"))throw Error("El contenido no coincide con el formato.");
 const key="docs/"+crypto.randomUUID();await env.BUCKET.put(key,raw,{httpMetadata:{contentType:f.mime}});data.archivo={key,mime:f.mime,ext};
 }
 if(m==="receipts"&&!data.archivo)throw Error("Adjunta un comprobante.");
 }
 }catch(e){return fail(e.message);}
 }
 if(method==="DELETE"&&m==="players"){const linked=await env.DB.prepare("SELECT id FROM records WHERE archived=0 AND module IN ('attendance','loans') AND json_extract(data,'$.jugador')=? LIMIT 1").bind(id).first();if(linked)return fail("El jugador tiene registros vinculados. Marca su estado Inactivo.",409);}
 let job;if(method==="POST")job=await backupMutation(env,[env.DB.prepare("INSERT INTO records(id,module,data,created_at,updated_at) VALUES(?,?,?,?,?)").bind(rid,m,JSON.stringify(data),t,t),env.DB.prepare("INSERT INTO audit(actor,action,module,record_id,after_data,created_at) VALUES(?,?,?,?,?,?)").bind(auth.email,"Crear",m,rid,JSON.stringify(data),t)],"Crear "+m);
 else {const a=method==="DELETE"?"Archivar":"Editar",after=method==="DELETE"?null:JSON.stringify(data);
 job=await backupMutation(env,[env.DB.prepare("INSERT INTO audit(actor,action,module,record_id,before_data,after_data,created_at) SELECT ?,?,?,?,?,?,? FROM records WHERE id=? AND version=? AND archived=0").bind(auth.email,a,m,rid,prior.data,after,t,id,input.version),env.DB.prepare("UPDATE records SET data=?, archived=?, updated_at=?,version=version+1 WHERE id=? AND version=? AND archived=0").bind(after??prior.data,method==="DELETE"?1:0,t,id,input.version)],a+" "+m);
 if(!job.results[1].meta.changes)return fail("El registro cambió; vuelve a cargar.",409);}
 return js(await saved(env,job.id));
 }
 return fail("Ruta no encontrada.",404);
}
export default {async fetch(req,env){try{return await handle(req,env)}catch(e){console.error("Request error",e.message);return fail("No se pudo completar la operación. Inténtalo nuevamente.",500);}}};
