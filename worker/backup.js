// Durable, transactional outbox. No secret credentials or active session tokens leave the server.
// Data rows are copied atomically with the change; R2 publication is retriable, then Drive pulls immutable files.
const BACKUP_TABLES={
 records:["id",["id","module","data","created_at","updated_at","version","archived"]],
 audit:["id",["id","actor","action","module","record_id","before_data","after_data","created_at"]],
 club_admin:["singleton",["singleton","user_id","email","created_at"]],
 grants:["email",["email","modules","created_at"]],
 private_credentials:["user_id",["user_id","email","created_at"]]
};
const BACKUP_MIME={json:"application/json",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"};
const safeJob=id=>typeof id==="string"&&/^[a-f0-9-]{36}$/.test(id);
const backupKey=(id,file)=>"backup/"+id+"/"+file;
const backupBytes=async obj=>new Uint8Array(await new Response(obj.body).arrayBuffer());
const hashBytes=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
function backupStatements(env,id,reason,t=now()){
 const q=[env.DB.prepare("INSERT INTO backup_jobs(id,created_at,reason) VALUES(?,?,?)").bind(id,t,reason)];
 for(const [table,[key,cols]] of Object.entries(BACKUP_TABLES)){
  const obj=cols.map(c=>"'"+c+"',"+c).join(",");
  q.push(env.DB.prepare("INSERT INTO backup_rows(job_id,table_name,row_key,payload) SELECT ?,?,CAST("+key+" AS TEXT),json_object("+obj+") FROM "+table).bind(id,table));
 }
 return q;
}
async function backupMutation(env,ops,reason){
 const id=crypto.randomUUID(),results=await env.DB.batch([...ops,...backupStatements(env,id,reason)]);
 return {id,results};
}
async function enqueueBackup(env,reason){return (await backupMutation(env,[],reason)).id;}
async function listAll(env,prefix){
 let out=[],cursor;do{let page=await env.BUCKET.list({prefix,limit:1000,...(cursor?{cursor}:{})});out.push(...page.objects);cursor=page.truncated?page.cursor:null;}while(cursor);return out;
}
function docRefs(tables){
 const refs=new Map(),add=(value)=>{if(!value)return;let data=typeof value==="string"?JSON.parse(value):value;const f=data?.archivo;if(f&&/^docs\/[a-f0-9-]{36}$/.test(f.key))refs.set(f.key,{ext:["pdf","jpg","png"].includes(f.ext)?f.ext:"bin",mime:f.mime||"application/octet-stream"});};
 for(const row of tables.records)add(row.data);
 for(const row of tables.audit){add(row.before_data);add(row.after_data);}
 return refs;
}
async function captureBackup(env,id){
 const job=await env.DB.prepare("SELECT * FROM backup_jobs WHERE id=?").bind(id).first();if(!job)return false;
 if(job.status!=="pending")return true;
 const lease=Date.now()+300000;const claimed=await env.DB.prepare("UPDATE backup_jobs SET lease_until=? WHERE id=? AND status='pending' AND lease_until<=?").bind(lease,id,Date.now()).run();if(!claimed.meta.changes)return false;
 try{
  // Each job has its own exact immutable DB snapshot, not just the latest state at retry.
  const raw=await dbRows(env,"SELECT table_name,payload FROM backup_rows WHERE job_id=? ORDER BY table_name,row_key",id);
  const tables=Object.fromEntries(Object.keys(BACKUP_TABLES).map(t=>[t,[]]));
  for(const r of raw)tables[r.table_name].push(JSON.parse(r.payload));
  const docs=docRefs(tables),files=[],captured=now();
  // Include all historically referenced documents, plus legacy orphan objects in R2.
  const objects=await listAll(env,"docs/"),byKey=new Map(objects.map(o=>[o.key,o]));
  for(const key of docs.keys())if(!byKey.has(key))throw new Error("Comprobante referenciado no disponible: "+key);
  for(const obj of objects){
   if(!/^docs\/[a-f0-9-]{36}$/.test(obj.key))continue;
   const d=docs.get(obj.key)||{ext:"bin",mime:"application/octet-stream"};
   files.push({key:obj.key,name:obj.key.slice(5)+"."+d.ext,mime:d.mime,size:obj.size,kind:"document",...(obj.etag?{etag:obj.etag}:{})});
  }
  const data={format:"sallac-logical-backup",version:3,job_id:id,created_at:job.created_at,captured_at:captured,reason:job.reason,tables,documents:files.map(f=>({...f})),excluded:["private_credentials.salt/digest/failures/locked_until","private_sessions","backup_settings.key_hash","backup operational tables and local authentication secrets"],restore_note:"Restaurar datos institucionales y configurar nuevas contraseñas/sesiones; conservar las rutas de comprobantes."};
  const json=encoder.encode(JSON.stringify(data,null,2)),active=tables.records.filter(r=>!r.archived).map(r=>({...r,data:JSON.parse(r.data)}));
  const excel=exportBook(active,Object.keys(MODULES),true);
  for(const [name,bytes,mime] of [["base-de-datos.json",json,BACKUP_MIME.json],["tesoreria.xlsx",excel,BACKUP_MIME.xlsx]]){
   const key=backupKey(id,name);await env.BUCKET.put(key,bytes,{httpMetadata:{contentType:mime}});
   files.unshift({key,name,mime,size:bytes.byteLength,sha256:await hashBytes(bytes),kind:"snapshot"});
  }
  const manifest={id,created_at:job.created_at,captured_at:captured,reason:job.reason,folder:"Sallac-"+new Date(Date.parse(job.created_at)-5*3600000).toISOString().slice(0,19).replace(/:/g,"-")+"-Lima-"+id,files};
  await env.BUCKET.put(backupKey(id,"manifest.json"),encoder.encode(JSON.stringify(manifest)),{httpMetadata:{contentType:BACKUP_MIME.json}});
  // Keep the exact transaction snapshot until the complete R2 manifest exists.
  await env.DB.batch([env.DB.prepare("UPDATE backup_jobs SET status='ready',captured_at=?,error=NULL,lease_until=0 WHERE id=? AND status='pending'").bind(captured,id),env.DB.prepare("DELETE FROM backup_rows WHERE job_id=?").bind(id)]);
  return true;
 }catch(e){await env.DB.prepare("UPDATE backup_jobs SET error=?,lease_until=0 WHERE id=? AND status='pending'").bind("No se pudo preparar la copia; se reintentará.",id).run();console.error("Backup preparation failed",String(e.message).slice(0,180));return false;}
}
async function manifestFor(env,id){const o=await env.BUCKET.get(backupKey(id,"manifest.json"));if(!o)return null;return JSON.parse(new TextDecoder().decode(await backupBytes(o)));}
async function backupStatus(env){
 const config=await env.DB.prepare("SELECT updated_at,last_poll FROM backup_settings WHERE singleton=1").first();
 const stats=await dbRows(env,"SELECT status,COUNT(*) AS count FROM backup_jobs GROUP BY status");
 const jobs=await dbRows(env,"SELECT id,created_at,reason,status,captured_at,synced_at,error FROM backup_jobs ORDER BY created_at DESC,id DESC LIMIT 30");
 return {configured:!!config,last_poll:config?.last_poll||null,counts:Object.fromEntries(stats.map(r=>[r.status,r.count])),jobs};
}
async function adminBackup(req,env,auth,p){
 if(!auth.admin)return fail("Acceso reservado al administrador.",403);
 const method=req.method,url=new URL(req.url);
 if(p==="/api/drive-backup/script"&&method==="GET")return new Response(DRIVE_SCRIPT,{headers:{...HEADERS,"Content-Type":"text/plain; charset=utf-8","Content-Disposition":'attachment; filename="Code.gs"'}});
 if(p==="/api/drive-backup/status"&&method==="GET")return js(await backupStatus(env));
 if(p==="/api/drive-backup/pair"&&method==="POST"){
  const token=randomHex(32);
  await env.DB.prepare("INSERT INTO backup_settings(singleton,key_hash,updated_at,last_poll) VALUES(1,?,?,NULL) ON CONFLICT(singleton) DO UPDATE SET key_hash=excluded.key_hash,updated_at=excluded.updated_at,last_poll=NULL").bind(await sha(token),now()).run();
  const job=await enqueueBackup(env,"Copia inicial / vinculación");await captureBackup(env,job);
  return js({ok:true,token});
 }
 if(p==="/api/drive-backup/revoke"&&method==="POST"){await env.DB.prepare("DELETE FROM backup_settings WHERE singleton=1").run();return js({ok:true});}
 if(p==="/api/drive-backup/create"&&method==="POST"){const id=await enqueueBackup(env,"Copia manual");return js({ok:true,id,ready:await captureBackup(env,id)});}
 if(p==="/api/drive-backup/download"&&method==="GET"){
  const id=url.searchParams.get("id");if(!safeJob(id))return fail("Copia no válida.");
  const file=url.searchParams.get("file");if(!["base-de-datos.json","tesoreria.xlsx","manifest.json"].includes(file))return fail("Archivo no válido.");
  const obj=await env.BUCKET.get(backupKey(id,file));if(!obj)return fail("Copia no disponible.",404);
  return new Response(obj.body,{headers:{...HEADERS,"Content-Type":file.endsWith("xlsx")?BACKUP_MIME.xlsx:BACKUP_MIME.json,"Content-Disposition":'attachment; filename="'+file+'"'}});
 }
 return fail("Ruta no encontrada.",404);
}
async function syncBackup(req,env,p){
 // Dedicated high-entropy capability; never accepted on business or administrator routes.
 const token=req.headers.get("X-Sallac-Backup-Key")||"";
 if(!/^[a-f0-9]{64}$/.test(token))return fail("No autorizado.",403);
 const cfg=await env.DB.prepare("SELECT key_hash FROM backup_settings WHERE singleton=1").first();
 if(!cfg||!sameDigest(await sha(token),cfg.key_hash))return fail("No autorizado.",403);
 const url=new URL(req.url);
 if(p==="/api/backup-sync/next"&&req.method==="POST"){
  await env.DB.prepare("UPDATE backup_settings SET last_poll=? WHERE singleton=1").bind(now()).run();
  const j=await env.DB.prepare("SELECT id,status FROM backup_jobs WHERE status!='synced' ORDER BY created_at,id LIMIT 1").first();
  if(!j)return js({job:null});
  if(j.status==="pending"&&!await captureBackup(env,j.id))return fail("Copia pendiente de preparación. Reintentar.",503);
  const manifest=await manifestFor(env,j.id);if(!manifest)return fail("Manifiesto no disponible.",503);
  return js({job:manifest});
 }
 if(p==="/api/backup-sync/object"&&req.method==="GET"){
  const id=url.searchParams.get("id"),key=url.searchParams.get("key");if(!safeJob(id)||!key)return fail("Archivo no válido.");
  const row=await env.DB.prepare("SELECT status FROM backup_jobs WHERE id=?").bind(id).first();if(!row||row.status==="pending")return fail("Copia no disponible.",404);
  const manifest=await manifestFor(env,id),file=manifest?.files.find(x=>x.key===key);if(!file)return fail("Archivo no autorizado.",403);
  const o=await env.BUCKET.get(key);if(!o)return fail("Archivo no disponible.",404);
  return new Response(o.body,{headers:{...HEADERS,"Content-Type":file.mime,"Content-Disposition":'attachment; filename="'+file.name+'"'}});
 }
 if(p==="/api/backup-sync/ack"&&req.method==="POST"){
  const d=await req.json();if(!safeJob(d.id)||!/^[a-zA-Z0-9_-]{8,200}$/.test(d.folder_id||""))return fail("Confirmación no válida.");
  const job=await env.DB.prepare("SELECT status FROM backup_jobs WHERE id=?").bind(d.id).first();if(!job||job.status==="pending")return fail("Copia no disponible.",409);
  await env.DB.prepare("UPDATE backup_jobs SET status='synced',synced_at=?,drive_folder_id=?,error=NULL WHERE id=? AND status='ready'").bind(now(),d.folder_id,d.id).run();return js({ok:true});
 }
 return fail("Ruta no encontrada.",404);
}
