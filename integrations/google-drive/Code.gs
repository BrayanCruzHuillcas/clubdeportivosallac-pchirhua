/**
 * Club Deportivo Sallac — copia de seguridad hacia Drive.
 * Configurar propiedades del script:
 * SALLAC_BACKUP_KEY = clave generada en Administración del sistema
 * SALLAC_FOLDER_ID = ID de la carpeta privada de Drive
 * SALLAC_ORIGIN = https://clubdeportivosallac-pchirhua.nl0.net
 * Ejecutar instalarRespaldo una sola vez y autorizar. No publicar como app web.
 */
function configSallac_() {
  const p = PropertiesService.getScriptProperties();
  const key = p.getProperty('SALLAC_BACKUP_KEY') || '';
  const origin = (p.getProperty('SALLAC_ORIGIN') || 'https://clubdeportivosallac-pchirhua.nl0.net').replace(/\/$/, '');
  const folder = p.getProperty('SALLAC_FOLDER_ID') || '';
  if (!/^[a-f0-9]{64}$/.test(key) || !/^[\w-]{8,200}$/.test(folder)) throw new Error('Configura SALLAC_BACKUP_KEY y SALLAC_FOLDER_ID.');
  if (origin !== 'https://clubdeportivosallac-pchirhua.nl0.net') throw new Error('Origen no autorizado.');
  return {key, origin, folder};
}
function otrosSallac_(item) {
  const owner=item.getOwner(); const email=owner?owner.getEmail():Session.getEffectiveUser().getEmail();
  return item.getEditors().concat(item.getViewers()).some(u=>u.getEmail()!==email);
}
function privadoSallac_(folder) {
  if (folder.getSharingAccess() !== DriveApp.Access.PRIVATE || otrosSallac_(folder)) {
    throw new Error('La carpeta debe ser restringida exclusivamente al propietario; no se enviaron datos.');
  }
  return folder;
}
function subcarpetaSallac_(parent, name) {
  const folders = parent.getFoldersByName(name);
  const folder = folders.hasNext() ? folders.next() : parent.createFolder(name);
  if (folders.hasNext()) throw new Error('Existe más de una carpeta con el mismo nombre: ' + name);
  return privadoSallac_(folder);
}
function solicitarSallac_(c, path, method, data) {
  const options = {method:method || 'get', headers:{'X-Sallac-Backup-Key':c.key}, muteHttpExceptions:true, followRedirects:false};
  if (data !== undefined) {options.contentType='application/json';options.payload=JSON.stringify(data);}
  const r=UrlFetchApp.fetch(c.origin + path, options);
  if(r.getResponseCode()!==200)throw new Error('Respuesta del sistema: ' + r.getResponseCode());
  return r;
}
function hexSallac_(get) {return get.map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');}
function guardarArchivoSallac_(c, job, file, parent) {
  privadoSallac_(parent);
  const existing = parent.getFilesByName(file.name);
  if(existing.hasNext()){
    const f=existing.next();
    if(existing.hasNext())throw new Error('Nombre duplicado en Drive: '+file.name);
    if(f.getSharingAccess()!==DriveApp.Access.PRIVATE||otrosSallac_(f))throw new Error('Archivo existente no es privado.');
    if(f.getSize()!==file.size)throw new Error('Tamaño de archivo existente distinto; conservar para revisión.');
    if(file.sha256 && hexSallac_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,f.getBlob().getBytes()))!==file.sha256)throw new Error('Integridad de archivo existente no coincide.');
    if(file.etag && /^[a-f0-9]{32}$/i.test(file.etag) && hexSallac_(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,f.getBlob().getBytes()))!==file.etag.toLowerCase())throw new Error('Integridad del comprobante existente no coincide.');
    return;
  }
  const r = solicitarSallac_(c,'/api/backup-sync/object?id='+encodeURIComponent(job.id)+'&key='+encodeURIComponent(file.key));
  const blob=r.getBlob().setName(file.name).setContentType(file.mime);
  const bytes=blob.getBytes();
  if(bytes.length!==file.size)throw new Error('Copia incompleta: '+file.name);
  if(file.sha256 && hexSallac_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes))!==file.sha256)throw new Error('Integridad incorrecta: '+file.name);
  if(file.etag && /^[a-f0-9]{32}$/i.test(file.etag) && hexSallac_(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,bytes))!==file.etag.toLowerCase())throw new Error('Integridad incorrecta: '+file.name);
  const created=parent.createFile(blob);
  if(created.getSize()!==file.size)throw new Error('Drive no guardó el tamaño esperado.');
}
function sincronizarRespaldo() {
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(1000))return;
  try {
    const c=configSallac_(), root=privadoSallac_(DriveApp.getFolderById(c.folder));
    const docs=subcarpetaSallac_(root,'Comprobantes - Sallac');
    const backups=subcarpetaSallac_(root,'Respaldos - Sallac');
    const deadline=Date.now()+250000;
    for(let i=0;i<10&&Date.now()<deadline;i++){
      const response=JSON.parse(solicitarSallac_(c,'/api/backup-sync/next','post',{}).getContentText());
      const job=response.job;
      if(!job)return;
      const folder=subcarpetaSallac_(backups,job.folder);
      // Copy immutable receipts once, reference them in every dated JSON snapshot.
      for(const file of job.files){
        if(Date.now()>deadline)return; // keep job pending; next run resumes by file name/checksum
        guardarArchivoSallac_(c,job,file,file.kind==='document'?docs:folder);
      }
      const manifest=JSON.stringify(job,null,2), m=folder.getFilesByName('manifiesto.json');
      if(m.hasNext()){
        const f=m.next();
        if(m.hasNext()||f.getSharingAccess()!==DriveApp.Access.PRIVATE||otrosSallac_(f)||f.getBlob().getDataAsString()!==manifest)throw new Error('Manifiesto no coincide; conservar para revisión.');
      }else folder.createFile(Utilities.newBlob(manifest,'application/json','manifiesto.json'));
      // Only acknowledge once the full dated snapshot and every required document were checked.
      solicitarSallac_(c,'/api/backup-sync/ack','post',{id:job.id,folder_id:folder.getId()});
    }
  }finally{lock.releaseLock();}
}
function instalarRespaldo() {
  const c=configSallac_();privadoSallac_(DriveApp.getFolderById(c.folder));
  sincronizarRespaldo(); // Fail before installing if the connection or folder is invalid.
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='sincronizarRespaldo').forEach(t=>ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sincronizarRespaldo').timeBased().everyMinutes(5).create();
}
function detenerRespaldo() {
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='sincronizarRespaldo').forEach(t=>ScriptApp.deleteTrigger(t));
}
