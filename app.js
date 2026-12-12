// =========================================================================
// CONFIGURACIÓN GENERAL - APP WEB SERVICIOS ADICIONALES
// =========================================================================
const GAS_WEB_APP_URL = "https://script.google.com/macros/s/AKfycbykVmZxLvTNxO1PYX_a1c5HLs4vCJKnlGKoxlLEsikiGvVPiehbAa7IbIb06MnkthYfCg/exec";
const ITEMS_POR_PAGINA = 10;
const DEBUG_FIRMAS_TEMPORAL = true; // Temporal: poner en false o quitar tras verificar qué devuelve la hoja

const REGIONALES_SISTEMA = [
  "Regional Primera",
  "Regional Segunda",
  "Regional Tercera",
  "Regional Cuarta",
  "Regional Quinta",
  "Regional Sexta"
];

const PREDIOS_SUGERIDOS = [
  "Club Tiro Federal",
  "Club Joaquín V. González",
  "Banco Rioja",
  "Banco Nación",
  "A.N.Se.S.",
  "Polideportivo Municipal",
  "Predio Ferial"
];

const STATE = {
  usuario: null,
  mantenimiento: false,
  tarifas: {
    precio_jefe: 33000,
    precio_sub: 28000,
    precio_gasoil: 1100,
    precio_nafta: 1200,
    precio_canon: 5000
  },
  usuarios: [],
  padron: [],
  servicios: [],
  asistencia: [],
  auditoria: [],
  regionalSeleccionada: "",
  carpetaActiva: "servicios",
  expedientesAbiertos: true
};

let paginaAdmin = 1;
let paginaMisServicios = 1;
let paginaAsistencias = 1;

// =========================================================================
// INICIALIZACIÓN
// =========================================================================
document.addEventListener("DOMContentLoaded", async () => {
  poblarDatalistPredios();
  vincularSelectorRegionalDirecto();
  refrescarIconos();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  await cargarDatosIniciales(false);
  renderizarDiasHorario();
  recalcularTodo();
});

function vincularSelectorRegionalDirecto() {
  const sel = document.getElementById("select-regional-filtro");
  if (!sel) return;
  sel.onchange = () => {
    if (String(sel.value || "").trim()) {
      confirmarSeleccionRegional();
    }
  };
}

function refrescarIconos() {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }
}

function poblarDatalistPredios() {
  const dl = document.getElementById("lista-predios");
  if (!dl) return;
  dl.innerHTML = PREDIOS_SUGERIDOS.map(p => `<option value="${escapeHtml(p)}"></option>`).join("");
}

function mostrarLoader(texto = "Procesando...") {
  const el = document.getElementById("global-loader");
  const txt = document.getElementById("loader-text");
  if (txt) txt.textContent = texto;
  if (el) el.classList.remove("hidden");
}

function ocultarLoader() {
  const el = document.getElementById("global-loader");
  if (el) el.classList.add("hidden");
}

function notificar(mensaje, tipo = "ok") {
  const cont = document.getElementById("toast-container");
  if (!cont) return;
  const div = document.createElement("div");
  div.className = `toast ${tipo}`;
  div.textContent = mensaje;
  cont.appendChild(div);
  setTimeout(() => div.remove(), 3600);
}

// =========================================================================
// UTILIDADES DE FORMATO Y SEGURIDAD
// =========================================================================
function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeJs(str) {
  return String(str || "")
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n");
}

function formatearMoneda(num) {
  const n = Number(num) || 0;
  return n.toLocaleString("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 2 });
}

function formatearFechaArg(fechaVal) {
  if (!fechaVal) return "";
  const s = String(fechaVal).trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-");
    return `${d}/${m}/${y}`;
  }
  return s;
}

function parsearFechaArgATimestamp(valorFecha) {
  const s = String(valorFecha || "").trim();
  const mArg = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (mArg) {
    return new Date(Number(mArg[3]), Number(mArg[2]) - 1, Number(mArg[1])).getTime();
  }
  const mIso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (mIso) {
    return new Date(Number(mIso[1]), Number(mIso[2]) - 1, Number(mIso[3])).getTime();
  }
  return 0;
}

function normalizarEstadoCentral(valorEstado) {
  const limpio = String(valorEstado || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

  if (limpio.includes("aprobad")) return "aprobado";
  if (limpio.includes("rechazad")) return "rechazado";
  if (limpio.includes("pendient") || limpio.includes("enviado a central")) return "pendiente";
  return limpio;
}

function coincideFiltroEstado(estadoFila, filtroSeleccionado) {
  const sel = String(filtroSeleccionado || "TODOS").trim().toLowerCase();
  if (!sel || sel === "todos" || sel.includes("todos los estados")) return true;

  const estCanonico = normalizarEstadoCentral(estadoFila);
  if (sel.startsWith("pendient")) return estCanonico === "pendiente";
  if (sel.startsWith("aprobad")) return estCanonico === "aprobado";
  if (sel.startsWith("rechazad")) return estCanonico === "rechazado";

  return estCanonico.includes(normalizarEstadoCentral(sel));
}

function calcularHorasTurno(inicio, fin) {
  if (!inicio || !fin) return 4;
  const [h1, m1] = inicio.split(":").map(Number);
  const [h2, m2] = fin.split(":").map(Number);
  let min1 = (h1 || 0) * 60 + (m1 || 0);
  let min2 = (h2 || 0) * 60 + (m2 || 0);
  if (min2 <= min1) min2 += 24 * 60;
  const diffHoras = (min2 - min1) / 60;
  return diffHoras > 0 ? Math.round(diffHoras * 10) / 10 : 4;
}

function normalizarRegional(reg) {
  const r = String(reg || "").trim().toLowerCase();
  if (!r) return "";
  if (r.includes("primera") || r.includes("1") || r.includes("capital")) return "Regional Primera";
  if (r.includes("segunda") || r.includes("2") || r.includes("chilecito")) return "Regional Segunda";
  if (r.includes("tercera") || r.includes("3") || r.includes("aimogasta")) return "Regional Tercera";
  if (r.includes("cuarta") || r.includes("4") || r.includes("villa union") || r.includes("villa unión")) return "Regional Cuarta";
  if (r.includes("quinta") || r.includes("5") || r.includes("chamical") || r.includes("llanos")) return "Regional Quinta";
  if (r.includes("sexta") || r.includes("6") || r.includes("chepes")) return "Regional Sexta";
  return String(reg || "").trim();
}

function perteneceARegional(regFila, depFila) {
  const objetivo = normalizarRegional(STATE.regionalSeleccionada);
  if (!objetivo) return true;
  const rNorm = normalizarRegional(regFila);
  if (rNorm) return rNorm === objetivo;

  const d = String(depFila || "").toLowerCase();
  if (objetivo === "Regional Quinta") {
    return d.includes("chamical") || d.includes("olta") || d.includes("chañar") || d.includes("patquía") || d.includes("tama") || d.includes("loma blanca");
  }
  return false;
}

function generarIdServicio(regional, dependencia, fechaArg, correlativo = 1) {
  const regNum = normalizarRegional(regional).includes("Primera") ? "R1"
    : normalizarRegional(regional).includes("Segunda") ? "R2"
    : normalizarRegional(regional).includes("Tercera") ? "R3"
    : normalizarRegional(regional).includes("Cuarta") ? "R4"
    : normalizarRegional(regional).includes("Sexta") ? "R6" : "R5";

  const depCod = (String(dependencia || "DEP").replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 4) || "DEP").padEnd(4, "X");
  const fechaDig = String(fechaArg || "").replace(/\D/g, "");
  let fCod = "000000";
  if (fechaDig.length >= 8) {
    fCod = `${fechaDig.slice(0, 2)}${fechaDig.slice(2, 4)}${fechaDig.slice(6, 8)}`;
  }
  const corr = String(correlativo).padStart(2, "0");
  return `${regNum}-${depCod}-${fCod}-${corr}`;
}

function obtenerNombreEfectivo(reg) {
  return reg["Nombre y Apellido"] || reg["Apellido y Nombre"] || reg["Nombre"] || "-";
}

function esAdminOSuperAdmin(rol) {
  const r = String(rol || "").trim().toLowerCase();
  return r === "administrador" || r === "admin" || r === "superadministrador" || r === "superadmin";
}

// =========================================================================
// HELPERS DE FIRMAS DIGITALES (COLUMNA K: Enlace Firma / COLUMNA N: Firma Responsable)
// =========================================================================
function normalizarClaveEncabezado(clave) {
  return String(clave || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function buscarCampoPorClavesNormalizadas(reg, clavesCandidatas) {
  if (!reg || typeof reg !== "object") return "";
  for (let i = 0; i < clavesCandidatas.length; i++) {
    const k = clavesCandidatas[i];
    if (reg[k] !== undefined && reg[k] !== null && String(reg[k]).trim() !== "") {
      return String(reg[k]).trim();
    }
  }
  const objetivos = new Set(clavesCandidatas.map(normalizarClaveEncabezado));
  const keys = Object.keys(reg);
  for (let i = 0; i < keys.length; i++) {
    const keyNorm = normalizarClaveEncabezado(keys[i]);
    if (objetivos.has(keyNorm) && reg[keys[i]] !== undefined && reg[keys[i]] !== null) {
      const val = String(reg[keys[i]]).trim();
      if (val) return val;
    }
  }
  return "";
}

function obtenerValorFirmaEfectivo(reg) {
  return buscarCampoPorClavesNormalizadas(reg, [
    "Enlace Firma",
    "Enlace_Firma",
    "Firma_Base64",
    "Firma Digital",
    "Firma",
    "URL Firma"
  ]);
}

function obtenerValorFirmaResponsable(reg) {
  return buscarCampoPorClavesNormalizadas(reg, [
    "Firma Responsable",
    "Firma_Responsable",
    "Firma Encargado",
    "Firma_Encargado"
  ]);
}

function extraerIdDrive(url) {
  const s = String(url || "").trim();
  const m1 = s.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (m1 && m1[1]) return m1[1];
  const m2 = s.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (m2 && m2[1]) return m2[1];
  return "";
}

function normalizarSrcFirma(rawVal) {
  const s = String(rawVal || "").trim();
  if (!s) return "";
  if (s.startsWith("data:image")) return s;
  if (s.startsWith("iVBORw0KG")) return `data:image/png;base64,${s}`;
  if (s.startsWith("/9j/")) return `data:image/jpeg;base64,${s}`;
  if (s.startsWith("R0lGOD")) return `data:image/gif;base64,${s}`;
  if (s.startsWith("UklGR")) return `data:image/webp;base64,${s}`;

  const driveId = extraerIdDrive(s);
  if (driveId) {
    return `https://drive.google.com/thumbnail?id=${driveId}&sz=w400`;
  }
  return s;
}

function cargarImagenEnCanvasDataUrl(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width || 160;
        const h = img.naturalHeight || img.height || 60;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/png"));
      } catch (e) {
        resolve("");
      }
    };
    img.onerror = () => resolve("");
    img.src = url;
  });
}

async function resolverFirmaDataUrl(rawVal) {
  const s = String(rawVal || "").trim();
  if (!s) return "";

  const src = normalizarSrcFirma(s);
  if (src.startsWith("data:image")) return src;

  try {
    const resp = await fetch(src);
    if (resp.ok) {
      const blob = await resp.blob();
      if (blob && blob.type && blob.type.startsWith("image/")) {
        const dataUrl = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : "");
          reader.onerror = () => resolve("");
          reader.readAsDataURL(blob);
        });
        if (dataUrl) return dataUrl;
      }
    }
  } catch (e) {}

  const driveId = extraerIdDrive(s);
  if (driveId) {
    const altUrl = `https://lh3.googleusercontent.com/d/${driveId}`;
    const canvasData = await cargarImagenEnCanvasDataUrl(altUrl);
    if (canvasData) return canvasData;
  }

  return await cargarImagenEnCanvasDataUrl(src);
}

function renderizarCajaDiagnosticoFirmas(gruposFiltrados) {
  if (!DEBUG_FIRMAS_TEMPORAL) return "";
  const totalFilasAsist = STATE.asistencia.length;
  const muestra = (gruposFiltrados && gruposFiltrados[0] && gruposFiltrados[0].registros[0])
    || STATE.asistencia[0]
    || null;

  if (!muestra) {
    return `
      <div class="info-banner" style="margin-bottom:12px; background:#fffbeb; border-color:#f59e0b; color:#78350f;">
        <b>[DIAGNÓSTICO TEMPORAL FIRMAS]:</b> <code>STATE.asistencia</code> tiene <b>0</b> filas cargadas desde el backend.
      </div>
    `;
  }

  const claves = Object.keys(muestra);
  const resClaves = claves.map(k => {
    const v = muestra[k];
    const txt = v === null || v === undefined ? "" : String(v).trim();
    const preview = txt.length > 42 ? `${txt.slice(0, 42)}... (len=${txt.length})` : (txt || "(vacío)");
    return `<li><code>${escapeHtml(k)}</code>: ${escapeHtml(preview)}</li>`;
  }).join("");

  const valEf = obtenerValorFirmaEfectivo(muestra);
  const valRe = obtenerValorFirmaResponsable(muestra);

  console.log("[DIAGNÓSTICO FIRMAS] Total asistencia:", totalFilasAsist, "Muestra:", muestra);

  return `
    <div class="info-banner" style="margin-bottom:12px; background:#fffbeb; border-color:#f59e0b; color:#451a03;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
        <b>[DIAGNÓSTICO TEMPORAL FIRMAS] Total filas asistencia: ${totalFilasAsist} | ID muestra: <code>${escapeHtml(muestra["ID Servicio"] || "-")}</code></b>
        <span style="font-size:0.78rem;">Firma efectivo detectada: <b>${valEf ? "SÍ" : "NO"}</b> | Firma responsable detectada: <b>${valRe ? "SÍ" : "NO"}</b></span>
      </div>
      <ul style="margin:6px 0 0 18px; padding:0; font-size:0.78rem;">${resClaves}</ul>
    </div>
  `;
}

// =========================================================================
// COMUNICACIÓN CON GOOGLE APPS SCRIPT
// =========================================================================
async function llamarGasGet(params = {}) {
  const url = new URL(GAS_WEB_APP_URL);
  Object.keys(params).forEach(k => url.searchParams.set(k, params[k]));
  const resp = await fetch(url.toString(), { method: "GET" });
  return await resp.json();
}

async function llamarGasPost(payload) {
  const resp = await fetch(GAS_WEB_APP_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });
  return await resp.json();
}

async function cargarDatosIniciales(silencioso = false) {
  if (!silencioso) mostrarLoader("Cargando datos del sistema...");
  try {
    const data = await llamarGasGet({ action: "obtener_datos_iniciales" });
    if (data && data.status === "success") {
      STATE.mantenimiento = String(data.mantenimiento || "").toUpperCase() === "ACTIVO";
      if (data.tarifas) STATE.tarifas = Object.assign({}, STATE.tarifas, data.tarifas);
      STATE.usuarios = Array.isArray(data.usuarios) ? data.usuarios : [];
      STATE.padron = Array.isArray(data.padron) ? data.padron : [];
      STATE.servicios = Array.isArray(data.servicios) ? data.servicios : [];
      STATE.asistencia = Array.isArray(data.asistencia) ? data.asistencia : [];
      STATE.auditoria = Array.isArray(data.auditoria) ? data.auditoria : [];
      actualizarIndicadorMantenimiento();
      cargarInputsTarifas();
    }
  } catch (err) {
    if (!silencioso) notificar("No se pudo conectar con Google Apps Script. Revisá la URL.", "err");
  } finally {
    if (!silencioso) ocultarLoader();
  }
}

async function recargarTodo() {
  await cargarDatosIniciales(false);
  if (STATE.usuario && esAdminOSuperAdmin(STATE.usuario.rol)) {
    poblarFiltroDependenciasRegional();
    renderizarPanelAdmin();
    renderizarCarpetasAsistencias();
    poblarSelectorEnlaces();
  } else if (STATE.usuario) {
    renderizarMisServicios();
    poblarSelectorEnlacesColab();
  }
  notificar("Datos actualizados.", "ok");
}

// =========================================================================
// AUTENTICACIÓN Y SESIÓN
// =========================================================================
function actualizarIndicadorMantenimiento() {
  const alertaLogin = document.getElementById("alert-mantenimiento-login");
  const badgeApp = document.getElementById("badge-mantenimiento");
  const btnToggle = document.getElementById("btn-toggle-mantenimiento");

  if (alertaLogin) alertaLogin.classList.toggle("hidden", !STATE.mantenimiento);
  if (badgeApp) badgeApp.classList.toggle("hidden", !STATE.mantenimiento);
  if (btnToggle) {
    btnToggle.textContent = STATE.mantenimiento
      ? "Modo Mantenimiento: ACTIVO (Clic para desactivar)"
      : "Modo Mantenimiento: INACTIVO (Clic para activar)";
    btnToggle.className = STATE.mantenimiento ? "btn btn-danger btn-block" : "btn btn-primary btn-block";
  }
}

async function procesarLogin(e) {
  e.preventDefault();
  const dniInput = String(document.getElementById("login-dni").value || "").replace(/\D/g, "").trim();
  const passInput = String(document.getElementById("login-pass").value || "").trim();
  const errEl = document.getElementById("login-error");
  errEl.textContent = "";

  if (!STATE.usuarios || STATE.usuarios.length === 0) {
    await cargarDatosIniciales(false);
  }

  const usr = STATE.usuarios.find(u => String(u.dni || "").replace(/\D/g, "").trim() === dniInput);
  if (!usr) {
    errEl.textContent = "DNI no registrado en el sistema.";
    return;
  }

  const esAdmin = esAdminOSuperAdmin(usr.rol);
  if (STATE.mantenimiento && !esAdmin) {
    errEl.textContent = "El sistema se encuentra en mantenimiento para dependencias.";
    return;
  }

  const clavePers = String(usr.clavePersonal || "").trim();
  const claveProv = String(usr.claveProvisoria || "").trim() || dniInput;

  if (clavePers) {
    if (passInput !== clavePers) {
      errEl.textContent = "Contraseña incorrecta.";
      return;
    }
    STATE.usuario = usr;
    await ingresarAppPrincipal();
  } else {
    if (passInput !== claveProv && passInput !== dniInput) {
      errEl.textContent = "Clave provisoria incorrecta.";
      return;
    }
    STATE.usuario = usr;
    document.getElementById("view-login").classList.add("hidden");
    document.getElementById("view-cambiar-clave").classList.remove("hidden");
    refrescarIconos();
  }
}

async function guardarNuevaClavePersonal(e) {
  e.preventDefault();
  const p1 = document.getElementById("new-pass-1").value.trim();
  const p2 = document.getElementById("new-pass-2").value.trim();
  if (p1.length < 4 || p1 !== p2) {
    notificar("Las contraseñas deben coincidir y tener al menos 4 caracteres.", "err");
    return;
  }

  mostrarLoader("Guardando nueva contraseña...");
  const res = await llamarGasPost({
    action: "cambiar_password",
    dni: STATE.usuario.dni,
    nueva_password: p1
  });
  ocultarLoader();

  if (res && res.status === "success") {
    STATE.usuario.clavePersonal = p1;
    document.getElementById("view-cambiar-clave").classList.add("hidden");
    notificar("Contraseña actualizada.", "ok");
    await ingresarAppPrincipal();
  } else {
    notificar(res?.message || "No se pudo actualizar la contraseña.", "err");
  }
}

async function ingresarAppPrincipal() {
  document.getElementById("view-login").classList.add("hidden");
  document.getElementById("view-cambiar-clave").classList.add("hidden");
  document.getElementById("view-app").classList.remove("hidden");
  document.getElementById("header-actions").classList.remove("hidden");

  const u = STATE.usuario;
  document.getElementById("user-info-text").textContent = `${u.nombre || "Usuario"} — Rol: ${u.rol || "Colaborador"}`;
  document.getElementById("user-dep-text").textContent = `Regional: ${u.regional || "-"} | Dependencia: ${u.dependencia || "-"}`;

  const esAdmin = esAdminOSuperAdmin(u.rol);
  document.getElementById("flujo-admin").classList.toggle("hidden", !esAdmin);
  document.getElementById("flujo-colaborador").classList.toggle("hidden", esAdmin);

  if (esAdmin) {
    STATE.regionalSeleccionada = "";
    STATE.expedientesAbiertos = true;
    const selReg = document.getElementById("select-regional-filtro");
    if (selReg) selReg.value = "";
    document.getElementById("nivel-regionales").classList.remove("hidden");
    document.getElementById("nivel-carpetas-regional").classList.add("hidden");
    document.getElementById("nivel-configuracion").classList.add("hidden");
  } else {
    renderizarMisServicios();
    poblarSelectorEnlacesColab();
  }

  vincularSelectorRegionalDirecto();
  refrescarIconos();
}

function cerrarSesion() {
  STATE.usuario = null;
  STATE.regionalSeleccionada = "";
  STATE.expedientesAbiertos = true;
  document.getElementById("login-dni").value = "";
  document.getElementById("login-pass").value = "";
  document.getElementById("view-app").classList.add("hidden");
  document.getElementById("view-cambiar-clave").classList.add("hidden");
  document.getElementById("header-actions").classList.add("hidden");
  document.getElementById("view-login").classList.remove("hidden");
  refrescarIconos();
}

// =========================================================================
// FLUJO ADMIN / SUPERADMIN: REGIONALES -> 3 CARPETAS -> CONFIGURACIÓN
// =========================================================================
function confirmarSeleccionRegional() {
  const sel = document.getElementById("select-regional-filtro");
  const reg = String(sel?.value || "").trim();
  if (!reg) {
    notificar("Seleccioná una regional para continuar.", "warn");
    return;
  }

  STATE.regionalSeleccionada = reg;
  STATE.expedientesAbiertos = true;
  document.getElementById("nivel-regionales").classList.add("hidden");
  document.getElementById("nivel-configuracion").classList.add("hidden");
  document.getElementById("nivel-carpetas-regional").classList.remove("hidden");
  document.getElementById("titulo-regional-activa").textContent = reg.toUpperCase();

  poblarFiltroDependenciasRegional();
  abrirCarpetaRegional("servicios");
}

function volverARegionales() {
  STATE.regionalSeleccionada = "";
  STATE.expedientesAbiertos = true;
  document.getElementById("nivel-carpetas-regional").classList.add("hidden");
  document.getElementById("nivel-configuracion").classList.add("hidden");
  document.getElementById("nivel-regionales").classList.remove("hidden");
  refrescarIconos();
}

function abrirCarpetaRegional(carpeta) {
  STATE.carpetaActiva = carpeta;
  STATE.expedientesAbiertos = true;

  document.querySelectorAll(".carpetas-grid .carpeta-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.carpeta === carpeta);
  });

  document.getElementById("carpeta-servicios").classList.toggle("hidden", carpeta !== "servicios");
  document.getElementById("carpeta-asistencias").classList.toggle("hidden", carpeta !== "asistencias");
  document.getElementById("carpeta-qr").classList.toggle("hidden", carpeta !== "qr");

  if (carpeta === "servicios") renderizarPanelAdmin();
  if (carpeta === "asistencias") renderizarCarpetasAsistencias();
  if (carpeta === "qr") poblarSelectorEnlaces();

  refrescarIconos();
}

function alternarContenidoCarpetaServicios() {
  STATE.expedientesAbiertos = true;
  renderizarPanelAdmin();
}

function abrirConfiguracionAdmin() {
  document.getElementById("nivel-regionales").classList.add("hidden");
  document.getElementById("nivel-carpetas-regional").classList.add("hidden");
  document.getElementById("nivel-configuracion").classList.remove("hidden");
  cargarInputsTarifas();
  actualizarIndicadorMantenimiento();
  renderizarTablaUsuarios();
  renderizarTablaAuditoria();
  refrescarIconos();
}

function volverDesdeConfiguracion() {
  document.getElementById("nivel-configuracion").classList.add("hidden");
  if (STATE.regionalSeleccionada) {
    document.getElementById("nivel-carpetas-regional").classList.remove("hidden");
  } else {
    document.getElementById("nivel-regionales").classList.remove("hidden");
  }
  refrescarIconos();
}

// =========================================================================
// COLABORADOR: CARGA DE SERVICIO, CÁLCULO Y MIS SERVICIOS
// =========================================================================
function renderizarDiasHorario() {
  const cant = Number(document.getElementById("srv-dias")?.value || 1);
  const cont = document.getElementById("contenedor-dias-horario");
  if (!cont) return;

  const hoyIso = new Date().toISOString().slice(0, 10);
  let html = "";
  for (let d = 1; d <= cant; d++) {
    const fechaPrev = document.getElementById(`dia-fecha-${d}`)?.value || hoyIso;
    const iniPrev = document.getElementById(`dia-inicio-${d}`)?.value || "18:00";
    const finPrev = document.getElementById(`dia-fin-${d}`)?.value || "22:00";
    html += `
      <div class="grid-3" style="background:#f8fafc; padding:10px; border-radius:8px; border:1px solid #e2e8f0; margin-bottom:8px;">
        <div class="form-group" style="margin:0;">
          <label>Fecha Día ${d} *</label>
          <input type="date" id="dia-fecha-${d}" value="${fechaPrev}" onchange="recalcularTodo()" required />
        </div>
        <div class="form-group" style="margin:0;">
          <label>Hora Inicio Día ${d}</label>
          <input type="time" id="dia-inicio-${d}" value="${iniPrev}" onchange="recalcularTodo()" />
        </div>
        <div class="form-group" style="margin:0;">
          <label>Hora Fin Día ${d}</label>
          <input type="time" id="dia-fin-${d}" value="${finPrev}" onchange="recalcularTodo()" />
        </div>
      </div>
    `;
  }
  cont.innerHTML = html;
  recalcularTodo();
}

function cambiarContador(idInput, delta) {
  const inp = document.getElementById(idInput);
  if (!inp) return;
  const val = Math.max(0, (Number(inp.value) || 0) + delta);
  inp.value = val;
  recalcularTodo();
}

function buscarPersonaPorDni(tipo) {
  const dniInput = document.getElementById(tipo === "org" ? "org-dni" : "pag-dni");
  const dni = String(dniInput?.value || "").replace(/\D/g, "").trim();
  if (dni.length < 7) return;

  const encontrado = STATE.padron.find(p => String(p.dni || "").replace(/\D/g, "").trim() === dni);
  if (encontrado) {
    if (tipo === "org") {
      document.getElementById("org-nombre").value = encontrado.nombre || "";
      sincronizarPagador();
    } else {
      document.getElementById("pag-nombre").value = encontrado.nombre || "";
    }
    actualizarVistaPrevia();
  }
}

function sincronizarPagador() {
  const chk = document.getElementById("chk-mismo-pagador");
  if (chk && chk.checked) {
    document.getElementById("pag-nombre").value = document.getElementById("org-nombre").value;
    document.getElementById("pag-cuil").value = document.getElementById("org-cuil").value;
  }
  actualizarVistaPrevia();
}

function togglePagadorDistinto() {
  const chk = document.getElementById("chk-mismo-pagador");
  const bloque = document.getElementById("bloque-pagador-distinto");
  if (!chk || !bloque) return;
  bloque.classList.toggle("hidden", chk.checked);
  if (chk.checked) sincronizarPagador();
  actualizarVistaPrevia();
}

function recalcularTodo() {
  const cantDias = Number(document.getElementById("srv-dias")?.value || 1);
  let horasTotales = 0;
  let maxHorasDia = 4;

  for (let d = 1; d <= cantDias; d++) {
    const ini = document.getElementById(`dia-inicio-${d}`)?.value || "18:00";
    const fin = document.getElementById(`dia-fin-${d}`)?.value || "22:00";
    const h = calcularHorasTurno(ini, fin);
    horasTotales += h;
    if (h > maxHorasDia) maxHorasDia = h;
  }

  const mostrarDoble = maxHorasDia >= 8;
  const mostrarTriple = maxHorasDia >= 12;

  document.getElementById("card-turno-doble")?.classList.toggle("hidden", !mostrarDoble);
  document.getElementById("card-turno-triple")?.classList.toggle("hidden", !mostrarTriple);

  const jt = Number(document.getElementById("jefe-triple")?.value || 0);
  const st = Number(document.getElementById("sub-triple")?.value || 0);
  const jd = Number(document.getElementById("jefe-doble")?.value || 0);
  const sd = Number(document.getElementById("sub-doble")?.value || 0);
  const js = Number(document.getElementById("jefe-simple")?.value || 0);
  const ss = Number(document.getElementById("sub-simple")?.value || 0);

  const modulosJefes = (jt * 3) + (jd * 2) + (js * 1);
  const modulosSubs = (st * 3) + (sd * 2) + (ss * 1);

  const montoAdicionales = ((modulosJefes * STATE.tarifas.precio_jefe) + (modulosSubs * STATE.tarifas.precio_sub)) * cantDias;

  const cantMoviles = Number(document.getElementById("cant-moviles")?.value || 0);
  const kmMovil = Number(document.getElementById("km-movil")?.value || 0);
  const cantMotos = Number(document.getElementById("cant-motos")?.value || 0);
  const kmMotos = Number(document.getElementById("km-motos")?.value || 0);

  const litrosGasoil = (cantMoviles * kmMovil * 0.12) * cantDias;
  const litrosNafta = (cantMotos * kmMotos * 0.05) * cantDias;
  const montoCombustible = (litrosGasoil * STATE.tarifas.precio_gasoil) + (litrosNafta * STATE.tarifas.precio_nafta);
  const montoCanon = ((cantMoviles + cantMotos) * STATE.tarifas.precio_canon) * cantDias;

  const montoTotal = montoAdicionales + montoCombustible + montoCanon;

  const banner = document.getElementById("resumen-horas-banner");
  if (banner) {
    banner.innerHTML = `<b>Duración estimada:</b> ${horasTotales} hs en ${cantDias} día(s) | <b>Módulos Jefes:</b> ${modulosJefes} | <b>Módulos Subalternos:</b> ${modulosSubs}`;
  }

  document.getElementById("monto-total-display").textContent = formatearMoneda(montoTotal);
  document.getElementById("monto-desglose-display").textContent =
    `Adicionales: ${formatearMoneda(montoAdicionales)} | Combustible: ${formatearMoneda(montoCombustible)} | Canon Recursos: ${formatearMoneda(montoCanon)}`;

  actualizarVistaPrevia();
}

function actualizarVistaPrevia() {
  const box = document.getElementById("vista-previa-expediente");
  if (!box || !STATE.usuario) return;

  const fecha1 = document.getElementById("dia-fecha-1")?.value || "";
  const idPreview = generarIdServicio(STATE.usuario.regional, STATE.usuario.dependencia, fecha1 ? formatearFechaArg(fecha1) : "", 1);
  const tipo = document.getElementById("srv-tipo")?.value || "-";
  const predio = document.getElementById("srv-predio")?.value || "-";
  const org = document.getElementById("org-nombre")?.value || "-";

  box.innerHTML = `
    <b>Vista Previa del Expediente:</b> ID base <code>${escapeHtml(idPreview)}</code> |
    <b>Dependencia:</b> ${escapeHtml(STATE.usuario.dependencia || "-")} |
    <b>Evento:</b> ${escapeHtml(tipo)} | <b>Predio:</b> ${escapeHtml(predio)} | <b>Organizador:</b> ${escapeHtml(org)}
  `;
}

function leerArchivoBase64(inputId) {
  return new Promise((resolve) => {
    const inp = document.getElementById(inputId);
    if (!inp || !inp.files || !inp.files[0]) {
      resolve({ b64: "", nombre: "", tipo: "" });
      return;
    }
    const file = inp.files[0];
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || "");
      const base64 = res.includes(",") ? res.split(",")[1] : res;
      resolve({ b64: base64, nombre: file.name, tipo: file.type });
    };
    reader.onerror = () => resolve({ b64: "", nombre: "", tipo: "" });
    reader.readAsDataURL(file);
  });
}

async function enviarSolicitudServicio() {
  const u = STATE.usuario;
  if (!u || esAdminOSuperAdmin(u.rol)) {
    notificar("La carga de servicios corresponde exclusivamente a Colaboradores.", "warn");
    return;
  }

  const tipoEvento = document.getElementById("srv-tipo").value.trim();
  const predio = document.getElementById("srv-predio").value.trim();
  const orgNombre = document.getElementById("org-nombre").value.trim();
  const orgCuil = document.getElementById("org-cuil").value.replace(/\D/g, "").trim();
  const mismoPag = document.getElementById("chk-mismo-pagador").checked;
  const pagNombre = mismoPag ? orgNombre : document.getElementById("pag-nombre").value.trim();
  const pagCuil = mismoPag ? orgCuil : document.getElementById("pag-cuil").value.replace(/\D/g, "").trim();

  if (!predio || !orgNombre || orgCuil.length !== 11 || !pagNombre || pagCuil.length !== 11) {
    notificar("Completá Predio, Organizador, Pagador y CUIL/CUIT de 11 dígitos.", "err");
    return;
  }

  const jt = Number(document.getElementById("jefe-triple")?.value || 0);
  const st = Number(document.getElementById("sub-triple")?.value || 0);
  const jd = Number(document.getElementById("jefe-doble")?.value || 0);
  const sd = Number(document.getElementById("sub-doble")?.value || 0);
  const js = Number(document.getElementById("jefe-simple")?.value || 0);
  const ss = Number(document.getElementById("sub-simple")?.value || 0);

  const totalJefes = jt + jd + js;
  const totalSubs = st + sd + ss;
  if (totalJefes + totalSubs === 0) {
    notificar("Cargá al menos un efectivo (Jefe o Subalterno).", "err");
    return;
  }

  mostrarLoader("Adjuntando documentación y enviando solicitud...");

  const [hab, comp, cont] = await Promise.all([
    leerArchivoBase64("file-hab"),
    leerArchivoBase64("file-comp"),
    leerArchivoBase64("file-cont")
  ]);

  const cantDias = Number(document.getElementById("srv-dias").value || 1);
  const cantMoviles = Number(document.getElementById("cant-moviles").value || 0);
  const kmMovil = Number(document.getElementById("km-movil").value || 0);
  const cantMotos = Number(document.getElementById("cant-motos").value || 0);
  const kmMotos = Number(document.getElementById("km-motos").value || 0);
  const obs = document.getElementById("srv-obs").value.trim();

  let guardadosOk = 0;

  for (let d = 1; d <= cantDias; d++) {
    const fechaIso = document.getElementById(`dia-fecha-${d}`).value;
    const fechaArg = formatearFechaArg(fechaIso);
    const ini = document.getElementById(`dia-inicio-${d}`).value;
    const fin = document.getElementById(`dia-fin-${d}`).value;
    const horarioTxt = `${ini} a ${fin}`;
    const horasDia = calcularHorasTurno(ini, fin);

    const correlativo = STATE.servicios.length + d;
    const idBase = generarIdServicio(u.regional, u.dependencia, fechaArg, correlativo);
    const idDia = cantDias > 1 ? `${idBase}_D${d}` : idBase;

    const modulosJefes = (jt * 3) + (jd * 2) + (js * 1);
    const modulosSubs = (st * 3) + (sd * 2) + (ss * 1);
    const montoAdic = (modulosJefes * STATE.tarifas.precio_jefe) + (modulosSubs * STATE.tarifas.precio_sub);
    const litrosGasoil = cantMoviles * kmMovil * 0.12;
    const litrosNafta = cantMotos * kmMotos * 0.05;
    const montoComb = (litrosGasoil * STATE.tarifas.precio_gasoil) + (litrosNafta * STATE.tarifas.precio_nafta);
    const montoCanon = (cantMoviles + cantMotos) * STATE.tarifas.precio_canon;
    const montoTotal = montoAdic + montoComb + montoCanon;

    const modulosPredom = jt + st > 0 ? 3 : (jd + sd > 0 ? 2 : 1);

    const resp = await llamarGasPost({
      action: "crear_servicio",
      id_servicio: idDia,
      regional: u.regional || "Regional Quinta",
      dependencia: u.dependencia || "",
      fecha_evento: fechaArg,
      tipo_evento: tipoEvento,
      organizador: orgNombre,
      cuil_organizador: orgCuil,
      ubicacion_predio: predio,
      horario: horarioTxt,
      horas: horasDia,
      modulos: modulosPredom,
      cant_jefes: totalJefes,
      cant_subalternos: totalSubs,
      cant_moviles: cantMoviles,
      km_movil: kmMovil,
      precio_litro_combustible: STATE.tarifas.precio_gasoil,
      litros_combustible: litrosGasoil,
      cant_motos: cantMotos,
      km_motos: kmMotos,
      precio_litro_nafta: STATE.tarifas.precio_nafta,
      litros_nafta: litrosNafta,
      precio_canon_recurso: STATE.tarifas.precio_canon,
      monto_canon_recursos: montoCanon,
      monto_adicionales: montoAdic,
      monto_combustible: montoComb,
      monto_total: montoTotal,
      jefes_simples: js,
      subalternos_simples: ss,
      jefes_dobles: jd,
      subalternos_dobles: sd,
      jefes_triples: jt,
      subalternos_triples: st,
      pagador: pagNombre,
      cuil_pagador: pagCuil,
      observaciones: obs,
      estado_central: "🟡 Pendiente",
      archivo_hab_b64: hab.b64,
      archivo_hab_nombre: hab.nombre,
      archivo_hab_tipo: hab.tipo,
      archivo_comp_b64: comp.b64,
      archivo_comp_nombre: comp.nombre,
      archivo_comp_tipo: comp.tipo,
      archivo_cont_b64: cont.b64,
      archivo_cont_nombre: cont.nombre,
      archivo_cont_tipo: cont.tipo
    });

    if (resp && resp.status === "success") {
      guardadosOk++;
    }
  }

  await llamarGasPost({
    action: "registrar_auditoria",
    usuario: `${u.nombre || u.dni} (${u.rol})`,
    accion: "CREAR_SERVICIO",
    detalle: `Cargó ${guardadosOk} expediente(s) para ${tipoEvento} en ${predio}`
  });

  await cargarDatosIniciales(true);
  ocultarLoader();

  if (guardadosOk > 0) {
    notificar(`Solicitud enviada (${guardadosOk} expediente/s).`, "ok");
    cambiarTabColab("mis-servicios");
  } else {
    notificar("No se pudo guardar la solicitud.", "err");
  }
}

function cambiarTabColab(tab) {
  document.querySelectorAll("#nav-tabs-colab .tab-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tab === tab);
  });
  document.getElementById("colab-tab-cargar").classList.toggle("hidden", tab !== "cargar");
  document.getElementById("colab-tab-mis-servicios").classList.toggle("hidden", tab !== "mis-servicios");
  document.getElementById("colab-tab-enlaces-colab").classList.toggle("hidden", tab !== "enlaces-colab");

  if (tab === "mis-servicios") renderizarMisServicios();
  if (tab === "enlaces-colab") poblarSelectorEnlacesColab();
  refrescarIconos();
}

function renderizarMisServicios() {
  const dep = String(STATE.usuario?.dependencia || "").trim().toLowerCase();
  const q = String(document.getElementById("filtro-mis-servicios")?.value || "").trim().toLowerCase();

  const filtrados = STATE.servicios
    .filter(s => {
      const dFila = String(s["Dependencia"] || "").trim().toLowerCase();
      if (dFila !== dep) return false;
      if (!q) return true;
      return JSON.stringify(s).toLowerCase().includes(q);
    })
    .sort((a, b) => {
      const diff = parsearFechaArgATimestamp(b["Fecha Evento"]) - parsearFechaArgATimestamp(a["Fecha Evento"]);
      if (diff !== 0) return diff;
      return String(a["ID Servicio"] || "").localeCompare(String(b["ID Servicio"] || ""), "es-AR");
    });

  renderizarListaExpedientes(filtrados, "lista-mis-servicios", "paginacion-mis-servicios", paginaMisServicios, (p) => {
    paginaMisServicios = p;
    renderizarMisServicios();
  }, false);
}

// =========================================================================
// CARPETA 1: SERVICIOS (SE MUESTRA DIRECTO AL PRESIONAR "SERVICIOS")
// =========================================================================
function poblarFiltroDependenciasRegional() {
  const sel = document.getElementById("admin-filtro-dep");
  if (!sel) return;
  const actual = sel.value || "TODAS";
  const deps = [...new Set(
    STATE.servicios
      .filter(s => perteneceARegional(s["Regional"], s["Dependencia"]))
      .map(s => String(s["Dependencia"] || "").trim())
      .filter(Boolean)
  )].sort();

  sel.innerHTML = `<option value="TODAS">Todas las Dependencias (${STATE.regionalSeleccionada})</option>` +
    deps.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join("");

  if ([...sel.options].some(o => o.value === actual)) {
    sel.value = actual;
  }
}

function renderizarPanelAdmin() {
  STATE.expedientesAbiertos = true;

  const depFiltro = document.getElementById("admin-filtro-dep")?.value || "TODAS";
  const estFiltro = document.getElementById("admin-filtro-estado")?.value || "TODOS";
  const q = String(document.getElementById("admin-filtro-texto")?.value || "").trim().toLowerCase();

  const baseRegional = STATE.servicios.filter(s => perteneceARegional(s["Regional"], s["Dependencia"]));

  const total = baseRegional.length;
  const pendientes = baseRegional.filter(s => normalizarEstadoCentral(s["Estado Central"]) === "pendiente").length;
  const aprobados = baseRegional.filter(s => normalizarEstadoCentral(s["Estado Central"]) === "aprobado").length;
  const recaudacion = baseRegional.reduce((acc, s) => acc + (Number(s["Monto Total"]) || 0), 0);

  document.getElementById("kpi-total").textContent = total;
  document.getElementById("kpi-pendientes").textContent = pendientes;
  document.getElementById("kpi-aprobados").textContent = aprobados;
  document.getElementById("kpi-recaudacion").textContent = formatearMoneda(recaudacion);

  const filtrados = baseRegional
    .filter(s => {
      if (depFiltro !== "TODAS" && String(s["Dependencia"] || "").trim() !== depFiltro) return false;
      if (!coincideFiltroEstado(s["Estado Central"], estFiltro)) return false;
      if (q && !JSON.stringify(s).toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => {
      const diff = parsearFechaArgATimestamp(b["Fecha Evento"]) - parsearFechaArgATimestamp(a["Fecha Evento"]);
      if (diff !== 0) return diff;
      return String(a["ID Servicio"] || "").localeCompare(String(b["ID Servicio"] || ""), "es-AR");
    });

  document.getElementById("contador-resultados-admin").textContent = `${filtrados.length} expediente(s)`;

  renderizarListaExpedientes(filtrados, "admin-lista-servicios", "paginacion-admin", paginaAdmin, (p) => {
    paginaAdmin = p;
    renderizarPanelAdmin();
  }, true);
}

function renderizarListaExpedientes(lista, contId, pagId, paginaActual, onPageChange, mostrarAccionesAdmin) {
  const cont = document.getElementById(contId);
  const pag = document.getElementById(pagId);
  if (!cont || !pag) return;

  if (lista.length === 0) {
    cont.innerHTML = `<div class="info-banner">No hay expedientes para mostrar con los filtros actuales.</div>`;
    pag.innerHTML = "";
    return;
  }

  const totalPaginas = Math.ceil(lista.length / ITEMS_POR_PAGINA);
  const pagSegura = Math.min(Math.max(1, paginaActual), totalPaginas);
  const slice = lista.slice((pagSegura - 1) * ITEMS_POR_PAGINA, pagSegura * ITEMS_POR_PAGINA);

  cont.innerHTML = slice.map(s => {
    const id = String(s["ID Servicio"] || "").trim();
    const estRaw = String(s["Estado Central"] || "Pendiente");
    const estCanon = normalizarEstadoCentral(estRaw);
    const badgeClass = estCanon === "aprobado"
      ? "badge-aprobado"
      : (estCanon === "rechazado" ? "badge-rechazado" : "badge-pendiente");

    const enlacesDocs = [
      s["Enlace Habilitación"] ? `<a class="btn btn-secondary btn-sm" href="${escapeHtml(s["Enlace Habilitación"])}" target="_blank">Habilitación</a>` : "",
      s["Enlace Comprobante"] ? `<a class="btn btn-secondary btn-sm" href="${escapeHtml(s["Enlace Comprobante"])}" target="_blank">Comprobante</a>` : "",
      s["Enlace Contrato"] ? `<a class="btn btn-secondary btn-sm" href="${escapeHtml(s["Enlace Contrato"])}" target="_blank">Contrato</a>` : ""
    ].filter(Boolean).join("");

    const btnsAdmin = mostrarAccionesAdmin ? `
      <button class="btn btn-success btn-sm" onclick="cambiarEstadoServicio('${escapeJs(id)}', '🟢 Aprobado')">Aprobar</button>
      <button class="btn btn-danger btn-sm" onclick="cambiarEstadoServicio('${escapeJs(id)}', '🔴 Rechazado')">Rechazar</button>
    ` : "";

    return `
      <div class="expediente-card">
        <div class="expediente-header">
          <div>
            <div class="expediente-id">${escapeHtml(id)} — ${escapeHtml(s["Tipo de Evento"] || "")}</div>
            <div class="expediente-meta">
              <b>Dependencia:</b> ${escapeHtml(s["Dependencia"] || "-")} |
              <b>Fecha:</b> ${escapeHtml(formatearFechaArg(s["Fecha Evento"]))} |
              <b>Horario:</b> ${escapeHtml(s["Horario"] || "-")} |
              <b>Predio:</b> ${escapeHtml(s["Ubicación Predio"] || s["Predio"] || "-")}
            </div>
            <div class="expediente-meta">
              <b>Organizador:</b> ${escapeHtml(s["Organizador"] || "-")} (${escapeHtml(s["CUIL Organizador"] || "-")}) |
              <b>Pagador:</b> ${escapeHtml(s["Pagador"] || "-")} |
              <b>Monto Total:</b> <b>${formatearMoneda(s["Monto Total"])}</b>
            </div>
          </div>
          <span class="badge-estado ${badgeClass}">${escapeHtml(estRaw)}</span>
        </div>
        <div class="expediente-actions">
          ${btnsAdmin}
          ${enlacesDocs}
        </div>
      </div>
    `;
  }).join("");

  pag.innerHTML = totalPaginas > 1 ? Array.from({ length: totalPaginas }, (_, idx) => {
    const n = idx + 1;
    const cls = n === pagSegura ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm";
    return `<button class="${cls}" onclick="(${onPageChange.toString()})(${n})">${n}</button>`;
  }).join("") : "";
}

async function cambiarEstadoServicio(idServicio, nuevoEstado) {
  mostrarLoader("Actualizando estado del expediente...");
  const res = await llamarGasPost({
    action: nuevoEstado.toLowerCase().includes("aprobado") ? "aprobar_servicio" : "rechazar_servicio",
    id_servicio: idServicio
  });
  if (res && res.status === "success") {
    await llamarGasPost({
      action: "registrar_auditoria",
      usuario: `${STATE.usuario.nombre || STATE.usuario.dni} (${STATE.usuario.rol})`,
      accion: "ESTADO_SERVICIO",
      detalle: `${idServicio} -> ${nuevoEstado}`
    });
    await cargarDatosIniciales(true);
    renderizarPanelAdmin();
    notificar(`Expediente ${idServicio} actualizado a ${nuevoEstado}.`, "ok");
  } else {
    notificar("No se pudo actualizar el estado.", "err");
  }
  ocultarLoader();
}

// =========================================================================
// CARPETA 2: ASISTENCIAS (CON FIRMAS DE ENLACE FIRMA Y FIRMA RESPONSABLE)
// =========================================================================
function renderizarCarpetasAsistencias() {
  const cont = document.getElementById("lista-carpetas-asistencias");
  const pag = document.getElementById("paginacion-asistencias");
  if (!cont || !pag) return;

  const q = String(document.getElementById("filtro-carpeta-asistencia")?.value || "").trim().toLowerCase();

  const gruposMap = {};
  STATE.asistencia.forEach(reg => {
    const idSrv = String(reg["ID Servicio"] || "").trim();
    if (!idSrv) return;

    const srvMatch = STATE.servicios.find(s => String(s["ID Servicio"] || "").trim() === idSrv);
    const regSrv = srvMatch ? srvMatch["Regional"] : "";
    const depSrv = reg["Dependencia Solicitante"] || (srvMatch ? srvMatch["Dependencia"] : "");

    if (!perteneceARegional(regSrv, depSrv)) return;

    if (!gruposMap[idSrv]) {
      gruposMap[idSrv] = {
        idServicio: idSrv,
        dependencia: depSrv || "-",
        evento: reg["Tipo de Evento"] || (srvMatch ? srvMatch["Tipo de Evento"] : "-"),
        fecha: reg["Fecha del Evento"] || (srvMatch ? srvMatch["Fecha Evento"] : "-"),
        responsable: String(reg["Responsable Evento"] || "").trim(),
        dniResponsable: String(reg["DNI Responsable"] || "").trim(),
        firmaResponsable: obtenerValorFirmaResponsable(reg),
        registros: []
      };
    } else {
      if (!gruposMap[idSrv].responsable && reg["Responsable Evento"]) {
        gruposMap[idSrv].responsable = String(reg["Responsable Evento"]).trim();
      }
      if (!gruposMap[idSrv].dniResponsable && reg["DNI Responsable"]) {
        gruposMap[idSrv].dniResponsable = String(reg["DNI Responsable"]).trim();
      }
      if (!gruposMap[idSrv].firmaResponsable && obtenerValorFirmaResponsable(reg)) {
        gruposMap[idSrv].firmaResponsable = obtenerValorFirmaResponsable(reg);
      }
    }
    gruposMap[idSrv].registros.push(reg);
  });

  let grupos = Object.values(gruposMap);
  if (q) {
    grupos = grupos.filter(g =>
      g.idServicio.toLowerCase().includes(q) ||
      String(g.dependencia).toLowerCase().includes(q) ||
      String(g.evento).toLowerCase().includes(q) ||
      g.registros.some(r => JSON.stringify(r).toLowerCase().includes(q))
    );
  }

  const diagHtml = renderizarCajaDiagnosticoFirmas(grupos);

  if (grupos.length === 0) {
    cont.innerHTML = `${diagHtml}<div class="info-banner">No hay planillas de asistencia vinculadas a servicios en esta regional.</div>`;
    pag.innerHTML = "";
    return;
  }

  const totalPaginas = Math.ceil(grupos.length / ITEMS_POR_PAGINA);
  const pagSegura = Math.min(Math.max(1, paginaAsistencias), totalPaginas);
  const slice = grupos.slice((pagSegura - 1) * ITEMS_POR_PAGINA, pagSegura * ITEMS_POR_PAGINA);

  cont.innerHTML = diagHtml + slice.map((g, idx) => {
    const bodyId = `acord-asist-${pagSegura}-${idx}`;
    const filasHtml = g.registros.map((r, i) => {
      const rawFirma = obtenerValorFirmaEfectivo(r);
      const srcFirma = normalizarSrcFirma(rawFirma);
      const esEnlaceExterno = srcFirma.startsWith("http");
      const firmaCelda = srcFirma
        ? `<img src="${escapeHtml(srcFirma)}" alt="Firma" style="height:30px; max-width:96px; object-fit:contain; border:1px solid #e2e8f0; background:#fff; padding:2px;" />${esEnlaceExterno ? `<div style="margin-top:2px;"><a href="${escapeHtml(rawFirma)}" target="_blank" style="font-size:0.7rem;">Ver firma</a></div>` : ""}`
        : `<span style="color:#64748b; font-size:0.75rem;">Sin firma digital</span>`;

      return `
        <tr>
          <td>${i + 1}</td>
          <td>${escapeHtml(r["Jerarquía"] || "-")}</td>
          <td>${escapeHtml(obtenerNombreEfectivo(r))}</td>
          <td>${escapeHtml(r["DNI"] || "-")}</td>
          <td>${escapeHtml(r["Puesto Asignado"] || "-")}</td>
          <td>${escapeHtml(r["Fecha Hora Fichaje"] || "-")}</td>
          <td>${firmaCelda}</td>
        </tr>
      `;
    }).join("");

    const srcResp = normalizarSrcFirma(g.firmaResponsable);
    const bloqueResp = (g.responsable || g.dniResponsable || srcResp) ? `
      <div style="margin-top:10px; padding:10px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <div style="font-size:0.82rem;">
          <b>Encargado / Responsable:</b> ${escapeHtml(g.responsable || "-")} | <b>DNI:</b> ${escapeHtml(g.dniResponsable || "-")}
        </div>
        <div>
          ${srcResp ? `<img src="${escapeHtml(srcResp)}" alt="Firma Responsable" style="height:34px; max-width:120px; object-fit:contain; border:1px solid #cbd5e1; background:#fff; padding:2px;" />` : `<span style="color:#64748b; font-size:0.75rem;">Sin firma del encargado</span>`}
        </div>
      </div>
    ` : "";

    return `
      <div class="acordeon-item">
        <div class="acordeon-header" onclick="toggleAcordeon('${bodyId}')">
          <div>
            <span>ID Servicio: ${escapeHtml(g.idServicio)}</span>
            <span style="font-weight:500; color:#475569; margin-left:10px; font-size:0.84rem;">
              ${escapeHtml(g.evento)} | ${escapeHtml(g.dependencia)} (${g.registros.length} efectivo/s)
            </span>
          </div>
          <button type="button" class="btn btn-primary btn-sm" onclick="event.stopPropagation(); descargarPdfAsistenciaPWA('${escapeJs(g.idServicio)}')">
            <i data-lucide="file-down" class="icon-xs"></i> Descargar PDF
          </button>
        </div>
        <div id="${bodyId}" class="acordeon-body hidden">
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>N°</th>
                  <th>Jerarquía</th>
                  <th>Apellido y Nombre</th>
                  <th>DNI</th>
                  <th>Puesto / Módulo</th>
                  <th>Fichaje</th>
                  <th>Firma</th>
                </tr>
              </thead>
              <tbody>${filasHtml}</tbody>
            </table>
          </div>
          ${bloqueResp}
        </div>
      </div>
    `;
  }).join("");

  pag.innerHTML = totalPaginas > 1 ? Array.from({ length: totalPaginas }, (_, i) => {
    const n = i + 1;
    const cls = n === pagSegura ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm";
    return `<button class="${cls}" onclick="paginaAsistencias=${n}; renderizarCarpetasAsistencias()">${n}</button>`;
  }).join("") : "";

  refrescarIconos();
}

function toggleAcordeon(id) {
  const el = document.getElementById(id);
  if (el) el.classList.toggle("hidden");
}

// =========================================================================
// PDF DE ASISTENCIA ESTILO PWA (CON FIRMAS RESUELTAS DE COL K Y COL N)
// =========================================================================
function obtenerUrlFichajeQr(idServicio) {
  const u = new URL(GAS_WEB_APP_URL);
  u.searchParams.set("id_servicio", idServicio);
  return u.toString();
}

function obtenerUrlLiquidacionQr(idServicio) {
  const u = new URL(GAS_WEB_APP_URL);
  u.searchParams.set("action", "liquidar_qr");
  u.searchParams.set("id_servicio", idServicio);
  return u.toString();
}

function generarQrDataUrl(texto) {
  return new Promise((resolve) => {
    const tmp = document.createElement("div");
    tmp.style.position = "fixed";
    tmp.style.left = "-9999px";
    document.body.appendChild(tmp);
    try {
      new QRCode(tmp, {
        text: texto,
        width: 160,
        height: 160,
        correctLevel: QRCode.CorrectLevel.M
      });
      setTimeout(() => {
        const img = tmp.querySelector("img");
        const canvas = tmp.querySelector("canvas");
        let dataUrl = "";
        if (img && img.src) dataUrl = img.src;
        else if (canvas) dataUrl = canvas.toDataURL("image/png");
        tmp.remove();
        resolve(dataUrl);
      }, 60);
    } catch (e) {
      tmp.remove();
      resolve("");
    }
  });
}

async function descargarPdfAsistenciaPWA(idServicio) {
  const registros = STATE.asistencia.filter(r => String(r["ID Servicio"] || "").trim() === idServicio);
  if (registros.length === 0) {
    notificar("No hay registros de asistencia para este ID de servicio.", "warn");
    return;
  }

  mostrarLoader("Generando planilla PDF oficial y cargando firmas...");
  const srv = STATE.servicios.find(s => String(s["ID Servicio"] || "").trim() === idServicio) || {};
  const urlLiquidacion = obtenerUrlLiquidacionQr(idServicio);
  const qrDataUrl = await generarQrDataUrl(urlLiquidacion);

  const firmasResueltas = await Promise.all(
    registros.map(r => resolverFirmaDataUrl(obtenerValorFirmaEfectivo(r)))
  );
  const mapaFirmas = new Map();
  registros.forEach((r, idx) => {
    mapaFirmas.set(r, firmasResueltas[idx] || "");
  });

  const regConResp = registros.find(r =>
    String(r["Responsable Evento"] || "").trim() ||
    String(r["DNI Responsable"] || "").trim() ||
    String(obtenerValorFirmaResponsable(r) || "").trim()
  ) || registros[0];

  const respNombre = String(regConResp["Responsable Evento"] || "").trim();
  const respDni = String(regConResp["DNI Responsable"] || "").trim();
  const respFirmaDataUrl = await resolverFirmaDataUrl(obtenerValorFirmaResponsable(regConResp));

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  const ahoraTxt = new Date().toLocaleString("es-AR", {
    day: "2-digit", month: "2-digit", year: "2-digit",
    hour: "2-digit", minute: "2-digit"
  });
  const eventoNombre = registros[0]["Tipo de Evento"] || srv["Tipo de Evento"] || "-";
  const fechaEvento = formatearFechaArg(registros[0]["Fecha del Evento"] || srv["Fecha Evento"] || "-");
  const horarioEvento = srv["Horario"] || "-";
  const predioEvento = registros[0]["Ubicación / Predio"] || srv["Ubicación Predio"] || srv["Predio"] || "-";
  const regionalNombre = (srv["Regional"] || STATE.regionalSeleccionada || "REGIONAL QUINTA").toUpperCase();

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(ahoraTxt, 10, 8);
  doc.text(`Planilla de Asistencia - ${eventoNombre}`, 105, 8, { align: "center" });

  doc.setFillColor(13, 43, 91);
  doc.rect(10, 11, 190, 20, "F");
  doc.setFillColor(212, 175, 55);
  doc.rect(10, 31, 190, 1.2, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("POLICÍA DE LA PROVINCIA DE LA RIOJA", 105, 19, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(`${regionalNombre} - PLANILLA OFICIAL DE ASISTENCIA DIGITAL`, 105, 26.5, { align: "center" });

  let y = 36;
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.roundedRect(10, y, 190, 36, 3, 3, "FD");

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(8.5);
  doc.setFont("helvetica", "bold");
  doc.text("ID Servicio:", 14, y + 7);
  doc.setFont("helvetica", "normal");
  doc.text(String(idServicio), 34, y + 7);

  doc.setFont("helvetica", "bold");
  doc.text("Fecha:", 102, y + 7);
  doc.setFont("helvetica", "normal");
  doc.text(String(fechaEvento), 115, y + 7);

  doc.setFont("helvetica", "bold");
  doc.text("Evento:", 14, y + 14);
  doc.setFont("helvetica", "normal");
  doc.text(doc.splitTextToSize(String(eventoNombre), 62)[0] || "-", 28, y + 14);

  doc.setFont("helvetica", "bold");
  doc.text("Horario:", 102, y + 14);
  doc.setFont("helvetica", "normal");
  doc.text(String(horarioEvento), 117, y + 14);

  doc.setFont("helvetica", "bold");
  doc.text("Predio / Lugar:", 14, y + 21);
  doc.setFont("helvetica", "normal");
  doc.text(doc.splitTextToSize(String(predioEvento), 128)[0] || "-", 38, y + 21);

  doc.setFont("helvetica", "bold");
  doc.text("Total Efectivos Presentes:", 14, y + 28);
  doc.setFont("helvetica", "normal");
  doc.text(`${registros.length} efectivo(s)`, 56, y + 28);

  doc.setFillColor(255, 255, 255);
  doc.roundedRect(166, y + 2.5, 30, 31, 2, 2, "FD");
  if (qrDataUrl) {
    try {
      doc.addImage(qrDataUrl, "PNG", 172, y + 4, 18, 18);
    } catch (e) {}
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.5);
  doc.setTextColor(15, 23, 42);
  doc.text("LIQUIDACIÓN QR", 181, y + 28.5, { align: "center" });

  y += 42;

  const gruposModulo = [
    { key: "triple", tituloBase: "MÓDULO TRIPLE (12h)", color: [139, 0, 0], items: [] },
    { key: "doble", tituloBase: "MÓDULO DOBLE (8h)", color: [13, 43, 91], items: [] },
    { key: "simple", tituloBase: "MÓDULO SIMPLE (4h)", color: [30, 126, 52], items: [] }
  ];

  registros.forEach(r => {
    const puesto = String(r["Puesto Asignado"] || "").toLowerCase();
    if (puesto.includes("triple")) gruposModulo[0].items.push(r);
    else if (puesto.includes("doble")) gruposModulo[1].items.push(r);
    else gruposModulo[2].items.push(r);
  });

  const cols = [
    { titulo: "N°", x: 10, w: 10, align: "center" },
    { titulo: "Jerarquía", x: 20, w: 34, align: "left" },
    { titulo: "Apellido y Nombre", x: 54, w: 50, align: "left" },
    { titulo: "DNI", x: 104, w: 24, align: "center" },
    { titulo: "Módulo", x: 128, w: 38, align: "left" },
    { titulo: "Firma Digital", x: 166, w: 34, align: "center" }
  ];

  const altoFila = 13;

  gruposModulo.forEach(grp => {
    if (grp.items.length === 0) return;

    if (y + 24 > 275) {
      doc.addPage();
      y = 14;
    }

    doc.setFillColor(grp.color[0], grp.color[1], grp.color[2]);
    doc.rect(10, y, 190, 7.5, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(`${grp.tituloBase} - ${grp.items.length} efectivo(s)`, 13, y + 5);
    y += 7.5;

    doc.setFillColor(226, 232, 240);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.3);
    cols.forEach(c => {
      doc.rect(c.x, y, c.w, 7, "FD");
      doc.setTextColor(15, 23, 42);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      const tx = c.align === "center" ? c.x + c.w / 2 : c.x + 2;
      doc.text(c.titulo, tx, y + 4.7, { align: c.align });
    });
    y += 7;

    grp.items.forEach((r, idx) => {
      if (y + altoFila > 275) {
        doc.addPage();
        y = 14;
      }

      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      cols.forEach(c => doc.rect(c.x, y, c.w, altoFila, "FD"));

      const nombre = String(obtenerNombreEfectivo(r) || "-");
      const jerarquia = String(r["Jerarquía"] || "-");
      const dni = String(r["DNI"] || "-");
      const puesto = String(r["Puesto Asignado"] || "-");
      const firmaDataUrl = mapaFirmas.get(r) || "";

      doc.setTextColor(15, 23, 42);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.text(String(idx + 1), 15, y + 8, { align: "center" });

      doc.setFont("helvetica", "normal");
      const jerLines = doc.splitTextToSize(jerarquia, 31);
      doc.text(jerLines.slice(0, 2), 22, y + 5.5);

      doc.setFont("helvetica", "bold");
      const nomLines = doc.splitTextToSize(nombre, 47);
      doc.text(nomLines.slice(0, 2), 56, y + 5.5);

      doc.setFont("helvetica", "normal");
      doc.text(dni, 116, y + 8, { align: "center" });

      doc.setFont("helvetica", "bold");
      const pueLines = doc.splitTextToSize(puesto, 35);
      doc.text(pueLines.slice(0, 2), 130, y + 5.5);

      if (firmaDataUrl && firmaDataUrl.startsWith("data:image")) {
        try {
          const fmt = firmaDataUrl.includes("image/jpeg") || firmaDataUrl.includes("image/jpg") ? "JPEG" : "PNG";
          doc.addImage(firmaDataUrl, fmt, 168, y + 1.5, 30, altoFila - 3);
        } catch (e) {
          doc.setFont("helvetica", "normal");
          doc.setFontSize(7);
          doc.setTextColor(71, 85, 105);
          doc.text("Firmado", 183, y + 8, { align: "center" });
        }
      } else {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        doc.setTextColor(148, 163, 184);
        doc.text("Sin firma digital", 183, y + 8, { align: "center" });
      }

      y += altoFila;
    });

    y += 5;
  });

  if (y + 38 > 282) {
    doc.addPage();
    y = 14;
  }

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(13, 43, 91);
  doc.setLineWidth(0.4);
  doc.roundedRect(10, y, 190, 34, 3, 3, "FD");

  doc.setTextColor(13, 43, 91);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text("CONFORMIDAD DEL ENCARGADO DEL EVENTO / SERVICIO", 14, y + 6);
  doc.setDrawColor(203, 213, 225);
  doc.line(14, y + 8, 196, y + 8);

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("Apellido y Nombre Completo:", 14, y + 15);
  doc.setFont("helvetica", "normal");
  doc.text(respNombre || "________________________________________", 14, y + 20);

  doc.setFont("helvetica", "bold");
  doc.text("D.N.I. N°:", 14, y + 28);
  doc.setFont("helvetica", "normal");
  doc.text(respDni || "______________________", 32, y + 28);

  doc.setLineDashPattern([1.5, 1.5], 0);
  doc.setDrawColor(100, 116, 139);
  doc.roundedRect(128, y + 10.5, 66, 17, 2, 2, "S");
  doc.setLineDashPattern([], 0);

  if (respFirmaDataUrl && respFirmaDataUrl.startsWith("data:image")) {
    try {
      const fmtR = respFirmaDataUrl.includes("image/jpeg") || respFirmaDataUrl.includes("image/jpg") ? "JPEG" : "PNG";
      doc.addImage(respFirmaDataUrl, fmtR, 131, y + 12, 60, 14);
    } catch (e) {}
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text("Firma y Aclaración del Encargado del Evento", 161, y + 31.5, { align: "center" });

  ocultarLoader();
  doc.save(`Asistencia_${idServicio}.pdf`);
}

// =========================================================================
// CARPETA 3: ENLACES QR (ADMIN Y COLABORADOR)
// =========================================================================
function poblarSelectorEnlaces() {
  const q = String(document.getElementById("filtro-select-enlace")?.value || "").trim().toLowerCase();
  const sel = document.getElementById("select-servicio-enlace");
  if (!sel) return;

  const aprobados = STATE.servicios.filter(s => {
    if (!perteneceARegional(s["Regional"], s["Dependencia"])) return false;
    if (normalizarEstadoCentral(s["Estado Central"]) !== "aprobado") return false;
    if (!q) return true;
    return JSON.stringify(s).toLowerCase().includes(q);
  });

  if (aprobados.length === 0) {
    sel.innerHTML = `<option value="">No hay servicios aprobados que coincidan</option>`;
    document.getElementById("contenedor-enlace-seleccionado").innerHTML = "";
    return;
  }

  sel.innerHTML = aprobados.map(s => {
    const id = String(s["ID Servicio"] || "").trim();
    return `<option value="${escapeHtml(id)}">${escapeHtml(id)} — ${escapeHtml(s["Tipo de Evento"] || "")} (${escapeHtml(s["Dependencia"] || "")})</option>`;
  }).join("");

  mostrarTarjetaEnlaceSeleccionado();
}

async function mostrarTarjetaEnlaceSeleccionado() {
  const id = document.getElementById("select-servicio-enlace")?.value;
  const cont = document.getElementById("contenedor-enlace-seleccionado");
  if (!cont) return;
  if (!id) {
    cont.innerHTML = "";
    return;
  }
  await renderizarTarjetaQr(id, cont);
}

function poblarSelectorEnlacesColab() {
  const dep = String(STATE.usuario?.dependencia || "").trim().toLowerCase();
  const q = String(document.getElementById("filtro-select-enlace-colab")?.value || "").trim().toLowerCase();
  const sel = document.getElementById("select-servicio-enlace-colab");
  if (!sel) return;

  const aprobados = STATE.servicios.filter(s => {
    if (String(s["Dependencia"] || "").trim().toLowerCase() !== dep) return false;
    if (normalizarEstadoCentral(s["Estado Central"]) !== "aprobado") return false;
    if (!q) return true;
    return JSON.stringify(s).toLowerCase().includes(q);
  });

  if (aprobados.length === 0) {
    sel.innerHTML = `<option value="">No hay servicios aprobados en tu dependencia</option>`;
    document.getElementById("contenedor-enlace-colab").innerHTML = "";
    return;
  }

  sel.innerHTML = aprobados.map(s => {
    const id = String(s["ID Servicio"] || "").trim();
    return `<option value="${escapeHtml(id)}">${escapeHtml(id)} — ${escapeHtml(s["Tipo de Evento"] || "")}</option>`;
  }).join("");

  mostrarTarjetaEnlaceColab();
}

async function mostrarTarjetaEnlaceColab() {
  const id = document.getElementById("select-servicio-enlace-colab")?.value;
  const cont = document.getElementById("contenedor-enlace-colab");
  if (!cont) return;
  if (!id) {
    cont.innerHTML = "";
    return;
  }
  await renderizarTarjetaQr(id, cont);
}

async function renderizarTarjetaQr(idServicio, contenedor) {
  const srv = STATE.servicios.find(s => String(s["ID Servicio"] || "").trim() === idServicio) || {};
  const urlFichaje = obtenerUrlFichajeQr(idServicio);
  const qrImg = await generarQrDataUrl(urlFichaje);

  contenedor.innerHTML = `
    <div class="expediente-card" style="display:flex; gap:18px; align-items:center; flex-wrap:wrap;">
      <div style="background:#fff; padding:10px; border:1px solid #cbd5e1; border-radius:10px;">
        ${qrImg ? `<img src="${qrImg}" alt="QR Asistencia" style="width:140px; height:140px; display:block;" />` : ""}
      </div>
      <div style="flex:1; min-width:240px;">
        <div class="expediente-id">${escapeHtml(idServicio)}</div>
        <div class="expediente-meta"><b>Evento:</b> ${escapeHtml(srv["Tipo de Evento"] || "-")}</div>
        <div class="expediente-meta"><b>Fecha y Horario:</b> ${escapeHtml(formatearFechaArg(srv["Fecha Evento"]))} | ${escapeHtml(srv["Horario"] || "-")}</div>
        <div class="expediente-meta"><b>Dependencia:</b> ${escapeHtml(srv["Dependencia"] || "-")}</div>
        <div class="form-group" style="margin-top:8px;">
          <label>Enlace de Fichaje de Asistencia</label>
          <input type="text" readonly value="${escapeHtml(urlFichaje)}" onclick="this.select()" />
        </div>
        <div class="expediente-actions">
          <button class="btn btn-primary btn-sm" onclick="copiarTexto('${escapeJs(urlFichaje)}')">
            <i data-lucide="copy" class="icon-xs"></i> Copiar Enlace
          </button>
          <a class="btn btn-success btn-sm" href="${escapeHtml(urlFichaje)}" target="_blank">
            <i data-lucide="external-link" class="icon-xs"></i> Abrir Planilla
          </a>
        </div>
      </div>
    </div>
  `;
  refrescarIconos();
}

function copiarTexto(txt) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(() => notificar("Enlace copiado al portapapeles.", "ok"));
  } else {
    notificar("Seleccioná y copiá el enlace del campo de texto.", "warn");
  }
}

// =========================================================================
// CONFIGURACIÓN, TARIFAS, USUARIOS Y AUDITORÍA
// =========================================================================
function cargarInputsTarifas() {
  if (document.getElementById("cfg-jefe")) document.getElementById("cfg-jefe").value = STATE.tarifas.precio_jefe;
  if (document.getElementById("cfg-sub")) document.getElementById("cfg-sub").value = STATE.tarifas.precio_sub;
  if (document.getElementById("cfg-gasoil")) document.getElementById("cfg-gasoil").value = STATE.tarifas.precio_gasoil;
  if (document.getElementById("cfg-nafta")) document.getElementById("cfg-nafta").value = STATE.tarifas.precio_nafta;
  if (document.getElementById("cfg-canon")) document.getElementById("cfg-canon").value = STATE.tarifas.precio_canon;
}

async function alternarMantenimiento() {
  const nuevoEstado = STATE.mantenimiento ? "INACTIVO" : "ACTIVO";
  mostrarLoader("Actualizando modo mantenimiento...");
  const res = await llamarGasPost({
    action: "set_mantenimiento",
    estado: nuevoEstado
  });
  if (res && res.status === "success") {
    STATE.mantenimiento = nuevoEstado === "ACTIVO";
    actualizarIndicadorMantenimiento();
    await llamarGasPost({
      action: "registrar_auditoria",
      usuario: `${STATE.usuario.nombre || STATE.usuario.dni} (${STATE.usuario.rol})`,
      accion: "MODO_MANTENIMIENTO",
      detalle: `Estado cambiado a ${nuevoEstado}`
    });
    notificar(`Modo mantenimiento: ${nuevoEstado}`, "ok");
  } else {
    notificar("No se pudo cambiar el modo mantenimiento.", "err");
  }
  ocultarLoader();
}

async function guardarTarifas(e) {
  e.preventDefault();
  const nuevas = {
    precio_jefe: Number(document.getElementById("cfg-jefe").value || 0),
    precio_sub: Number(document.getElementById("cfg-sub").value || 0),
    precio_gasoil: Number(document.getElementById("cfg-gasoil").value || 0),
    precio_nafta: Number(document.getElementById("cfg-nafta").value || 0),
    precio_canon: Number(document.getElementById("cfg-canon").value || 0)
  };

  mostrarLoader("Guardando tarifas...");
  const res = await llamarGasPost({
    action: "guardar_tarifas",
    tarifas: nuevas
  });
  if (res && res.status === "success") {
    STATE.tarifas = nuevas;
    recalcularTodo();
    await llamarGasPost({
      action: "registrar_auditoria",
      usuario: `${STATE.usuario.nombre || STATE.usuario.dni} (${STATE.usuario.rol})`,
      accion: "ACTUALIZAR_TARIFAS",
      detalle: JSON.stringify(nuevas)
    });
    notificar("Tarifas actualizadas.", "ok");
  } else {
    notificar("No se pudieron guardar las tarifas.", "err");
  }
  ocultarLoader();
}

async function guardarUsuario(e) {
  e.preventDefault();
  const dni = String(document.getElementById("usr-dni").value || "").replace(/\D/g, "").trim();
  const nombre = document.getElementById("usr-nombre").value.trim();
  const regional = document.getElementById("usr-regional").value.trim();
  const dependencia = document.getElementById("usr-dependencia").value.trim();
  const rol = document.getElementById("usr-rol").value.trim();

  if (!dni || !nombre || !regional || !dependencia) {
    notificar("Completá todos los campos obligatorios.", "err");
    return;
  }

  mostrarLoader("Guardando usuario...");
  const res = await llamarGasPost({
    action: "crear_usuario",
    dni,
    nombre,
    regional,
    dependencia,
    rol
  });

  if (res && res.status === "success") {
    await llamarGasPost({
      action: "registrar_auditoria",
      usuario: `${STATE.usuario.nombre || STATE.usuario.dni} (${STATE.usuario.rol})`,
      accion: "GUARDAR_USUARIO",
      detalle: `${dni} - ${nombre} (${rol} - ${regional} / ${dependencia})`
    });
    await cargarDatosIniciales(true);
    renderizarTablaUsuarios();
    e.target.reset();
    notificar("Usuario guardado correctamente.", "ok");
  } else {
    notificar("No se pudo guardar el usuario.", "err");
  }
  ocultarLoader();
}

function renderizarTablaUsuarios() {
  const tbody = document.getElementById("tbody-usuarios");
  if (!tbody) return;
  tbody.innerHTML = STATE.usuarios.map(u => `
    <tr>
      <td>${escapeHtml(u.dni)}</td>
      <td>${escapeHtml(u.nombre)}</td>
      <td>${escapeHtml(u.regional || "-")}</td>
      <td>${escapeHtml(u.dependencia || "-")}</td>
      <td>${escapeHtml(u.rol || "Colaborador")}</td>
    </tr>
  `).join("");
}

function renderizarTablaAuditoria() {
  const tbody = document.getElementById("tbody-auditoria");
  if (!tbody) return;
  tbody.innerHTML = STATE.auditoria.slice().reverse().slice(0, 50).map(a => `
    <tr>
      <td>${escapeHtml(a.fecha || "")}</td>
      <td>${escapeHtml(a.usuario || "")}</td>
      <td>${escapeHtml(a.accion || "")}</td>
      <td>${escapeHtml(a.detalle || "")}</td>
    </tr>
  `).join("");
}
