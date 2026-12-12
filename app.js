// ============================================================================
// CONFIGURACIÓN DE CONEXIÓN AL BACKEND (APPS SCRIPT DE COPIA DE PRUEBAS)
// ============================================================================
const URL_APPS_SCRIPT = "https://script.google.com/macros/s/AKfycbyPbhLLzoJFUiRpZkgme3hm1PByBR96LjkUMW6hD2AaaT22QRz7Td7TE8tCRmA9d2degA/exec";

const ITEMS_POR_PAGINA = 10;
let paginaAdmin = 1;
let paginaMisServicios = 1;
let paginaAsistencias = 1;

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
// INICIALIZACIÓN, ICONOS Y NOTIFICACIONES FLOTANTES (TOASTS)
// ============================================================================
window.addEventListener("DOMContentLoaded", async () => {
  activarIconos();
  renderizarDiasHorario();
  await recargarTodo(true);
});

function activarIconos() {
  if (window.lucide) {
    window.lucide.createIcons();
  }
}

function notificar(mensaje, tipo = "info") {
  const cont = document.getElementById("toast-container");
  const toast = document.createElement("div");
  toast.className = `toast ${tipo}`;
  const icono = tipo === "success" ? "check-circle-2" : (tipo === "error" ? "alert-circle" : (tipo === "warn" ? "alert-triangle" : "info"));
  toast.innerHTML = `<i data-lucide="${icono}" class="icon-sm"></i><span>${mensaje}</span>`;
  cont.appendChild(toast);
  activarIconos();
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(30px)";
    toast.style.transition = "all 0.25s ease";
    setTimeout(() => toast.remove(), 260);
  }, 3600);
}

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
      if (!esInicio) notificar("Datos sincronizados correctamente.", "success");
    } else {
      notificar("Error al leer datos: " + (res.message || "Desconocido"), "error");
    }
  } catch (err) {
    console.error(err);
    notificar("No se pudo conectar con Google Apps Script.", "error");
  } finally {
    ocultarLoader();
    activarIconos();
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

  const alertLogin = document.getElementById("alert-mantenimiento-login");
  if (STATE.mantenimiento) alertLogin.classList.remove("hidden");
  else alertLogin.classList.add("hidden");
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
// FORMATEO DE FECHA ARGENTINA (DD/MM/YYYY) Y GENERACIÓN DE ID OFICIAL R5-...
// ============================================================================
function formatearFechaArg(fechaIso) {
  if (!fechaIso) return "";
  if (fechaIso.includes("/")) return fechaIso;
  const partes = fechaIso.split("-");
  if (partes.length !== 3) return fechaIso;
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function generarIdServicioOficial(dependencia, fechaIso) {
  // Extrae prefijo de 4 letras de la dependencia (ej. "Comisaria Olta" -> "COMI", "Chamical" -> "CHAM")
  const limpia = String(dependencia || "UR5")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z]/g, "").toUpperCase();
  const prefijoDep = (limpia.substring(0, 4) || "DEP0").padEnd(4, "X");

  // Fecha en formato DDMMAA (ej. "2026-12-12" -> "121226")
  let dd = "01", mm = "01", aa = "26";
  if (fechaIso && fechaIso.includes("-")) {
    const [anio, mes, dia] = fechaIso.split("-");
    dd = dia.padStart(2, "0");
    mm = mes.padStart(2, "0");
    aa = anio.slice(-2);
  }
  const basePrefijo = `R5-${prefijoDep}-${dd}${mm}${aa}-`;

  // Buscar el correlativo más alto existente con ese mismo prefijo
  let maxNum = 0;
  STATE.servicios.forEach(s => {
    const idExist = String(s["ID Servicio"] || "").trim();
    if (idExist.startsWith(basePrefijo)) {
      const resto = idExist.slice(basePrefijo.length).split("_")[0];
      const num = parseInt(resto, 10);
      if (!isNaN(num) && num > maxNum) maxNum = num;
    }
  });

  const siguiente = String(maxNum + 1).padStart(2, "0");
  return `${basePrefijo}${siguiente}`;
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
    errEl.innerText = "DNI no registrado en el sistema.";
    return;
  }

  const clavePers = String(usr["clave personal"] || usr["Clave Personal"] || "").trim();
  const claveProv = String(usr["clave"] || usr["Clave"] || "1234").trim();
  const rol = String(usr.rol || usr.Rol || "Colaborador").trim();

  if (STATE.mantenimiento && rol.toLowerCase() !== "administrador") {
    errEl.innerText = "Sistema en Mantenimiento. Solo el Administrador puede ingresar.";
    return;
  }

  if (clavePers !== "") {
    if (pass !== clavePers) {
      errEl.innerText = "Contraseña incorrecta.";
      return;
    }
    iniciarSesionUsuario(usr);
  } else {
    if (pass !== claveProv) {
      errEl.innerText = "Clave provisoria incorrecta.";
      return;
    }
    STATE.usuario = usr;
    document.getElementById("view-login").classList.add("hidden");
    document.getElementById("view-cambiar-clave").classList.remove("hidden");
    activarIconos();
  }
}

async function guardarNuevaClavePersonal(e) {
  e.preventDefault();
  const p1 = document.getElementById("new-pass-1").value.trim();
  const p2 = document.getElementById("new-pass-2").value.trim();
  if (p1 !== p2) {
    notificar("Las contraseñas no coinciden.", "warn");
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
    notificar("Contraseña personal actualizada.", "success");
    iniciarSesionUsuario(STATE.usuario);
  } else {
    notificar("Error: " + res.message, "error");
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
  const reg = usr.regional || usr.Regional || "Regional Quinta";

  document.getElementById("user-info-text").innerText = `${nombre} (${rol})`;
  document.getElementById("user-dep-text").innerText = `${reg} — ${dep}`;

  construirMenuPorRol(rol);
  refrescarVistasUsuarioLogueado();
  notificar(`Bienvenido/a, ${nombre}`, "success");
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
      { id: "tab-admin", icon: "landmark", label: "Gestión Central" },
      { id: "tab-asistencias", icon: "folder-check", label: "Asistencias" },
      { id: "tab-enlaces", icon: "qr-code", label: "Enlaces / QR" },
      { id: "tab-cargar", icon: "file-plus-2", label: "Cargar Servicio" },
      { id: "tab-config", icon: "settings", label: "Configuración" }
    ];
  } else if (r === "observador") {
    tabs = [
      { id: "tab-admin", icon: "landmark", label: "Consulta Regional" },
      { id: "tab-asistencias", icon: "folder-check", label: "Asistencias" }
    ];
  } else {
    tabs = [
      { id: "tab-cargar", icon: "file-plus-2", label: "Nuevo Servicio" },
      { id: "tab-mis-servicios", icon: "folder-kanban", label: "Mis Servicios" },
      { id: "tab-enlaces", icon: "qr-code", label: "Asistencia / QR" }
    ];
  }

  nav.innerHTML = tabs.map((t, i) => `
    <button class="nav-tab ${i === 0 ? "active" : ""}" onclick="seleccionarTab('${t.id}', this)">
      <i data-lucide="${t.icon}" class="icon-sm"></i> ${t.label}
    </button>
  `).join("");

  if (tabs.length > 0) {
    seleccionarTab(tabs[0].id, nav.querySelector(".nav-tab"));
  }
  activarIconos();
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
  renderizarPanelAdmin(true);
  poblarSelectorEnlaces();
  renderizarCarpetasAsistencias();
  renderizarConfiguracionYUsuarios();
  activarIconos();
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
          <label>Fecha Día ${i} *</label>
          <input type="date" id="dia-fecha-${i}" value="${hoy}" onchange="recalcularTodo()" />
        </div>
        <div class="form-group" style="margin:0;">
          <label>Hora Inicio Día ${i}</label>
          <input type="time" id="dia-ini-${i}" value="22:00" onchange="recalcularTodo()" />
        </div>
        <div class="form-group" style="margin:0;">
          <label>Hora Fin Día ${i}</label>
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
  if (minFin <= minIni) minFin += 24 * 60;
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
    notificar("Datos completados desde agenda.", "info");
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
    cantDias, maxHorasDia, detallesDias,
    jTriple, sTriple, jDoble, sDoble, jSimple, sSimple,
    totalJefes, totalSubs,
    cantMoviles, kmMovil, litrosGasoil,
    cantMotos, kmMotos, litrosNafta,
    montoAdicionales, montoCombustible, montoCanon, montoTotal
  };
}

function formatearMoneda(valor) {
  return "$" + Number(valor || 0).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function recalcularTodo() {
  const calc = obtenerResumenCalculo();

  document.getElementById("resumen-horas-banner").innerHTML = `
    <i data-lucide="clock" class="icon-sm"></i> Duración máxima por jornada: <b>${calc.maxHorasDia} hs</b> | Días: <b>${calc.cantDias}</b> | Total Efectivos: <b>${calc.totalJefes + calc.totalSubs}</b> (${calc.totalJefes} Jefes, ${calc.totalSubs} Subalternos)
  `;

  document.getElementById("monto-total-display").innerText = formatearMoneda(calc.montoTotal);
  document.getElementById("monto-desglose-display").innerText =
    `Adicionales: ${formatearMoneda(calc.montoAdicionales)} | Combustible: ${formatearMoneda(calc.montoCombustible)} | Canon Recursos: ${formatearMoneda(calc.montoCanon)}`;

  actualizarVistaPrevia();
  activarIconos();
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
  const idPreview = generarIdServicioOficial(dep, calc.detallesDias[0]?.fecha);

  const diasTxt = calc.detallesDias.map(d => `Día ${d.dia}: ${formatearFechaArg(d.fecha)} (${d.inicio} a ${d.fin})`).join(" | ");

  document.getElementById("vista-previa-expediente").innerHTML = `
    <b>VISTA PREVIA DEL EXPEDIENTE (${idPreview}):</b><br>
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
    notificar("Completá Predio, Organizador y un CUIL válido de 11 dígitos.", "warn");
    return;
  }
  if (calc.totalJefes + calc.totalSubs === 0) {
    notificar("Debés asignar al menos 1 efectivo policial.", "warn");
    return;
  }

  mostrarLoader("Subiendo documentación y registrando solicitud...");
  try {
    const adjHab = await leerArchivoBase64("file-hab");
    const adjComp = await leerArchivoBase64("file-comp");
    const adjCont = await leerArchivoBase64("file-cont");

    const dep = STATE.usuario.dependencia || STATE.usuario.Dependencia || "";
    const reg = STATE.usuario.regional || STATE.usuario.Regional || "Regional Quinta";
    const tipo = document.getElementById("srv-tipo").value;
    const obs = document.getElementById("srv-obs").value.trim();

    const baseId = generarIdServicioOficial(dep, calc.detallesDias[0]?.fecha);

    for (let idx = 0; idx < calc.detallesDias.length; idx++) {
      const d = calc.detallesDias[idx];
      const idDia = calc.cantDias > 1 ? `${baseId}_D${d.dia}` : baseId;

      const payload = {
        action: "crear_servicio",
        id_servicio: idDia,
        regional: reg,
        dependencia: dep,
        fecha_evento: formatearFechaArg(d.fecha),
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

    notificar(`Solicitud ${baseId} enviada correctamente.`, "success");
    await recargarTodo();
  } catch (err) {
    console.error(err);
    notificar("Error al enviar la solicitud.", "error");
  } finally {
    ocultarLoader();
  }
}

// ============================================================================
// TARJETAS COMPACTAS DESPLEGABLES Y PAGINACIÓN (MIS SERVICIOS Y ADMIN)
// ============================================================================
function renderizarPaginacion(contenedorId, totalItems, paginaActual, callbackNombre) {
  const cont = document.getElementById(contenedorId);
  const totalPaginas = Math.max(1, Math.ceil(totalItems / ITEMS_POR_PAGINA));
  if (totalPaginas <= 1) {
    cont.innerHTML = "";
    return;
  }
  cont.innerHTML = `
    <button class="btn btn-outline" style="padding:5px 10px; font-size:0.78rem;" ${paginaActual <= 1 ? "disabled" : ""} onclick="${callbackNombre}(${paginaActual - 1})">
      ← Anterior
    </button>
    <span class="page-info">Página ${paginaActual} de ${totalPaginas} (${totalItems} registros)</span>
    <button class="btn btn-outline" style="padding:5px 10px; font-size:0.78rem;" ${paginaActual >= totalPaginas ? "disabled" : ""} onclick="${callbackNombre}(${paginaActual + 1})">
      Siguiente →
    </button>
  `;
}

function cambiarPaginaMisServicios(nuevaPag) {
  paginaMisServicios = nuevaPag;
  renderizarMisServicios();
}

function cambiarPaginaAdmin(nuevaPag) {
  paginaAdmin = nuevaPag;
  renderizarPanelAdmin(false);
}

function cambiarPaginaAsistencias(nuevaPag) {
  paginaAsistencias = nuevaPag;
  renderizarCarpetasAsistencias();
}

function toggleAcordeon(elHeader) {
  const item = elHeader.closest(".accordion-item");
  item.classList.toggle("open");
}

function tarjetaAcordeonServicioHTML(s, mostrarControlesAdmin) {
  const id = s["ID Servicio"] || "-";
  const estado = s["Estado Central"] || "🟡 Pendiente";
  const claseEst = estado.includes("Aprobado") ? "est-aprobado" : (estado.includes("Rechazado") ? "est-rechazado" : "est-pendiente");
  const monto = formatearMoneda(parseFloat(String(s["Monto Total"] || "0").replace(/[^0-9.-]/g, "")) || 0);

  const linksAdj = [];
  if (s["Enlace Habilitación"]) linksAdj.push(`<a href="${s["Enlace Habilitación"]}" target="_blank" class="btn btn-outline" style="padding:4px 8px; font-size:0.75rem;"><i data-lucide="file-text" class="icon-xs"></i> Habilitación</a>`);
  if (s["Enlace Comprobante"]) linksAdj.push(`<a href="${s["Enlace Comprobante"]}" target="_blank" class="btn btn-outline" style="padding:4px 8px; font-size:0.75rem;"><i data-lucide="receipt" class="icon-xs"></i> Comprobante</a>`);
  if (s["Enlace Contrato"]) linksAdj.push(`<a href="${s["Enlace Contrato"]}" target="_blank" class="btn btn-outline" style="padding:4px 8px; font-size:0.75rem;"><i data-lucide="file-check" class="icon-xs"></i> Contrato</a>`);

  const botonesAccion = mostrarControlesAdmin ? `
    <button class="btn btn-success" style="padding:6px 12px; font-size:0.8rem;" onclick="cambiarEstadoAdmin('${id}', 'aprobar_servicio')">
      <i data-lucide="check" class="icon-xs"></i> Aprobar
    </button>
    <button class="btn btn-danger" style="padding:6px 12px; font-size:0.8rem;" onclick="cambiarEstadoAdmin('${id}', 'rechazar_servicio')">
      <i data-lucide="x" class="icon-xs"></i> Rechazar
    </button>
    <button class="btn btn-primary" style="padding:6px 12px; font-size:0.8rem;" onclick="descargarPdfLiquidacion('${id}')">
      <i data-lucide="download" class="icon-xs"></i> PDF Liquidación
    </button>
  ` : `
    <button class="btn btn-primary" style="padding:6px 12px; font-size:0.8rem;" onclick="descargarPdfLiquidacion('${id}')">
      <i data-lucide="download" class="icon-xs"></i> Descargar PDF
    </button>
  `;

  return `
    <div class="accordion-item ${claseEst}">
      <div class="accordion-header" onclick="toggleAcordeon(this)">
        <div class="accordion-main-info">
          <div class="accordion-top-line">
            <span class="accordion-id">${id}</span>
            <span class="accordion-dep">${s["Dependencia"] || "-"}</span>
            <span style="font-weight:600; font-size:0.82rem; color:#1e293b;">${s["Tipo de Evento"] || "-"}</span>
          </div>
          <div class="accordion-sub-line">
            📅 ${formatearFechaArg(s["Fecha Evento"] || "-")} (${s["Horario"] || "-"}) · 📍 ${s["Ubicación Predio"] || "-"} · 👤 ${s["Organizador"] || "-"}
          </div>
        </div>
        <div class="accordion-right">
          <div>
            <div style="font-weight:700; font-size:0.78rem;">${estado}</div>
            <div style="font-weight:800; color:#1e7e34; font-size:0.9rem;">${monto}</div>
          </div>
          <i data-lucide="chevron-down" class="icon-sm chevron-icon"></i>
        </div>
      </div>

      <div class="accordion-body">
        <div class="grid-2" style="font-size:0.82rem; color:#334155; margin-bottom:8px;">
          <div>
            <b>Organizador:</b> ${s["Organizador"] || "-"} (CUIL: ${s["CUIL Organizador"] || "-"})<br>
            <b>Pagador:</b> ${s["Pagador"] || "-"} (CUIL: ${s["CUIL Pagador"] || "-"})<br>
            <b>Observaciones:</b> ${s["Observaciones"] || "Sin observaciones"}
          </div>
          <div>
            <b>Efectivos:</b> ${s["Cant Jefes"] || 0} Jefes / ${s["Cant Subalternos"] || 0} Subalternos<br>
            <b>Recursos:</b> ${s["Cant Moviles"] || 0} Móviles (${s["Litros Combustible"] || 0} L) | ${s["Cant Motos"] || 0} Motos (${s["Litros Nafta"] || 0} L)<br>
            <b>Desglose:</b> Adic. $${s["Monto Adicionales"] || 0} | Comb. $${s["Monto Combustible"] || 0} | Canon $${s["Monto Canon Recursos"] || 0}
          </div>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center; padding-top:8px; border-top:1px solid #e2e8f0;">
          ${linksAdj.join("")}
          ${botonesAccion}
        </div>
      </div>
    </div>
  `;
}

function renderizarMisServicios() {
  const cont = document.getElementById("lista-mis-servicios");
  if (!STATE.usuario) return;

  const miDep = String(STATE.usuario.dependencia || STATE.usuario.Dependencia || "").trim().toLowerCase();
  const filtro = (document.getElementById("filtro-mis-servicios")?.value || "").toLowerCase();

  const propios = STATE.servicios.filter(s => {
    const depSrv = String(s["Dependencia"] || "").trim().toLowerCase();
    const texto = `${s["ID Servicio"]} ${s["Tipo de Evento"]} ${s["Organizador"]} ${s["Ubicación Predio"]}`.toLowerCase();
    return depSrv === miDep && texto.includes(filtro);
  }).reverse();

  if (propios.length === 0) {
    cont.innerHTML = `<p style="color:#64748b; text-align:center; padding:16px;">No hay servicios registrados en tu dependencia.</p>`;
    document.getElementById("paginacion-mis-servicios").innerHTML = "";
    return;
  }

  const inicio = (paginaMisServicios - 1) * ITEMS_POR_PAGINA;
  const paginaItems = propios.slice(inicio, inicio + ITEMS_POR_PAGINA);

  cont.innerHTML = paginaItems.map(s => tarjetaAcordeonServicioHTML(s, false)).join("");
  renderizarPaginacion("paginacion-mis-servicios", propios.length, paginaMisServicios, "cambiarPaginaMisServicios");
  activarIconos();
}

function animarNumeroKPI(elId, valorFinal, esMoneda = false) {
  const el = document.getElementById(elId);
  if (!el) return;
  const duracion = 450;
  const pasos = 20;
  let actual = 0;
  const incremento = valorFinal / pasos;
  const timer = setInterval(() => {
    actual += incremento;
    if (actual >= valorFinal) {
      actual = valorFinal;
      clearInterval(timer);
    }
    el.innerText = esMoneda ? formatearMoneda(actual) : Math.round(actual);
  }, duracion / pasos);
}

function renderizarPanelAdmin(animarKpis = false) {
  const cont = document.getElementById("admin-lista-servicios");
  if (!STATE.usuario) return;

  const rol = String(STATE.usuario.rol || STATE.usuario.Rol || "").toLowerCase();
  const esAdmin = rol === "administrador";

  const selDep = document.getElementById("admin-filtro-dep");
  const valorActualDep = selDep.value || "TODAS";
  const deps = new Set();
  STATE.servicios.forEach(s => { if (s["Dependencia"]) deps.add(s["Dependencia"]); });
  selDep.innerHTML = `<option value="TODAS">Todas las Dependencias (Vista Regional)</option>` +
    Array.from(deps).sort().map(d => `<option value="${d}">${d}</option>`).join("");
  selDep.value = Array.from(deps).includes(valorActualDep) ? valorActualDep : "TODAS";

  const total = STATE.servicios.length;
  const pend = STATE.servicios.filter(s => String(s["Estado Central"]).includes("Pendiente")).length;
  const aprob = STATE.servicios.filter(s => String(s["Estado Central"]).includes("Aprobado")).length;
  const rec = STATE.servicios
    .filter(s => String(s["Estado Central"]).includes("Aprobado"))
    .reduce((acc, s) => acc + (parseFloat(String(s["Monto Total"] || "0").replace(/[^0-9.-]/g, "")) || 0), 0);

  if (animarKpis) {
    animarNumeroKPI("kpi-total", total, false);
    animarNumeroKPI("kpi-pendientes", pend, false);
    animarNumeroKPI("kpi-aprobados", aprob, false);
    animarNumeroKPI("kpi-recaudacion", rec, true);
  } else {
    document.getElementById("kpi-total").innerText = total;
    document.getElementById("kpi-pendientes").innerText = pend;
    document.getElementById("kpi-aprobados").innerText = aprob;
    document.getElementById("kpi-recaudacion").innerText = formatearMoneda(rec);
  }

  const fDep = selDep.value;
  const fEst = document.getElementById("admin-filtro-estado").value;
  const fTxt = (document.getElementById("admin-filtro-texto").value || "").toLowerCase();

  const filtrados = STATE.servicios.filter(s => {
    if (fDep !== "TODAS" && s["Dependencia"] !== fDep) return false;
    if (fEst !== "TODOS" && !String(s["Estado Central"] || "").includes(fEst)) return false;
    const blob = `${s["ID Servicio"]} ${s["Dependencia"]} ${s["Tipo de Evento"]} ${s["Organizador"]} ${s["Ubicación Predio"]}`.toLowerCase();
    return blob.includes(fTxt);
  }).reverse();

  document.getElementById("contador-resultados-admin").innerText = `${filtrados.length} expedientes encontrados`;

  if (filtrados.length === 0) {
    cont.innerHTML = `<p style="color:#64748b; text-align:center; padding:16px;">No hay expedientes con los filtros seleccionados.</p>`;
    document.getElementById("paginacion-admin").innerHTML = "";
    return;
  }

  const inicio = (paginaAdmin - 1) * ITEMS_POR_PAGINA;
  const paginaItems = filtrados.slice(inicio, inicio + ITEMS_POR_PAGINA);

  cont.innerHTML = paginaItems.map(s => tarjetaAcordeonServicioHTML(s, esAdmin)).join("");
  renderizarPaginacion("paginacion-admin", filtrados.length, paginaAdmin, "cambiarPaginaAdmin");
  activarIconos();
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
    notificar(`Expediente ${idServicio} actualizado.`, "success");
    await recargarTodo();
  } else {
    ocultarLoader();
    notificar("Error: " + res.message, "error");
  }
}

// ============================================================================
// ENLACES DE ASISTENCIA DIGITAL Y WHATSAPP (CON SELECTOR DE EVENTO)
// ============================================================================
function poblarSelectorEnlaces() {
  const sel = document.getElementById("select-servicio-enlace");
  if (!sel || !STATE.usuario) return;

  const rol = String(STATE.usuario.rol || STATE.usuario.Rol || "").toLowerCase();
  const miDep = String(STATE.usuario.dependencia || STATE.usuario.Dependencia || "").trim().toLowerCase();
  const filtroTxt = (document.getElementById("filtro-select-enlace")?.value || "").toLowerCase();

  const aprobados = STATE.servicios.filter(s => {
    const esAprob = String(s["Estado Central"] || "").includes("Aprobado");
    if (!esAprob) return false;
    if (rol !== "administrador" && String(s["Dependencia"] || "").trim().toLowerCase() !== miDep) return false;
    const blob = `${s["ID Servicio"]} ${s["Tipo de Evento"]} ${s["Ubicación Predio"]} ${s["Dependencia"]}`.toLowerCase();
    return blob.includes(filtroTxt);
  }).reverse();

  if (aprobados.length === 0) {
    sel.innerHTML = `<option value="">-- No hay servicios aprobados disponibles --</option>`;
    document.getElementById("contenedor-enlace-seleccionado").innerHTML =
      `<p style="color:#64748b; text-align:center; padding:16px;">No se encontraron servicios aprobados.</p>`;
    return;
  }

  const prevVal = sel.value;
  sel.innerHTML = aprobados.map(s => {
    const id = s["ID Servicio"];
    return `<option value="${id}">${id} — ${s["Tipo de Evento"]} (${formatearFechaArg(s["Fecha Evento"])}) [${s["Dependencia"]}]</option>`;
  }).join("");

  if (aprobados.some(s => s["ID Servicio"] === prevVal)) {
    sel.value = prevVal;
  }
  mostrarTarjetaEnlaceSeleccionado();
}

function mostrarTarjetaEnlaceSeleccionado() {
  const sel = document.getElementById("select-servicio-enlace");
  const cont = document.getElementById("contenedor-enlace-seleccionado");
  const id = sel?.value;
  if (!id) {
    cont.innerHTML = "";
    return;
  }

  const s = STATE.servicios.find(item => item["ID Servicio"] === id);
  if (!s) return;

  const urlAsist = s["Enlace Asistencia"] || `${URL_APPS_SCRIPT}?id_servicio=${encodeURIComponent(id)}`;
  const qrImg = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(urlAsist)}`;
  const msgWa = encodeURIComponent(`👮‍♂️ *POLICÍA DE LA RIOJA - ASISTENCIA DIGITAL*\nServicio: *${id}* (${s["Tipo de Evento"]})\nPredio: ${s["Ubicación Predio"]}\nFecha: ${formatearFechaArg(s["Fecha Evento"])} (${s["Horario"]})\n\n📲 Registrá tu asistencia y firma aquí:\n${urlAsist}`);

  cont.innerHTML = `
    <div class="card anim-fade-in" style="background:#f8fafc; border-left:5px solid #002060; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px;">
      <div style="flex:1; min-width:240px;">
        <div style="font-size:1.05rem; font-weight:800; color:#002060;">${id} — ${s["Tipo de Evento"]}</div>
        <div style="font-size:0.85rem; color:#334155; margin:6px 0;">
          🏛️ <b>Dependencia:</b> ${s["Dependencia"] || "-"}<br>
          📍 <b>Predio:</b> ${s["Ubicación Predio"] || "-"}<br>
          📅 <b>Fecha y Horario:</b> ${formatearFechaArg(s["Fecha Evento"])} (${s["Horario"] || "-"})<br>
          👮‍♂️ <b>Dotación:</b> ${s["Cant Jefes"] || 0} Jefes / ${s["Cant Subalternos"] || 0} Subalternos
        </div>
        <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:6px; padding:6px 10px; font-size:0.75rem; color:#475569; word-break:break-all; margin:8px 0;">
          ${urlAsist}
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;">
          <a href="https://wa.me/?text=${msgWa}" target="_blank" class="btn btn-whatsapp">
            <i data-lucide="share-2" class="icon-sm"></i> Enviar por WhatsApp
          </a>
          <button class="btn btn-primary" onclick="navigator.clipboard.writeText('${urlAsist}'); notificar('Enlace copiado al portapapeles.', 'success');">
            <i data-lucide="copy" class="icon-sm"></i> Copiar Enlace
          </button>
          <a href="${urlAsist}" target="_blank" class="btn btn-outline">
            <i data-lucide="external-link" class="icon-sm"></i> Abrir Planilla
          </a>
        </div>
      </div>
      <div style="text-align:center; background:#ffffff; padding:12px; border-radius:12px; border:1px solid #cbd5e1; box-shadow:0 2px 8px rgba(0,0,0,0.05);">
        <img src="${qrImg}" alt="QR Asistencia" style="width:155px; height:155px; display:block;" />
        <div style="font-size:0.75rem; font-weight:700; color:#002060; margin-top:6px;">ESCANEAR PARA FICHAR</div>
      </div>
    </div>
  `;
  activarIconos();
}

// ============================================================================
// ASISTENCIAS AGRUPADAS POR EXPEDIENTE (CARPETAS DESPLEGABLES)
// ============================================================================
function obtenerNombreEfectivo(reg) {
  return reg["Apellido y Nombre"] || reg["Nombre y Apellido"] || reg["Nombre"] || reg["Efectivo"] || "-";
}

function renderizarCarpetasAsistencias() {
  const cont = document.getElementById("lista-carpetas-asistencias");
  if (!cont) return;

  const filtro = (document.getElementById("filtro-carpeta-asistencia")?.value || "").toLowerCase();

  // Agrupar registros de asistencia por ID Servicio
  const grupos = {};
  STATE.asistencia.forEach(reg => {
    const id = String(reg["ID Servicio"] || "SIN-ID").trim();
    if (!grupos[id]) grupos[id] = [];
    grupos[id].push(reg);
  });

  // Ordenar expedientes (los más recientes primero según el orden en la planilla)
  const listaIds = Object.keys(grupos).reverse().filter(id => {
    const srv = STATE.servicios.find(s => String(s["ID Servicio"] || "").trim() === id) || {};
    const nombresEfectivos = grupos[id].map(r => `${obtenerNombreEfectivo(r)} ${r["DNI"]}`).join(" ");
    const blob = `${id} ${srv["Dependencia"] || ""} ${srv["Tipo de Evento"] || ""} ${srv["Ubicación Predio"] || ""} ${nombresEfectivos}`.toLowerCase();
    return blob.includes(filtro);
  });

  if (listaIds.length === 0) {
    cont.innerHTML = `<p style="color:#64748b; text-align:center; padding:16px;">No hay expedientes de asistencia que coincidan con la búsqueda.</p>`;
    document.getElementById("paginacion-asistencias").innerHTML = "";
    return;
  }

  const inicio = (paginaAsistencias - 1) * ITEMS_POR_PAGINA;
  const paginaIds = listaIds.slice(inicio, inicio + ITEMS_POR_PAGINA);

  cont.innerHTML = paginaIds.map(id => {
    const registros = grupos[id];
    const srv = STATE.servicios.find(s => String(s["ID Servicio"] || "").trim() === id) || {};
    const dep = srv["Dependencia"] || "Dependencia no especificada";
    const evento = srv["Tipo de Evento"] || "Servicio Adicional";
    const fecha = formatearFechaArg(srv["Fecha Evento"] || registros[0]["Fecha Hora Fichaje"]?.split(" ")[0] || "-");

    const filasTabla = registros.map((r, i) => `
      <tr>
        <td>${i + 1}</td>
        <td><b>${r["Jerarquía"] || "-"}</b></td>
        <td>${obtenerNombreEfectivo(r)}</td>
        <td>${r["DNI"] || "-"}</td>
        <td>${r["Puesto Asignado"] || "-"}</td>
        <td>${r["Fecha Hora Fichaje"] || "-"}</td>
        <td>${r["Firma_Base64"] ? `<img src="${r["Firma_Base64"]}" style="height:30px; border:1px solid #cbd5e1; border-radius:4px;" />` : "Digital"}</td>
      </tr>
    `).join("");

    return `
      <div class="accordion-item est-aprobado">
        <div class="accordion-header" onclick="toggleAcordeon(this)">
          <div class="accordion-main-info">
            <div class="accordion-top-line">
              <i data-lucide="folder-open" class="icon-sm" style="color:#002060;"></i>
              <span class="accordion-id">${id}</span>
              <span class="accordion-dep">${dep}</span>
              <span style="font-weight:600; font-size:0.82rem;">${evento}</span>
            </div>
            <div class="accordion-sub-line">
              📅 Fecha: ${fecha} · 📍 ${srv["Ubicación Predio"] || "-"}
            </div>
          </div>
          <div class="accordion-right">
            <span style="background:#dcfce7; color:#166534; font-weight:700; font-size:0.78rem; padding:4px 10px; border-radius:12px;">
              👮‍♂️ ${registros.length} Fichados
            </span>
            <i data-lucide="chevron-down" class="icon-sm chevron-icon"></i>
          </div>
        </div>

        <div class="accordion-body">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; flex-wrap:wrap; gap:8px;">
            <span style="font-weight:700; color:#002060; font-size:0.85rem;">Planilla de Efectivos Registrados (${registros.length})</span>
            <button class="btn btn-primary" style="padding:5px 12px; font-size:0.78rem;" onclick="descargarPdfAsistencia('${id}')">
              <i data-lucide="download" class="icon-xs"></i> Descargar Planilla PDF
            </button>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Jerarquía</th>
                  <th>Apellido y Nombre</th>
                  <th>DNI</th>
                  <th>Puesto / Turno</th>
                  <th>Fecha / Hora Fichaje</th>
                  <th>Firma</th>
                </tr>
              </thead>
              <tbody>${filasTabla}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }).join("");

  renderizarPaginacion("paginacion-asistencias", listaIds.length, paginaAsistencias, "cambiarPaginaAsistencias");
  activarIconos();
}

function descargarPdfAsistencia(idServicio) {
  const registros = STATE.asistencia.filter(r => String(r["ID Servicio"] || "").trim() === idServicio);
  if (registros.length === 0) {
    notificar("No hay registros de asistencia para este expediente.", "warn");
    return;
  }
  const srv = STATE.servicios.find(s => String(s["ID Servicio"] || "").trim() === idServicio) || {};

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  // Encabezado institucional
  doc.setFillColor(0, 32, 96);
  doc.rect(10, 10, 190, 22, "F");
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.8);
  doc.line(10, 32, 200, 32);

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("POLICÍA DE LA PROVINCIA DE LA RIOJA", 105, 18, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text("UNIDAD REGIONAL QUINTA — PLANILLA DE ASISTENCIA DIGITAL DE SERVICIO ADICIONAL", 105, 25, { align: "center" });

  // Datos del expediente
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.rect(10, 35, 190, 18, "FD");

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(8.5);
  doc.setFont("helvetica", "bold");
  doc.text(`Expediente: ${idServicio}`, 14, 41);
  doc.text(`Dependencia: ${srv["Dependencia"] || "-"}`, 105, 41);
  doc.setFont("helvetica", "normal");
  doc.text(`Evento: ${srv["Tipo de Evento"] || "-"}`, 14, 48);
  doc.text(`Fecha: ${formatearFechaArg(srv["Fecha Evento"] || "-")} | Horario: ${srv["Horario"] || "-"}`, 105, 48);

  // Definición de columnas alineadas (ancho total = 190 mm, de x=10 a x=200)
  const cols = [
    { titulo: "N°",        x: 10,  w: 8,  align: "center" },
    { titulo: "JERARQUÍA", x: 18,  w: 30, align: "left"   },
    { titulo: "APELLIDO Y NOMBRE", x: 48, w: 46, align: "left" },
    { titulo: "DNI",       x: 94,  w: 22, align: "center" },
    { titulo: "PUESTO / TURNO", x: 116, w: 38, align: "left" },
    { titulo: "FICHAJE",   x: 154, w: 24, align: "center" },
    { titulo: "FIRMA",     x: 178, w: 22, align: "center" }
  ];

  const altoHeader = 8;
  const altoFila = 13;
  let y = 58;

  function dibujarCabeceraTabla() {
    doc.setFillColor(0, 32, 96);
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.3);
    cols.forEach(c => {
      doc.rect(c.x, y, c.w, altoHeader, "FD");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      const tx = c.align === "center" ? c.x + c.w / 2 : c.x + 2;
      doc.text(c.titulo, tx, y + 5.2, { align: c.align });
    });
    y += altoHeader;
  }

  dibujarCabeceraTabla();

  registros.forEach((r, idx) => {
    if (y + altoFila > 282) {
      doc.addPage();
      y = 14;
      dibujarCabeceraTabla();
    }

    const fondoFila = idx % 2 === 0 ? [255, 255, 255] : [248, 250, 252];
    doc.setFillColor(fondoFila[0], fondoFila[1], fondoFila[2]);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);

    cols.forEach(c => {
      doc.rect(c.x, y, c.w, altoFila, "FD");
    });

    const nombre = String(obtenerNombreEfectivo(r) || "-");
    const jerarquia = String(r["Jerarquía"] || "-");
    const dni = String(r["DNI"] || "-");
    const puesto = String(r["Puesto Asignado"] || "-");
    const fichaje = String(r["Fecha Hora Fichaje"] || "-");

    doc.setTextColor(30, 41, 59);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);

    doc.text(String(idx + 1), 10 + 4, y + 8, { align: "center" });
    doc.text(doc.splitTextToSize(jerarquia, 27)[0] || "-", 20, y + 8);
    doc.text(doc.splitTextToSize(nombre, 43)[0] || "-", 50, y + 8);
    doc.text(dni, 94 + 11, y + 8, { align: "center" });
    doc.text(doc.splitTextToSize(puesto, 35)[0] || "-", 118, y + 8);

    const partesHora = fichaje.split(" ");
    if (partesHora.length >= 2) {
      doc.setFontSize(6.8);
      doc.text(partesHora[0], 154 + 12, y + 5.5, { align: "center" });
      doc.text(partesHora.slice(1).join(" "), 154 + 12, y + 10, { align: "center" });
    } else {
      doc.setFontSize(7);
      doc.text(fichaje, 154 + 12, y + 8, { align: "center" });
    }

    // Insertar firma si existe en Base64
    const firmaRaw = String(r["Firma_Base64"] || "").trim();
    if (firmaRaw.startsWith("data:image")) {
      try {
        const formatoImg = firmaRaw.includes("image/jpeg") ? "JPEG" : "PNG";
        doc.addImage(firmaRaw, formatoImg, 179.5, y + 1.5, 19, altoFila - 3);
      } catch (e) {
        doc.setFontSize(6.5);
        doc.text("Firmado", 178 + 11, y + 8, { align: "center" });
      }
    } else {
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text("Sin firma digital", 178 + 11, y + 8, { align: "center" });
    }

    y += altoFila;
  });

  doc.save(`Asistencia_${idServicio}.pdf`);
}

// ============================================================================
// CONFIGURACIÓN, USUARIOS Y AUDITORÍA (SOLO ADMINISTRADOR)
// ============================================================================
function renderizarConfiguracionYUsuarios() {
  const btnMant = document.getElementById("btn-toggle-mantenimiento");
  if (STATE.mantenimiento) {
    btnMant.innerText = "DESACTIVAR MODO MANTENIMIENTO";
    btnMant.className = "btn btn-danger btn-block";
  } else {
    btnMant.innerText = "ACTIVAR MODO MANTENIMIENTO";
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
            Reset 1234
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
    notificar(`Modo mantenimiento: ${nuevoEstado}`, "info");
    await recargarTodo();
  } else {
    ocultarLoader();
    notificar("Error: " + res.message, "error");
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
    notificar("Tarifas actualizadas correctamente.", "success");
    await recargarTodo();
  } else {
    ocultarLoader();
    notificar("Error: " + res.message, "error");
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
    notificar("Usuario guardado correctamente.", "success");
    document.getElementById("usr-dni").value = "";
    document.getElementById("usr-nombre").value = "";
    await recargarTodo();
  } else {
    ocultarLoader();
    notificar("Error: " + res.message, "error");
  }
}

async function resetearClaveUsr(dni) {
  if (!confirm(`¿Blanquear la contraseña del DNI ${dni} a "1234"?`)) return;
  mostrarLoader("Blanqueando contraseña...");
  const res = await apiPost({ action: "resetear_password", dni: dni });
  if (res.status === "success") {
    notificar("Contraseña restablecida a 1234.", "success");
    await recargarTodo();
  } else {
    ocultarLoader();
    notificar("Error: " + res.message, "error");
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
    `Fecha y Horario: ${formatearFechaArg(s["Fecha Evento"] || "-")} (${s["Horario"] || "-"})`,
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
