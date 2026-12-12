// ============================================================================
// CONFIGURACIÓN DE CONEXIÓN AL BACKEND (APPS SCRIPT DE COPIA DE PRUEBAS)
// ============================================================================
const URL_APPS_SCRIPT = "https://script.google.com/macros/s/AKfycbyPbhLLzoJFUiRpZkgme3hm1PByBR96LjkUMW6hD2AaaT22QRz7Td7TE8tCRmA9d2degA/exec";

// Estado global en memoria
const STATE = {
  usuario: null,
  servicios: [],
  usuarios: [],
  asistencia: [],
  config: {},
  organizadores: [],
  pagadores: [],
  predios: [],
  auditoria: [],
  tarifas: {
    precio_jefe: 28000,
    precio_sub: 24000,
    precio_combustible: 1300,
    precio_nafta: 1200,
    precio_canon_recurso: 15000
  },
  mantenimiento: false
};

// ============================================================================
// INICIALIZACIÓN Y COMUNICACIÓN CON APPS SCRIPT
// ============================================================================
window.addEventListener("DOMContentLoaded", async () => {
  renderizarDiasHorario();
  await recargarTodo(true);
});

function mostrarLoader(texto = "Sincronizando datos...") {
  document.getElementById("loader-text").innerText = texto;
  document.getElementById("global-loader").classList.remove("hidden");
}

function ocultarLoader() {
  document.getElementById("global-loader").classList.add("hidden");
}

async function apiPost(payload) {
  const resp = await fetch(URL_APPS_SCRIPT, {
    method: "POST",
    body: JSON.stringify(payload)
  });
  return await resp.json();
}

async function recargarTodo(esInicio = false) {
  mostrarLoader(esInicio ? "Conectando con base de datos..." : "Actualizando registros...");
  try {
    const res = await apiPost({ action: "obtener_datos_iniciales" });
    if (res.status === "success") {
      STATE.servicios = res.servicios || [];
      STATE.usuarios = res.usuarios || [];
      STATE.asistencia = res.asistencia || [];
      STATE.organizadores = res.organizadores || [];
      STATE.pagadores = res.pagadores || [];
      STATE.predios = res.predios || [];
      STATE.auditoria = res.auditoria || [];

      procesarConfiguracion(res.config || []);
      cargarDatalistPredios();

      if (STATE.usuario) {
        refrescarVistasUsuarioLogueado();
      }
    } else {
      alert("Error al leer datos: " + (res.message || "Desconocido"));
    }
  } catch (err) {
    console.error(err);
    alert("No se pudo conectar con Google Apps Script. Verificá tu conexión.");
  } finally {
    ocultarLoader();
  }
}

function procesarConfiguracion(listaConfig) {
  const mapa = {};
  listaConfig.forEach(item => {
    const k = String(item.clave || item.Clave || "").trim().toLowerCase();
    const v = String(item.valor || item.Valor || "").trim();
    if (k) mapa[k] = v;
  });
  STATE.config = mapa;

  STATE.mantenimiento = (mapa["modo_mantenimiento"] || "").toUpperCase() === "ACTIVO";

  if (mapa["precio_jefe"]) STATE.tarifas.precio_jefe = parseFloat(mapa["precio_jefe"]) || 28000;
  if (mapa["precio_sub"]) STATE.tarifas.precio_sub = parseFloat(mapa["precio_sub"]) || 24000;
  if (mapa["precio_combustible"]) STATE.tarifas.precio_combustible = parseFloat(mapa["precio_combustible"]) || 1300;
  if (mapa["precio_nafta"]) STATE.tarifas.precio_nafta = parseFloat(mapa["precio_nafta"]) || 1200;
  if (mapa["precio_canon_recurso"]) STATE.tarifas.precio_canon_recurso = parseFloat(mapa["precio_canon_recurso"]) || 15000;

  // Mostrar aviso en login si mantenimiento está activo
  const alertLogin = document.getElementById("alert-mantenimiento-login");
  if (STATE.mantenimiento) {
    alertLogin.classList.remove("hidden");
  } else {
    alertLogin.classList.add("hidden");
  }
}

function cargarDatalistPredios() {
  const dl = document.getElementById("lista-predios");
  const unicos = new Set();
  STATE.predios.forEach(p => {
    const nom = p.nombre || p.predio || Object.values(p)[0];
    if (nom) unicos.add(String(nom).trim());
  });
  STATE.servicios.forEach(s => {
    if (s["Ubicación Predio"]) unicos.add(String(s["Ubicación Predio"]).trim());
  });
  dl.innerHTML = Array.from(unicos).map(u => `<option value="${u}">`).join("");
}

// ============================================================================
// AUTENTICACIÓN, ROLES Y CONTRASEÑAS
// ============================================================================
function procesarLogin(e) {
  e.preventDefault();
  const dni = document.getElementById("login-dni").value.replace(/\D/g, "").trim();
  const pass = document.getElementById("login-pass").value.trim();
  const errEl = document.getElementById("login-error");
  errEl.innerText = "";

  const usr = STATE.usuarios.find(u => String(u.dni || u.DNI || "").replace(/\D/g, "").trim() === dni);
  if (!usr) {
    errEl.innerText = "❌ DNI no registrado en el sistema.";
    return;
  }

  const clavePers = String(usr["clave personal"] || usr["Clave Personal"] || "").trim();
  const claveProv = String(usr["clave"] || usr["Clave"] || "1234").trim();
  const rol = String(usr.rol || usr.Rol || "Colaborador").trim();

  // Verificar modo mantenimiento
  if (STATE.mantenimiento && rol.toLowerCase() !== "administrador") {
    errEl.innerText = "🛠️ Sistema en Mantenimiento. Solo el Administrador puede ingresar.";
    return;
  }

  // Validar contraseña
  if (clavePers !== "") {
    if (pass !== clavePers) {
      errEl.innerText = "❌ Contraseña incorrecta.";
      return;
    }
    iniciarSesionUsuario(usr);
  } else {
    if (pass !== claveProv) {
      errEl.innerText = "❌ Clave provisoria incorrecta.";
      return;
    }
    // Obligar cambio de clave
    STATE.usuario = usr;
    document.getElementById("view-login").classList.add("hidden");
    document.getElementById("view-cambiar-clave").classList.remove("hidden");
  }
}

async function guardarNuevaClavePersonal(e) {
  e.preventDefault();
  const p1 = document.getElementById("new-pass-1").value.trim();
  const p2 = document.getElementById("new-pass-2").value.trim();
  if (p1 !== p2) {
    alert("Las contraseñas no coinciden.");
    return;
  }
  mostrarLoader("Guardando nueva contraseña...");
  const dni = String(STATE.usuario.dni || STATE.usuario.DNI).trim();
  const res = await apiPost({
    action: "cambiar_password",
    dni: dni,
    nueva_password: p1
  });
  ocultarLoader();

  if (res.status === "success") {
    STATE.usuario["clave personal"] = p1;
    document.getElementById("view-cambiar-clave").classList.add("hidden");
    iniciarSesionUsuario(STATE.usuario);
  } else {
    alert("Error: " + res.message);
  }
}

function iniciarSesionUsuario(usr) {
  STATE.usuario = usr;
  document.getElementById("view-login").classList.add("hidden");
  document.getElementById("view-cambiar-clave").classList.add("hidden");
  document.getElementById("view-app").classList.remove("hidden");
  document.getElementById("header-actions").classList.remove("hidden");

  const nombre = usr.nombre || usr.Nombre || "Usuario";
  const rol = usr.rol || usr.Rol || "Colaborador";
  const dep = usr.dependencia || usr.Dependencia || "-";
  const reg = usr.regional || usr.Regional || "Unidad Regional Quinta";

  document.getElementById("user-info-text").innerText = `👮‍♂️ ${nombre} (${rol})`;
  document.getElementById("user-dep-text").innerText = `${reg} — ${dep}`;

  construirMenuPorRol(rol);
  refrescarVistasUsuarioLogueado();
}

function cerrarSesion() {
  STATE.usuario = null;
  document.getElementById("view-app").classList.add("hidden");
  document.getElementById("header-actions").classList.add("hidden");
  document.getElementById("view-login").classList.remove("hidden");
  document.getElementById("login-pass").value = "";
}

function construirMenuPorRol(rol) {
  const r = rol.toLowerCase();
  const nav = document.getElementById("nav-tabs");
  let tabs = [];

  if (r === "administrador") {
    tabs = [
      { id: "tab-admin", label: "🏛️ Gestión Central" },
      { id: "tab-asistencias", label: "👮‍♂️ Asistencias" },
      { id: "tab-enlaces", label: "📲 Enlaces / QR" },
      { id: "tab-cargar", label: "📝 Cargar Servicio" },
      { id: "tab-config", label: "⚙️ Configuración" }
    ];
  } else if (r === "observador") {
    tabs = [
      { id: "tab-admin", label: "🏛️ Consulta Regional" },
      { id: "tab-asistencias", label: "👮‍♂️ Asistencias" }
    ];
  } else {
    // Colaborador
    tabs = [
      { id: "tab-cargar", label: "📝 Nuevo Servicio" },
      { id: "tab-mis-servicios", label: "📋 Mis Servicios" },
      { id: "tab-enlaces", label: "📲 Asistencia / QR" }
    ];
  }

  nav.innerHTML = tabs.map((t, i) => `
    <button class="nav-tab ${i === 0 ? "active" : ""}" onclick="seleccionarTab('${t.id}', this)">
      ${t.label}
    </button>
  `).join("");

  if (tabs.length > 0) {
    seleccionarTab(tabs[0].id, nav.querySelector(".nav-tab"));
  }
}

function seleccionarTab(tabId, btnEl) {
  document.querySelectorAll(".tab-panel").forEach(p => p.classList.add("hidden"));
  document.querySelectorAll(".nav-tab").forEach(b => b.classList.remove("active"));
  document.getElementById(tabId).classList.remove("hidden");
  if (btnEl) btnEl.classList.add("active");
}

function refrescarVistasUsuarioLogueado() {
  const badgeMant = document.getElementById("badge-mantenimiento");
  if (STATE.mantenimiento) badgeMant.classList.remove("hidden");
  else badgeMant.classList.add("hidden");

  recalcularTodo();
  renderizarMisServicios();
  renderizarPanelAdmin();
  renderizarEnlacesAsistencia();
  renderizarTablaAsistencias();
  renderizarConfiguracionYUsuarios();
}

// ============================================================================
// FORMULARIO DE CARGA: DÍAS, HORARIOS, TURNOS Y AUTOCOMPLETADO
// ============================================================================
function renderizarDiasHorario() {
  const cantDias = parseInt(document.getElementById("srv-dias").value) || 1;
  const cont = document.getElementById("contenedor-dias-horario");
  const hoy = new Date().toISOString().split("T")[0];

  let html = "";
  for (let i = 1; i <= cantDias; i++) {
    html += `
      <div class="grid-3" style="background:#f8fafc; padding:10px; border-radius:8px; border:1px solid #e2e8f0; margin-bottom:8px;">
        <div class="form-group" style="margin:0;">
          <label>📅 Fecha Día ${i} *</label>
          <input type="date" id="dia-fecha-${i}" value="${hoy}" onchange="recalcularTodo()" />
        </div>
        <div class="form-group" style="margin:0;">
          <label>🕒 Hora Inicio Día ${i}</label>
          <input type="time" id="dia-ini-${i}" value="22:00" onchange="recalcularTodo()" />
        </div>
        <div class="form-group" style="margin:0;">
          <label>🕔 Hora Fin Día ${i}</label>
          <input type="time" id="dia-fin-${i}" value="06:00" onchange="recalcularTodo()" />
        </div>
      </div>
    `;
  }
  cont.innerHTML = html;
  recalcularTodo();
}

function calcularHorasEntre(hIni, hFin) {
  if (!hIni || !hFin) return 4;
  const [hi, mi] = hIni.split(":").map(Number);
  const [hf, mf] = hFin.split(":").map(Number);
  let minIni = hi * 60 + mi;
  let minFin = hf * 60 + mf;
  if (minFin <= minIni) minFin += 24 * 60; // Cruza medianoche
  return Math.max(1, Math.round(((minFin - minIni) / 60) * 10) / 10);
}

function cambiarContador(idInput, delta) {
  const el = document.getElementById(idInput);
  const actual = parseInt(el.value) || 0;
  el.value = Math.max(0, actual + delta);
  recalcularTodo();
}

function togglePagadorDistinto() {
  const mismo = document.getElementById("chk-mismo-pagador").checked;
  const bloque = document.getElementById("bloque-pagador-distinto");
  if (mismo) {
    bloque.classList.add("hidden");
    sincronizarPagador();
  } else {
    bloque.classList.remove("hidden");
  }
  actualizarVistaPrevia();
}

function sincronizarPagador() {
  if (document.getElementById("chk-mismo-pagador").checked) {
    document.getElementById("pag-nombre").value = document.getElementById("org-nombre").value;
    document.getElementById("pag-cuil").value = document.getElementById("org-cuil").value;
  }
  actualizarVistaPrevia();
}

function buscarPersonaPorDni(tipo) {
  const dniInput = document.getElementById(tipo === "org" ? "org-dni" : "pag-dni").value.replace(/\D/g, "").trim();
  if (dniInput.length < 7) return;

  const lista = tipo === "org" ? [...STATE.organizadores, ...STATE.pagadores] : [...STATE.pagadores, ...STATE.organizadores];
  const hallado = lista.find(p => {
    const d = String(p.dni || "").replace(/\D/g, "").trim();
    const c = String(p.cuil || "").replace(/\D/g, "").trim();
    return d === dniInput || (c.length === 11 && c.substring(2, 10).replace(/^0+/, "") === dniInput.replace(/^0+/, ""));
  });

  if (hallado) {
    if (tipo === "org") {
      document.getElementById("org-nombre").value = hallado.nombre || "";
      document.getElementById("org-cuil").value = hallado.cuil || "";
      sincronizarPagador();
    } else {
      document.getElementById("pag-nombre").value = hallado.nombre || "";
      document.getElementById("pag-cuil").value = hallado.cuil || "";
      actualizarVistaPrevia();
    }
  }
}

// ============================================================================
// CÁLCULO FINANCIERO Y VISTA PREVIA EN TIEMPO REAL
// ============================================================================
function obtenerResumenCalculo() {
  const cantDias = parseInt(document.getElementById("srv-dias").value) || 1;
  let maxHorasDia = 0;
  const detallesDias = [];

  for (let i = 1; i <= cantDias; i++) {
    const f = document.getElementById(`dia-fecha-${i}`)?.value || "";
    const hi = document.getElementById(`dia-ini-${i}`)?.value || "22:00";
    const hf = document.getElementById(`dia-fin-${i}`)?.value || "06:00";
    const hrs = calcularHorasEntre(hi, hf);
    if (hrs > maxHorasDia) maxHorasDia = hrs;
    detallesDias.push({ dia: i, fecha: f, inicio: hi, fin: hf, horas: hrs });
  }

  // Mostrar tarjetas según duración máxima
  const cardTriple = document.getElementById("card-turno-triple");
  const cardDoble = document.getElementById("card-turno-doble");

  if (maxHorasDia > 8) {
    cardTriple.classList.remove("hidden");
    cardDoble.classList.remove("hidden");
  } else if (maxHorasDia > 4) {
    cardTriple.classList.add("hidden");
    cardDoble.classList.remove("hidden");
    document.getElementById("jefe-triple").value = 0;
    document.getElementById("sub-triple").value = 0;
  } else {
    cardTriple.classList.add("hidden");
    cardDoble.classList.add("hidden");
    document.getElementById("jefe-triple").value = 0;
    document.getElementById("sub-triple").value = 0;
    document.getElementById("jefe-doble").value = 0;
    document.getElementById("sub-doble").value = 0;
  }

  const jTriple = parseInt(document.getElementById("jefe-triple").value) || 0;
  const sTriple = parseInt(document.getElementById("sub-triple").value) || 0;
  const jDoble  = parseInt(document.getElementById("jefe-doble").value) || 0;
  const sDoble  = parseInt(document.getElementById("sub-doble").value) || 0;
  const jSimple = parseInt(document.getElementById("jefe-simple").value) || 0;
  const sSimple = parseInt(document.getElementById("sub-simple").value) || 0;

  const totalJefes = jTriple + jDoble + jSimple;
  const totalSubs  = sTriple + sDoble + sSimple;

  // Módulos equivalentes (Triple = 3, Doble = 2, Simple = 1)
  const modulosJefe = (jTriple * 3) + (jDoble * 2) + (jSimple * 1);
  const modulosSub  = (sTriple * 3) + (sDoble * 2) + (sSimple * 1);

  const montoAdicionales = ((modulosJefe * STATE.tarifas.precio_jefe) + (modulosSub * STATE.tarifas.precio_sub)) * cantDias;

  const cantMoviles = parseInt(document.getElementById("cant-moviles").value) || 0;
  const kmMovil     = parseFloat(document.getElementById("km-movil").value) || 0;
  const cantMotos   = parseInt(document.getElementById("cant-motos").value) || 0;
  const kmMotos     = parseFloat(document.getElementById("km-motos").value) || 0;

  const litrosGasoil = Math.round(((cantMoviles * kmMovil) / 10) * 100) / 100;
  const litrosNafta  = Math.round(((cantMotos * kmMotos) / 25) * 100) / 100;

  const montoCombustible = ((litrosGasoil * STATE.tarifas.precio_combustible) + (litrosNafta * STATE.tarifas.precio_nafta)) * cantDias;
  const montoCanon       = ((cantMoviles + cantMotos) * STATE.tarifas.precio_canon_recurso) * cantDias;
  const montoTotal       = montoAdicionales + montoCombustible + montoCanon;

  return {
    cantDias,
    maxHorasDia,
    detallesDias,
    jTriple, sTriple,
    jDoble, sDoble,
    jSimple, sSimple,
    totalJefes, totalSubs,
    cantMoviles, kmMovil, litrosGasoil,
    cantMotos, kmMotos, litrosNafta,
    montoAdicionales,
    montoCombustible,
    montoCanon,
    montoTotal
  };
}

function formatearMoneda(valor) {
  return "$" + Number(valor || 0).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function recalcularTodo() {
  const calc = obtenerResumenCalculo();

  document.getElementById("resumen-horas-banner").innerHTML = `
    ⏱️ Duración máxima por jornada: <b>${calc.maxHorasDia} hs</b> | Días: <b>${calc.cantDias}</b> | Total Efectivos: <b>${calc.totalJefes + calc.totalSubs}</b> (${calc.totalJefes} Jefes, ${calc.totalSubs} Subalternos)
  `;

  document.getElementById("monto-total-display").innerText = formatearMoneda(calc.montoTotal);
  document.getElementById("monto-desglose-display").innerText =
    `Adicionales: ${formatearMoneda(calc.montoAdicionales)} | Combustible: ${formatearMoneda(calc.montoCombustible)} | Canon Recursos: ${formatearMoneda(calc.montoCanon)}`;

  actualizarVistaPrevia();
}

function actualizarVistaPrevia() {
  const calc = obtenerResumenCalculo();
  const tipo = document.getElementById("srv-tipo").value;
  const predio = document.getElementById("srv-predio").value.trim() || "(Sin especificar)";
  const org = document.getElementById("org-nombre").value.trim() || "(Sin especificar)";
  const orgCuil = document.getElementById("org-cuil").value.trim() || "-";
  const pag = document.getElementById("pag-nombre").value.trim() || org;
  const pagCuil = document.getElementById("pag-cuil").value.trim() || orgCuil;
  const dep = STATE.usuario ? (STATE.usuario.dependencia || STATE.usuario.Dependencia || "-") : "-";

  const diasTxt = calc.detallesDias.map(d => `Día ${d.dia}: ${d.fecha} (${d.inicio} a ${d.fin})`).join(" | ");

  document.getElementById("vista-previa-expediente").innerHTML = `
    <b>👁️ VISTA PREVIA DEL EXPEDIENTE A GENERAR:</b><br>
    • <b>Dependencia Solicitante:</b> ${dep}<br>
    • <b>Evento y Predio:</b> ${tipo} — <i>${predio}</i><br>
    • <b>Cronograma:</b> ${diasTxt}<br>
    • <b>Organizador:</b> ${org} (CUIL: ${orgCuil}) | <b>Pagador:</b> ${pag} (CUIL: ${pagCuil})<br>
    • <b>Efectivos:</b> Triple (${calc.jTriple}J / ${calc.sTriple}S) · Doble (${calc.jDoble}J / ${calc.sDoble}S) · Simple (${calc.jSimple}J / ${calc.sSimple}S)<br>
    • <b>Recursos:</b> ${calc.cantMoviles} Móviles (${calc.litrosGasoil} L) | ${calc.cantMotos} Motos (${calc.litrosNafta} L)<br>
    • <b>Total Liquidación:</b> <b>${formatearMoneda(calc.montoTotal)}</b>
  `;
}

// ============================================================================
// ENVÍO DE SOLICITUD CON ADJUNTOS EN BASE64
// ============================================================================
function leerArchivoBase64(inputId) {
  return new Promise(resolve => {
    const input = document.getElementById(inputId);
    if (!input || !input.files || input.files.length === 0) {
      resolve({ b64: "", nombre: "", tipo: "" });
      return;
    }
    const file = input.files[0];
    const reader = new FileReader();
    reader.onload = () => {
      const res = reader.result.split(",")[1] || "";
      resolve({ b64: res, nombre: file.name, tipo: file.type });
    };
    reader.onerror = () => resolve({ b64: "", nombre: "", tipo: "" });
    reader.readAsDataURL(file);
  });
}

async function enviarSolicitudServicio() {
  const predio = document.getElementById("srv-predio").value.trim();
  const org = document.getElementById("org-nombre").value.trim();
  const orgCuil = document.getElementById("org-cuil").value.replace(/\D/g, "").trim();
  const pag = document.getElementById("pag-nombre").value.trim() || org;
  const pagCuil = document.getElementById("pag-cuil").value.replace(/\D/g, "").trim() || orgCuil;
  const calc = obtenerResumenCalculo();

  if (!predio || !org || orgCuil.length !== 11) {
    alert("⚠️ Completá Predio, Organizador y un CUIL válido de 11 dígitos.");
    return;
  }
  if (calc.totalJefes + calc.totalSubs === 0) {
    alert("⚠️ Debés asignar al menos 1 efectivo policial.");
    return;
  }

  mostrarLoader("Subiendo documentación y registrando solicitud...");
  try {
    const adjHab = await leerArchivoBase64("file-hab");
    const adjComp = await leerArchivoBase64("file-comp");
    const adjCont = await leerArchivoBase64("file-cont");

    const now = new Date();
    const baseId = `SRV-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${Math.floor(1000 + Math.random() * 9000)}`;

    const dep = STATE.usuario.dependencia || STATE.usuario.Dependencia || "";
    const reg = STATE.usuario.regional || STATE.usuario.Regional || "Unidad Regional Quinta";
    const tipo = document.getElementById("srv-tipo").value;
    const obs = document.getElementById("srv-obs").value.trim();

    for (let idx = 0; idx < calc.detallesDias.length; idx++) {
      const d = calc.detallesDias[idx];
      const idDia = calc.cantDias > 1 ? `${baseId}_D${d.dia}` : baseId;

      const payload = {
        action: "crear_servicio",
        id_servicio: idDia,
        regional: reg,
        dependencia: dep,
        fecha_evento: d.fecha,
        tipo_evento: tipo,
        organizador: org,
        cuil_organizador: orgCuil,
        ubicacion_predio: predio,
        horario: `${d.inicio} a ${d.fin}`,
        horas: d.horas,
        modulos: d.horas > 8 ? 3 : (d.horas > 4 ? 2 : 1),
        cant_jefes: calc.totalJefes,
        cant_subalternos: calc.totalSubs,
        jefes_simples: calc.jSimple,
        subalternos_simples: calc.sSimple,
        jefes_dobles: calc.jDoble,
        subalternos_dobles: calc.sDoble,
        jefes_triples: calc.jTriple,
        subalternos_triples: calc.sTriple,
        cant_moviles: calc.cantMoviles,
        km_movil: calc.kmMovil,
        litros_combustible: calc.litrosGasoil,
        cant_motos: calc.cantMotos,
        km_motos: calc.kmMotos,
        litros_nafta: calc.litrosNafta,
        monto_canon_recursos: Math.round((calc.montoCanon / calc.cantDias) * 100) / 100,
        monto_adicionales: Math.round((calc.montoAdicionales / calc.cantDias) * 100) / 100,
        monto_combustible: Math.round((calc.montoCombustible / calc.cantDias) * 100) / 100,
        monto_total: Math.round((calc.montoTotal / calc.cantDias) * 100) / 100,
        pagador: pag,
        cuil_pagador: pagCuil,
        observaciones: obs,
        estado_central: "🟡 Pendiente",
        archivo_hab_b64: idx === 0 ? adjHab.b64 : "",
        archivo_hab_nombre: adjHab.nombre,
        archivo_hab_tipo: adjHab.tipo,
        archivo_comp_b64: idx === 0 ? adjComp.b64 : "",
        archivo_comp_nombre: adjComp.nombre,
        archivo_comp_tipo: adjComp.tipo,
        archivo_cont_b64: idx === 0 ? adjCont.b64 : "",
        archivo_cont_nombre: adjCont.nombre,
        archivo_cont_tipo: adjCont.tipo
      };

      await apiPost(payload);
    }

    await apiPost({
      action: "registrar_auditoria",
      usuario: STATE.usuario.nombre || STATE.usuario.Nombre,
      accion: "Nueva Solicitud Web",
      detalle: `Expediente ${baseId} (${tipo} - ${predio})`
    });

    alert(`✅ ¡Solicitud ${baseId} enviada correctamente!`);
    await recargarTodo();
  } catch (err) {
    console.error(err);
    alert("Error al enviar la solicitud.");
  } finally {
    ocultarLoader();
  }
}

// ============================================================================
// VISTAS DE LISTADOS (MIS SERVICIOS, ADMIN, ENLACES, ASISTENCIAS)
// ============================================================================
function renderizarMisServicios() {
  const cont = document.getElementById("lista-mis-servicios");
  if (!STATE.usuario) return;

  const miDep = String(STATE.usuario.dependencia || STATE.usuario.Dependencia || "").trim().toLowerCase();
  const filtro = (document.getElementById("filtro-mis-servicios")?.value || "").toLowerCase();

  // Cada usuario con su DNI solo ve los servicios de su dependencia
  const propios = STATE.servicios.filter(s => {
    const depSrv = String(s["Dependencia"] || "").trim().toLowerCase();
    const coincideDep = depSrv === miDep;
    const texto = `${s["ID Servicio"]} ${s["Tipo de Evento"]} ${s["Organizador"]} ${s["Ubicación Predio"]}`.toLowerCase();
    return coincideDep && texto.includes(filtro);
  }).reverse();

  if (propios.length === 0) {
    cont.innerHTML = `<p style="color:#64748b; text-align:center; padding:16px;">No hay servicios registrados en tu dependencia.</p>`;
    return;
  }

  cont.innerHTML = propios.map(s => tarjetaServicioHTML(s, false)).join("");
}

function renderizarPanelAdmin() {
  const cont = document.getElementById("admin-lista-servicios");
  if (!STATE.usuario) return;

  const rol = String(STATE.usuario.rol || STATE.usuario.Rol || "").toLowerCase();
  const esAdmin = rol === "administrador";

  // Poblar selector de dependencias
  const selDep = document.getElementById("admin-filtro-dep");
  const valorActualDep = selDep.value || "TODAS";
  const deps = new Set();
  STATE.servicios.forEach(s => { if (s["Dependencia"]) deps.add(s["Dependencia"]); });
  selDep.innerHTML = `<option value="TODAS">🌐 Todas las Dependencias (Vista Regional)</option>` +
    Array.from(deps).sort().map(d => `<option value="${d}">${d}</option>`).join("");
  selDep.value = Array.from(deps).includes(valorActualDep) ? valorActualDep : "TODAS";

  // KPIs globales
  const total = STATE.servicios.length;
  const pend = STATE.servicios.filter(s => String(s["Estado Central"]).includes("Pendiente")).length;
  const aprob = STATE.servicios.filter(s => String(s["Estado Central"]).includes("Aprobado")).length;
  const rec = STATE.servicios
    .filter(s => String(s["Estado Central"]).includes("Aprobado"))
    .reduce((acc, s) => acc + (parseFloat(String(s["Monto Total"] || "0").replace(/[^0-9.-]/g, "")) || 0), 0);

  document.getElementById("kpi-total").innerText = total;
  document.getElementById("kpi-pendientes").innerText = pend;
  document.getElementById("kpi-aprobados").innerText = aprob;
  document.getElementById("kpi-recaudacion").innerText = formatearMoneda(rec);

  const fDep = selDep.value;
  const fEst = document.getElementById("admin-filtro-estado").value;
  const fTxt = (document.getElementById("admin-filtro-texto").value || "").toLowerCase();

  const filtrados = STATE.servicios.filter(s => {
    if (fDep !== "TODAS" && s["Dependencia"] !== fDep) return false;
    if (fEst !== "TODOS" && !String(s["Estado Central"] || "").includes(fEst)) return false;
    const blob = `${s["ID Servicio"]} ${s["Dependencia"]} ${s["Tipo de Evento"]} ${s["Organizador"]} ${s["Ubicación Predio"]}`.toLowerCase();
    return blob.includes(fTxt);
  }).reverse();

  if (filtrados.length === 0) {
    cont.innerHTML = `<p style="color:#64748b; text-align:center; padding:16px;">No hay expedientes con los filtros seleccionados.</p>`;
    return;
  }

  cont.innerHTML = filtrados.map(s => tarjetaServicioHTML(s, esAdmin)).join("");
}

function tarjetaServicioHTML(s, mostrarControlesAdmin) {
  const id = s["ID Servicio"] || "-";
  const estado = s["Estado Central"] || "🟡 Pendiente";
  const monto = formatearMoneda(parseFloat(String(s["Monto Total"] || "0").replace(/[^0-9.-]/g, "")) || 0);

  const linksAdj = [];
  if (s["Enlace Habilitación"]) linksAdj.push(`<a href="${s["Enlace Habilitación"]}" target="_blank" class="btn btn-outline" style="padding:4px 8px; font-size:0.75rem;">📄 Habilitación</a>`);
  if (s["Enlace Comprobante"]) linksAdj.push(`<a href="${s["Enlace Comprobante"]}" target="_blank" class="btn btn-outline" style="padding:4px 8px; font-size:0.75rem;">🧾 Comprobante</a>`);
  if (s["Enlace Contrato"]) linksAdj.push(`<a href="${s["Enlace Contrato"]}" target="_blank" class="btn btn-outline" style="padding:4px 8px; font-size:0.75rem;">📑 Contrato</a>`);

  const botonesAdmin = mostrarControlesAdmin ? `
    <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:10px; border-top:1px solid #f1f5f9; padding-top:8px;">
      <button class="btn btn-success" style="padding:6px 12px; font-size:0.8rem;" onclick="cambiarEstadoAdmin('${id}', 'aprobar_servicio')">🟢 Aprobar</button>
      <button class="btn btn-danger" style="padding:6px 12px; font-size:0.8rem;" onclick="cambiarEstadoAdmin('${id}', 'rechazar_servicio')">🔴 Rechazar</button>
      <button class="btn btn-primary" style="padding:6px 12px; font-size:0.8rem;" onclick="descargarPdfLiquidacion('${id}')">📥 PDF Liquidación</button>
    </div>
  ` : `
    <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:10px; border-top:1px solid #f1f5f9; padding-top:8px;">
      <button class="btn btn-primary" style="padding:6px 12px; font-size:0.8rem;" onclick="descargarPdfLiquidacion('${id}')">📥 Descargar PDF</button>
    </div>
  `;

  return `
    <div class="card" style="padding:12px; border-left:4px solid ${estado.includes("Aprobado") ? "#1e7e34" : (estado.includes("Rechazado") ? "#dc2626" : "#d97706")};">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:6px;">
        <div>
          <strong style="color:#002060; font-size:0.95rem;">${id}</strong> · <span style="font-weight:600;">${s["Dependencia"] || "-"}</span>
          <div style="font-size:0.84rem; color:#334155; margin-top:2px;">
            <b>${s["Tipo de Evento"] || "-"}</b> en <i>${s["Ubicación Predio"] || "-"}</i>
          </div>
        </div>
        <div style="text-align:right;">
          <span style="font-weight:700; font-size:0.84rem;">${estado}</span>
          <div style="font-weight:800; color:#1e7e34; font-size:0.95rem;">${monto}</div>
        </div>
      </div>
      <div style="font-size:0.8rem; color:#64748b; margin-top:6px;">
        📅 ${s["Fecha Evento"] || "-"} (${s["Horario"] || "-"}) · 👤 Org: ${s["Organizador"] || "-"} · 👮‍♂️ ${s["Cant Jefes"] || 0}J / ${s["Cant Subalternos"] || 0}S
      </div>
      ${linksAdj.length > 0 ? `<div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:8px;">${linksAdj.join("")}</div>` : ""}
      ${botonesAdmin}
    </div>
  `;
}

async function cambiarEstadoAdmin(idServicio, accion) {
  if (!confirm(`¿Confirmás ${accion === "aprobar_servicio" ? "APROBAR" : "RECHAZAR"} el expediente ${idServicio}?`)) return;
  mostrarLoader("Actualizando estado...");
  const res = await apiPost({ action: accion, id_servicio: idServicio });
  if (res.status === "success") {
    await apiPost({
      action: "registrar_auditoria",
      usuario: STATE.usuario.nombre || STATE.usuario.Nombre,
      accion: accion === "aprobar_servicio" ? "Aprobación Central" : "Rechazo Central",
      detalle: `Expediente ${idServicio}`
    });
    await recargarTodo();
  } else {
    ocultarLoader();
    alert("Error: " + res.message);
  }
}

// ============================================================================
// ENLACES DE ASISTENCIA DIGITAL Y WHATSAPP
// ============================================================================
function renderizarEnlacesAsistencia() {
  const cont = document.getElementById("lista-enlaces-aprobados");
  if (!STATE.usuario) return;

  const rol = String(STATE.usuario.rol || STATE.usuario.Rol || "").toLowerCase();
  const miDep = String(STATE.usuario.dependencia || STATE.usuario.Dependencia || "").trim().toLowerCase();

  const aprobados = STATE.servicios.filter(s => {
    const esAprob = String(s["Estado Central"] || "").includes("Aprobado");
    if (!esAprob) return false;
    if (rol === "administrador") return true;
    return String(s["Dependencia"] || "").trim().toLowerCase() === miDep;
  }).reverse();

  if (aprobados.length === 0) {
    cont.innerHTML = `<p style="color:#64748b; text-align:center; padding:14px;">No hay servicios aprobados disponibles para asistencia.</p>`;
    return;
  }

  cont.innerHTML = aprobados.map(s => {
    const id = s["ID Servicio"];
    const urlAsist = s["Enlace Asistencia"] || `${URL_APPS_SCRIPT}?id_servicio=${encodeURIComponent(id)}`;
    const qrImg = `https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(urlAsist)}`;
    const msgWa = encodeURIComponent(`👮‍♂️ *POLICÍA DE LA RIOJA - ASISTENCIA DIGITAL*\nServicio: *${id}* (${s["Tipo de Evento"]})\nPredio: ${s["Ubicación Predio"]}\nFecha: ${s["Fecha Evento"]} (${s["Horario"]})\n\n📲 Registrá tu asistencia y firma aquí:\n${urlAsist}`);

    return `
      <div class="card" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <div style="flex:1; min-width:220px;">
          <strong style="color:#002060;">${id} — ${s["Tipo de Evento"]}</strong>
          <div style="font-size:0.82rem; color:#475569; margin:4px 0;">
            📍 ${s["Ubicación Predio"]} · 📅 ${s["Fecha Evento"]} (${s["Horario"]})
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:8px;">
            <a href="https://wa.me/?text=${msgWa}" target="_blank" class="btn btn-whatsapp" style="font-size:0.8rem; padding:7px 12px;">
              📲 Enviar por WhatsApp
            </a>
            <button class="btn btn-outline" style="font-size:0.8rem; padding:7px 12px;" onclick="navigator.clipboard.writeText('${urlAsist}'); alert('Enlace copiado');">
              📋 Copiar Enlace
            </button>
          </div>
        </div>
        <div style="text-align:center;">
          <img src="${qrImg}" alt="QR Asistencia" style="width:110px; height:110px; border:1px solid #cbd5e1; border-radius:8px; padding:4px;" />
          <div style="font-size:0.7rem; color:#64748b;">QR Fichaje</div>
        </div>
      </div>
    `;
  }).join("");
}

function renderizarTablaAsistencias() {
  const sel = document.getElementById("filtro-asistencia-servicio");
  const tbody = document.getElementById("tbody-asistencias");
  const valActual = sel.value || "TODOS";

  const ids = new Set(STATE.asistencia.map(a => a["ID Servicio"]).filter(Boolean));
  sel.innerHTML = `<option value="TODOS">Todos los Servicios (${STATE.asistencia.length} registros)</option>` +
    Array.from(ids).map(id => `<option value="${id}">${id}</option>`).join("");
  sel.value = Array.from(ids).includes(valActual) ? valActual : "TODOS";

  const filtrados = STATE.asistencia.filter(a => sel.value === "TODOS" || a["ID Servicio"] === sel.value).reverse();

  tbody.innerHTML = filtrados.map(a => `
    <tr>
      <td><b>${a["ID Servicio"] || "-"}</b></td>
      <td>${a["Jerarquía"] || "-"}</td>
      <td>${a["Apellido y Nombre"] || "-"}</td>
      <td>${a["DNI"] || "-"}</td>
      <td>${a["Puesto Asignado"] || "-"}</td>
      <td>${a["Fecha Hora Fichaje"] || "-"}</td>
      <td>${a["Firma_Base64"] ? `<img src="${a["Firma_Base64"]}" style="height:34px; border:1px solid #e2e8f0; border-radius:4px;" />` : "-"}</td>
    </tr>
  `).join("");
}

// ============================================================================
// CONFIGURACIÓN, USUARIOS Y AUDITORÍA (SOLO ADMINISTRADOR)
// ============================================================================
function renderizarConfiguracionYUsuarios() {
  const btnMant = document.getElementById("btn-toggle-mantenimiento");
  if (STATE.mantenimiento) {
    btnMant.innerText = "🔴 DESACTIVAR MODO MANTENIMIENTO";
    btnMant.className = "btn btn-danger btn-block";
  } else {
    btnMant.innerText = "🟢 ACTIVAR MODO MANTENIMIENTO";
    btnMant.className = "btn btn-primary btn-block";
  }

  document.getElementById("cfg-jefe").value = STATE.tarifas.precio_jefe;
  document.getElementById("cfg-sub").value = STATE.tarifas.precio_sub;
  document.getElementById("cfg-gasoil").value = STATE.tarifas.precio_combustible;
  document.getElementById("cfg-nafta").value = STATE.tarifas.precio_nafta;
  document.getElementById("cfg-canon").value = STATE.tarifas.precio_canon_recurso;

  document.getElementById("tbody-usuarios").innerHTML = STATE.usuarios.map(u => {
    const dni = u.dni || u.DNI || "";
    return `
      <tr>
        <td><b>${dni}</b></td>
        <td>${u.nombre || u.Nombre || ""}</td>
        <td>${u.dependencia || u.Dependencia || ""}</td>
        <td>${u.rol || u.Rol || ""}</td>
        <td>
          <button class="btn btn-outline" style="padding:3px 7px; font-size:0.72rem;" onclick="resetearClaveUsr('${dni}')">
            🔄 Reset 1234
          </button>
        </td>
      </tr>
    `;
  }).join("");

  document.getElementById("tbody-auditoria").innerHTML = [...STATE.auditoria].reverse().slice(0, 80).map(a => `
    <tr>
      <td>${a["Fecha Hora"] || "-"}</td>
      <td><b>${a["Usuario"] || "-"}</b></td>
      <td>${a["Accion"] || "-"}</td>
      <td>${a["Detalle"] || "-"}</td>
    </tr>
  `).join("");
}

async function alternarMantenimiento() {
  const nuevoEstado = STATE.mantenimiento ? "INACTIVO" : "ACTIVO";
  mostrarLoader("Actualizando modo mantenimiento...");
  const res = await apiPost({ action: "toggle_mantenimiento", estado: nuevoEstado });
  if (res.status === "success") {
    await recargarTodo();
  } else {
    ocultarLoader();
    alert("Error: " + res.message);
  }
}

async function guardarTarifas(e) {
  e.preventDefault();
  mostrarLoader("Guardando tarifas...");
  const res = await apiPost({
    action: "guardar_tarifas",
    precio_jefe: parseFloat(document.getElementById("cfg-jefe").value),
    precio_sub: parseFloat(document.getElementById("cfg-sub").value),
    precio_combustible: parseFloat(document.getElementById("cfg-gasoil").value),
    precio_nafta: parseFloat(document.getElementById("cfg-nafta").value),
    precio_canon_recurso: parseFloat(document.getElementById("cfg-canon").value)
  });
  if (res.status === "success") {
    alert("✅ Tarifas actualizadas.");
    await recargarTodo();
  } else {
    ocultarLoader();
    alert("Error: " + res.message);
  }
}

async function guardarUsuario(e) {
  e.preventDefault();
  mostrarLoader("Guardando usuario...");
  const res = await apiPost({
    action: "crear_usuario",
    dni: document.getElementById("usr-dni").value.replace(/\D/g, "").trim(),
    nombre: document.getElementById("usr-nombre").value.trim(),
    regional: document.getElementById("usr-regional").value.trim(),
    dependencia: document.getElementById("usr-dependencia").value.trim(),
    rol: document.getElementById("usr-rol").value
  });
  if (res.status === "success") {
    alert("✅ Usuario guardado correctamente.");
    document.getElementById("usr-dni").value = "";
    document.getElementById("usr-nombre").value = "";
    await recargarTodo();
  } else {
    ocultarLoader();
    alert("Error: " + res.message);
  }
}

async function resetearClaveUsr(dni) {
  if (!confirm(`¿Blanquear la contraseña del DNI ${dni} a "1234"?`)) return;
  mostrarLoader("Blanqueando contraseña...");
  const res = await apiPost({ action: "resetear_password", dni: dni });
  if (res.status === "success") {
    alert("✅ Contraseña restablecida a 1234.");
    await recargarTodo();
  } else {
    ocultarLoader();
    alert("Error: " + res.message);
  }
}

// ============================================================================
// GENERACIÓN DE PDF DE LIQUIDACIÓN EN EL NAVEGADOR (jsPDF)
// ============================================================================
function descargarPdfLiquidacion(idServicio) {
  const s = STATE.servicios.find(item => item["ID Servicio"] === idServicio);
  if (!s) return;

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();

  doc.setFillColor(0, 32, 96);
  doc.rect(0, 0, 210, 28, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.setFont("helvetica", "bold");
  doc.text("POLICÍA DE LA PROVINCIA DE LA RIOJA", 105, 11, { align: "center" });
  doc.setFontSize(9.5);
  doc.setFont("helvetica", "normal");
  doc.text("UNIDAD REGIONAL QUINTA - LIQUIDACIÓN DE SERVICIO ADICIONAL", 105, 19, { align: "center" });

  doc.setTextColor(20, 20, 20);
  doc.setFontSize(11);
  doc.setFont("helvetica", "bold");
  doc.text(`EXPEDIENTE N°: ${s["ID Servicio"] || "-"}`, 14, 38);
  doc.text(`ESTADO: ${String(s["Estado Central"] || "").replace(/[^\w\sÁÉÍÓÚáéíóú]/g, "")}`, 140, 38);

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  const lineas = [
    `Dependencia: ${s["Dependencia"] || "-"}`,
    `Tipo de Evento: ${s["Tipo de Evento"] || "-"}`,
    `Predio / Ubicación: ${s["Ubicación Predio"] || "-"}`,
    `Fecha y Horario: ${s["Fecha Evento"] || "-"} (${s["Horario"] || "-"})`,
    `Organizador: ${s["Organizador"] || "-"} (CUIL: ${s["CUIL Organizador"] || "-"})`,
    `Responsable de Pago: ${s["Pagador"] || "-"} (CUIL: ${s["CUIL Pagador"] || "-"})`,
    `Efectivos Asignados: ${s["Cant Jefes"] || 0} Jefes / ${s["Cant Subalternos"] || 0} Subalternos`,
    `Recursos Logísticos: ${s["Cant Moviles"] || 0} Móviles (${s["Litros Combustible"] || 0} L) | ${s["Cant Motos"] || 0} Motos (${s["Litros Nafta"] || 0} L)`,
    `Monto Adicionales: $${s["Monto Adicionales"] || "0"}`,
    `Monto Combustible: $${s["Monto Combustible"] || "0"}`,
    `Monto Canon Recursos: $${s["Monto Canon Recursos"] || "0"}`
  ];

  let y = 48;
  lineas.forEach(l => {
    doc.text(l, 14, y);
    y += 8;
  });

  doc.setFillColor(240, 248, 242);
  doc.rect(14, y + 4, 182, 14, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(`TOTAL A ABONAR: $${s["Monto Total"] || "0"}`, 105, y + 13, { align: "center" });

  doc.save(`Liquidacion_${idServicio}.pdf`);
}
