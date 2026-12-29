// Step-up authorization supplements verified site identity; it never replaces it.
const PRIVATE_TTL=15*60*1000;
const randomHex=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,"0")).join("");
const bytesFromHex=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16));
async function privateDigest(password,salt){
 const key=await crypto.subtle.importKey("raw",encoder.encode(password),"PBKDF2",false,["deriveBits"]);
 // Workers supports 100k iterations per Web Crypto invocation. Use a long personal passphrase.
 const hash=await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:bytesFromHex(salt),iterations:100000},key,256);
 return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("");
}
function sameDigest(a,b){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
const cookieName=(req,env)=>env.LOCAL_AUTH&&new URL(req.url).protocol==="http:"?"sallac_private":"__Host-sallac_private";
function privateCookie(req,env,token,age){const name=cookieName(req,env);return name+"="+token+"; Path=/; HttpOnly; SameSite=Strict; Max-Age="+age+(name.startsWith("__Host-")?"; Secure":"");}
async function securityState(req,env,auth){
 const required=!!(auth.admin||auth.edit.length);
 if(!required)return {required:false,enrolled:false,unlocked:false,expiresAt:null};
 const credential=await env.DB.prepare("SELECT user_id,locked_until FROM private_credentials WHERE user_id=?").bind(auth.id).first();
 const t=(req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(cookieName(req,env)+"="))?.split("=")[1];
 const session=t&&/^[a-f0-9]{64}$/.test(t)?await env.DB.prepare("SELECT expires_at FROM private_sessions WHERE user_id=? AND token_hash=? AND expires_at>?").bind(auth.id,await sha(t),Date.now()).first():null;
 return {required,enrolled:!!credential,unlocked:!!(credential&&session),expiresAt:credential&&session?session.expires_at:null,lockedUntil:credential?.locked_until>Date.now()?credential.locked_until:null};
}
function secResponse(req,env,token,age){return new Response(JSON.stringify({ok:true}),{headers:{...HEADERS,"Content-Type":"application/json; charset=utf-8","Set-Cookie":privateCookie(req,env,token,age)}});}
async function securityRoute(req,env,auth,state,p){
 if(req.method!=="POST")return fail("Método no permitido.",405);
 if(!state.required)return fail("No tienes permisos privados.",403);
 if(p==="/api/security/lock"){
  await env.DB.prepare("DELETE FROM private_sessions WHERE user_id=?").bind(auth.id).run();
  return secResponse(req,env,"",0);
 }
 if(!["/api/security/enroll","/api/security/unlock","/api/security/change"].includes(p))return fail("Ruta no encontrada.",404);
 const d=await req.json(),candidate=typeof d.password==="string"?d.password:"",enroll=p.endsWith("/enroll"),change=p.endsWith("/change");
 if(candidate.length>200||!candidate)return fail("Ingresa tu clave privada.");
 if((enroll||change)&&(candidate.length<16||candidate.trim().length<16))return fail("Usa una frase de acceso de al menos 16 caracteres.");
 if(enroll){
  if(state.enrolled)return fail("Ya configuraste tu clave privada.",409);
  const salt=randomHex(24),digest=await privateDigest(candidate,salt);
  const inserted=await env.DB.prepare("INSERT INTO private_credentials(user_id,email,salt,digest,created_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO NOTHING").bind(auth.id,auth.email,salt,digest,now()).run();
  if(!inserted.meta.changes)return fail("Ya existe una clave privada.",409);
 }else{
  if(!state.enrolled)return fail("Configura tu clave privada primero.",409);
  if(change&&!state.unlocked)return fail("Desbloquea tu sesión primero.",403);
  const t=Date.now(),old=await env.DB.prepare("SELECT * FROM private_credentials WHERE user_id=?").bind(auth.id).first();
  if(old.locked_until>t)return fail("Demasiados intentos. Espera 15 minutos.",429);
  // Reserve an attempt before the expensive hash, including concurrent requests.
  const attempt=await env.DB.prepare("UPDATE private_credentials SET failures=CASE WHEN locked_until>0 THEN 1 ELSE failures+1 END,locked_until=CASE WHEN locked_until=0 AND failures>=4 THEN ? ELSE 0 END WHERE user_id=? AND locked_until<=?").bind(t+PRIVATE_TTL,auth.id,t).run();
  if(!attempt.meta.changes)return fail("Demasiados intentos. Espera 15 minutos.",429);
  const check=change?(typeof d.current==="string"&&d.current.length<=200?d.current:""):candidate;
  if(!sameDigest(await privateDigest(check,old.salt),old.digest))return fail("Clave privada incorrecta.",403);
  if(change){
   const salt=randomHex(24),digest=await privateDigest(candidate,salt);
   const updated=await env.DB.prepare("UPDATE private_credentials SET salt=?,digest=?,failures=0,locked_until=0 WHERE user_id=? AND digest=?").bind(salt,digest,auth.id,old.digest).run();
   if(!updated.meta.changes)return fail("La clave cambió. Vuelve a iniciar sesión.",409);
  }else{
   const updated=await env.DB.prepare("UPDATE private_credentials SET failures=0,locked_until=0 WHERE user_id=? AND digest=?").bind(auth.id,old.digest).run();
   if(!updated.meta.changes)return fail("La clave cambió. Vuelve a desbloquear.",409);
  }
 }
 const token=randomHex(32);
 await env.DB.prepare("INSERT INTO private_sessions VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at").bind(auth.id,await sha(token),Date.now()+PRIVATE_TTL).run();
 return secResponse(req,env,token,PRIVATE_TTL/1000);
}
