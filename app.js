import { guardarGasto, borrarGasto, listarGastos, leerAjuste, guardarAjuste } from './db.js';

// ---------- 1. Datos fijos ----------
const NOMBRE = 'David';
const CATEGORIAS = {
  Comida: ['almuerzo', 'desayuno', 'cena', 'comida', 'cafe', 'café', 'onces', 'mercado', 'restaurante', 'domicilio', 'pan'],
  Transporte: ['taxi', 'uber', 'didi', 'bus', 'transmilenio', 'sitp', 'gasolina', 'parqueadero', 'peaje'],
  Ocio: ['cine', 'fiesta', 'salida', 'juego', 'concierto', 'netflix', 'spotify'],
  Compras: ['ropa', 'zapatos', 'regalo', 'tienda'],
  Estudio: ['universidad', 'libro', 'fotocopias', 'curso', 'impresion', 'impresión'],
  Hogar: ['aseo', 'arreglo'],
};
const TITULOS = { gastos: 'Gastos', resumen: 'Resumen', ajustes: 'Ajustes' };

let gastos = [];
let presupuesto = 0;
let editando = null;   // el gasto que se está editando; null si es uno nuevo

// ---------- 2. Ayudantes ----------
const $ = id => document.getElementById(id);
const pesos = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('es-CO');
const capitalizar = t => t.charAt(0).toUpperCase() + t.slice(1);

function hoyISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fechaCorta(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a, m - 1, d).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
}

function saludo() {
  const h = new Date().getHours();
  const parte = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
  return `${parte}, ${NOMBRE}`;
}

// ---------- 3. Entender "almuerzo 18000" ----------
function adivinarCategoria(texto) {
  for (const [categoria, palabras] of Object.entries(CATEGORIAS)) {
    if (palabras.some(p => texto.includes(p))) return categoria;
  }
  return 'Otros';
}

function interpretar(texto) {
  const limpio = texto.trim().toLowerCase();
  const m = limpio.match(/(\d[\d.,]*)(?:\s*(k|mil)\b)?/);
  if (!m) return null;
  let monto = Number(m[1].replace(/[.,]/g, ''));
  if (m[2]) monto *= 1000;
  if (!monto) return null;
  const descripcion = (limpio.slice(0, m.index) + ' ' + limpio.slice(m.index + m[0].length))
    .replace(/\s+/g, ' ').trim() || 'gasto';
  return { monto, descripcion, categoria: adivinarCategoria(descripcion) };
}

// ---------- 4. Cálculos del presupuesto ----------
function calcular() {
  const hoy = hoyISO();
  const delMes = gastos.filter(g => g.fecha.startsWith(hoy.slice(0, 7)));
  const totalMes = delMes.reduce((s, g) => s + g.monto, 0);
  const gastadoHoy = delMes.filter(g => g.fecha === hoy).reduce((s, g) => s + g.monto, 0);
  const d = new Date();
  const diasMes = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const diasQueFaltan = diasMes - d.getDate() + 1;
  const cupoHoy = (presupuesto - (totalMes - gastadoHoy)) / diasQueFaltan;
  return { delMes, totalMes, gastadoHoy, quedaHoy: cupoHoy - gastadoHoy, libreMes: presupuesto - totalMes };
}

// ---------- 5. Pintar la pantalla ----------
function filaGasto(g) {
  const li = document.createElement('li');
  li.className = 'gasto';
  li.innerHTML = '<div class="gasto-texto"><p class="gasto-desc"></p><p class="gasto-meta"></p></div><p class="gasto-monto"></p><button class="borrar" aria-label="Borrar gasto">×</button>';
  li.querySelector('.gasto-desc').textContent = capitalizar(g.descripcion);
  li.querySelector('.gasto-meta').textContent = `${g.categoria} · ${fechaCorta(g.fecha)}`;
  li.querySelector('.gasto-monto').textContent = pesos(g.monto);
  li.addEventListener('click', () => abrirHoja(g));
  li.querySelector('.borrar').addEventListener('click', async e => {
    e.stopPropagation();   // que el toque en la × no abra también la edición
    if (!confirm(`¿Borrar "${g.descripcion}" por ${pesos(g.monto)}?`)) return;
    await borrarGasto(g.id);
    await cargar();
  });
  return li;
}

function llenarLista(ul, lista, textoVacio) {
  ul.replaceChildren(...lista.map(filaGasto));
  if (!lista.length) {
    const li = document.createElement('li');
    li.className = 'vacio';
    li.textContent = textoVacio;
    ul.append(li);
  }
}

function pintarBarras(delMes) {
  const totales = {};
  delMes.forEach(g => { totales[g.categoria] = (totales[g.categoria] || 0) + g.monto; });
  const filas = Object.entries(totales).sort((a, b) => b[1] - a[1]);
  if (!filas.length) { $('barras').textContent = 'Sin gastos este mes.'; return; }
  const max = filas[0][1];
  $('barras').replaceChildren(...filas.map(([cat, total]) => {
    const div = document.createElement('div');
    div.className = 'barra-cat';
    div.innerHTML = '<p><span class="cat"></span><span class="monto"></span></p><div class="barra"><span></span></div>';
    div.querySelector('.cat').textContent = cat;
    div.querySelector('.monto').textContent = pesos(total);
    div.querySelector('.barra span').style.width = (total / max * 100) + '%';
    return div;
  }));
}

function pintar() {
  const c = calcular();
  $('fecha').textContent = capitalizar(new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' }));

  if (presupuesto > 0) {
    $('queda-hoy').textContent = pesos(c.quedaHoy);
    $('queda-hoy').classList.toggle('negativo', c.quedaHoy < 0);
    $('barra-mes').style.width = Math.min(100, c.totalMes / presupuesto * 100) + '%';
    $('nota-mes').textContent = `Llevas ${pesos(c.totalMes)} de ${pesos(presupuesto)} este mes`;
    $('libre-mes').textContent = pesos(c.libreMes);
  } else {
    $('queda-hoy').textContent = '—';
    $('barra-mes').style.width = '0%';
    $('nota-mes').textContent = 'Define tu presupuesto en Ajustes';
    $('libre-mes').textContent = '—';
  }
  $('gastado-hoy').textContent = pesos(c.gastadoHoy);
  $('total-mes').textContent = pesos(c.totalMes);

  llenarLista($('ultimos'), gastos.slice(0, 5), 'Aún no hay gastos. Toca + para agregar uno.');
  llenarLista($('lista-gastos'), gastos, 'Aún no hay gastos.');
  pintarBarras(c.delMes);
}

async function cargar() {
  gastos = await listarGastos();
  gastos.sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.creado || 0) - (a.creado || 0));
  presupuesto = (await leerAjuste('presupuesto')) || 0;
  $('presupuesto').value = presupuesto ? presupuesto.toLocaleString('es-CO') : '';
  pintar();
}

// ---------- 6. Cambiar de pantalla ----------
function mostrar(nombre) {
  document.querySelectorAll('.vista').forEach(v => { v.hidden = v.id !== `vista-${nombre}`; });
  document.querySelectorAll('.menu [data-ir]').forEach(b => b.classList.toggle('activo', b.dataset.ir === nombre));
  $('saludo').textContent = nombre === 'hoy' ? saludo() : TITULOS[nombre];
  window.scrollTo(0, 0);
}
document.querySelectorAll('[data-ir]').forEach(b => b.addEventListener('click', () => mostrar(b.dataset.ir)));

// ---------- 7. Agregar y editar gasto ----------
const hoja = $('hoja');
$('categoria').append(...[...Object.keys(CATEGORIAS), 'Otros'].map(c => new Option(c, c)));

function abrirHoja(gasto = null) {
  editando = gasto;
  $('form-gasto').reset();
  $('titulo-hoja').textContent = gasto ? 'Editar gasto' : 'Nuevo gasto';
  $('entrada').value = gasto ? `${gasto.descripcion} ${gasto.monto}` : '';
  $('categoria').value = gasto ? gasto.categoria : 'Otros';
  $('fecha-gasto').value = gasto ? gasto.fecha : hoyISO();
  $('previa').textContent = gasto
    ? `${capitalizar(gasto.descripcion)} · ${pesos(gasto.monto)}`
    : 'Escribe qué fue y cuánto costó';
  hoja.showModal();
  if (!gasto) $('entrada').focus();
}

$('btn-agregar').addEventListener('click', () => abrirHoja());
$('cancelar').addEventListener('click', () => hoja.close());

$('entrada').addEventListener('input', () => {
  const g = interpretar($('entrada').value);
  if (g) {
    $('previa').textContent = `${capitalizar(g.descripcion)} · ${pesos(g.monto)}`;
    $('categoria').value = g.categoria;
  } else {
    $('previa').textContent = 'Falta el valor, por ejemplo: almuerzo 18000';
  }
});

$('form-gasto').addEventListener('submit', async e => {
  e.preventDefault();
  const g = interpretar($('entrada').value);
  if (!g) { $('entrada').focus(); return; }
  const datos = { ...g, categoria: $('categoria').value, fecha: $('fecha-gasto').value || hoyISO() };
  // Si edito, conservo el id y la hora de creación; si es nuevo, le pongo la hora de ahora
  await guardarGasto(editando ? { ...editando, ...datos } : { ...datos, creado: Date.now() });
  hoja.close();
  await cargar();
});

// ---------- 8. Ajustes y copia ----------
$('form-ajustes').addEventListener('submit', async e => {
  e.preventDefault();
  const valor = Number($('presupuesto').value.replace(/\D/g, ''));
  await guardarAjuste('presupuesto', valor);
  $('ajustes-ok').textContent = `Guardado: ${pesos(valor)} al mes`;
  await cargar();
});

$('exportar').addEventListener('click', () => {
  const datos = JSON.stringify({ version: 1, exportado: new Date().toISOString(), presupuesto, gastos }, null, 2);
  const url = URL.createObjectURL(new Blob([datos], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `mi-dia-${hoyISO()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

$('importar').addEventListener('click', () => $('archivo-copia').click());

$('archivo-copia').addEventListener('change', async () => {
  const archivo = $('archivo-copia').files[0];
  if (!archivo) return;
  try {
    const datos = JSON.parse(await archivo.text());
    if (!Array.isArray(datos.gastos)) throw new Error('el archivo no tiene gastos');
    const validos = datos.gastos.filter(g => typeof g.fecha === 'string' && Number.isFinite(g.monto));
    // Huella de cada gasto para no cargar dos veces el mismo
    const huella = g => `${g.fecha}|${g.creado}|${g.monto}|${g.descripcion}`;
    const existentes = new Set(gastos.map(huella));
    const nuevos = validos.filter(g => !existentes.has(huella(g)));
    if (!nuevos.length) { $('copia-ok').textContent = 'No hay gastos nuevos en esa copia.'; return; }
    if (!confirm(`Se agregarán ${nuevos.length} gastos nuevos. ¿Continuar?`)) return;
    for (const g of nuevos) {
      const { id, ...sinId } = g;   // sin id: la base de datos le pone uno nuevo
      await guardarGasto(sinId);
    }
    if (datos.presupuesto && !presupuesto) await guardarAjuste('presupuesto', datos.presupuesto);
    $('copia-ok').textContent = `Listo: ${nuevos.length} gastos cargados.`;
    await cargar();
  } catch (err) {
    $('copia-ok').textContent = `No se pudo cargar la copia: ${err.message}`;
  } finally {
    $('archivo-copia').value = '';
  }
});

// ---------- 9. Arranque ----------
document.addEventListener('visibilitychange', () => { if (!document.hidden) pintar(); });
mostrar('hoy');
cargar();