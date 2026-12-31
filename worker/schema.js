const MODULES={
 fin:{title:"Tesorería",sheet:"Movimientos",public:true,fields:[["fecha","Fecha","date"],["tipo","Tipo","select",["Ingreso","Egreso"]],["responsable","Responsable","text"],["concepto","Concepto","text"],["categoria","Categoría","select",["Aporte","Patrocinio","Actividad","Arbitraje","Transporte","Implementación","Pago jugador","Otros"]],["monto","Monto unitario","money"],["cantidad","Cantidad","int"]],columns:["fecha","tipo","responsable","concepto","categoria","monto","cantidad","total","origen"]},
 apoyos:{title:"Apoyos",sheet:"Apoyos",public:true,fields:[["fecha","Fecha","date"],["nombre","Nombre / entidad","text"],["concepto","Descripción","text"],["tipo","Tipo","select",["Económico","En especie"]],["monto","Valor económico (S/)","money0"]],columns:["fecha","nombre","concepto","tipo","monto"]},
 sponsors:{title:"Patrocinadores",sheet:"Patrocinadores",public:true,fields:[["fecha","Fecha","date"],["nombre","Patrocinador","text"],["concepto","Compromiso / descripción","text"],["monto","Aporte (S/)","money0"],["estado","Estado","select",["Confirmado","Pendiente","Entregado"]]],columns:["fecha","nombre","concepto","monto","estado"]},
 players:{title:"Jugadores",sheet:"Jugadores",public:true,fields:[["nombre","Nombre completo","text"],["numero","Dorsal","int0"],["posicion","Posición","select",["Portero","Defensa","Mediocampista","Delantero","Sin asignar"]],["estado","Estado","select",["Activo","Inactivo"]],["dni","DNI (privado)","private"],["telefono","Teléfono (privado)","private"]],columns:["nombre","numero","posicion","estado","dni","telefono"]},
 attendance:{title:"Asistencia",sheet:"Asistencia",public:false,fields:[["jugador","Jugador","player"],["fecha","Fecha","date"],["estado","Asistencia","select",["Presente","Falta","Justificado"]]],columns:["jugador","fecha","estado"]},
 loans:{title:"Préstamos a jugadores",sheet:"Prestamos",public:false,fields:[["fecha","Fecha","date"],["jugador","Jugador","player"],["concepto","Motivo","text"],["monto","Monto prestado","money"],["abonado","Abonado","money0"]],columns:["fecha","jugador","concepto","monto","abonado","pendiente","estado"]},
 fondo:{title:"Fondo de préstamo",sheet:"Fondo prestamo",public:true,fields:[["fecha","Fecha","date"],["tipo","Movimiento","select",["Ingreso","Egreso"]],["concepto","Concepto / jugador","text"],["categoria","Categoría","select",["Pago jugador","Gasto general","Fondo recibido"]],["monto","Monto (S/)","money"]],columns:["fecha","tipo","concepto","categoria","monto"]},
 auqui:{title:"Auquibamba",sheet:"Auquibamba",public:true,fields:[["fecha","Fecha","date"],["tipo","Movimiento","select",["Ingreso","Egreso"]],["concepto","Concepto / jugador","text"],["categoria","Categoría","select",["Pago jugador","Gasto general","Fondo recibido"]],["monto","Monto (S/)","money"]],columns:["fecha","tipo","concepto","categoria","monto"]},
 sales:{title:"Ventas y actividades",sheet:"Actividades",public:false,fields:[["fecha","Fecha","date"],["nombre","Cliente","text"],["concepto","Actividad","text"],["tipo","Tipo de plato","select",["Normal","Oferta","Otro"]],["cantidad","Cantidad","int"],["monto","Precio unitario","money"],["estado","Forma de pago","select",["Yape","Efectivo","Pendiente"]]],columns:["fecha","nombre","concepto","tipo","cantidad","monto","total","estado"]},
 receipts:{title:"Comprobantes",sheet:"Comprobantes",public:false,fields:[["fecha","Fecha","date"],["concepto","Descripción / concepto","text"],["monto","Monto (S/)","money0"],["archivo","Imagen o PDF","file"]],columns:["fecha","concepto","monto","archivo"]},
};
const RETIRED=new Set(["attendance","auqui","loans","fondo"]);
const ACTIVE_MODULES=Object.keys(MODULES).filter(m=>!RETIRED.has(m));
const PRIVATE=new Set(["dni","telefono","archivo"]);
const MONEY=new Set(["monto","total","abonado","pendiente"]);
const label=(m,k)=>MODULES[m].fields.find(f=>f[0]===k)?.[1]||({total:"Total (S/)",pendiente:"Pendiente (S/)",estado:"Estado",origen:"Origen"})[k]||k;
const money=v=>(v/100).toFixed(2);
function validate(m,input){
 const d={}; for(const [key,title,type,opts] of MODULES[m].fields){
 let v=input[key];if(type==="file"){continue}
 if(type==="private"){v=String(v??"").trim();if(v.length>40 || (key==="dni"&&v&&!/^\d{8}$/.test(v)))throw Error(title+" no válido.");d[key]=v;continue}
 if(type==="money"||type==="money0"){
 let s=String(v??(type==="money0"?"0":"")).trim();if(!/^\d{1,9}(\.\d{1,2})?$/.test(s))throw Error(title+": usa un importe válido con máximo 2 decimales.");
 const [a,b=""]=s.split(".");let cents=Number(a)*100+Number((b+"00").slice(0,2));if(type==="money"&&cents===0)throw Error(title+" debe ser mayor que cero.");d[key]=cents;continue}
 if(type==="int"||type==="int0"){let n=Number(v);if(!Number.isSafeInteger(n)||n<(type==="int"?1:0)||n>10000)throw Error(title+" no válido.");d[key]=n;continue}
 if(type==="date"){if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw Error("Fecha no válida.");d[key]=v;continue}
 if(type==="select"){if(!opts.includes(v))throw Error(title+" no válido.");d[key]=v;continue}
 v=String(v??"").trim();if(!v||v.length>250)throw Error(title+" es obligatorio (máximo 250 caracteres).");d[key]=v;
 }
 if(m==="fin"||m==="sales"){d.total=d.monto*d.cantidad;if(!Number.isSafeInteger(d.total)||d.total>99999999999)throw Error("Total demasiado alto.");}
 if(m==="loans"){if(d.abonado>d.monto)throw Error("El abono no puede superar al préstamo.");d.pendiente=d.monto-d.abonado;d.estado=d.pendiente===0?"Pagado":"Pendiente";}
 return d;
}
