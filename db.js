// Base de datos del celular (IndexedDB). Dos "tablas": gastos y ajustes.
const conexion = new Promise((resolve, reject) => {
  const req = indexedDB.open('mi-dia', 1);
  req.onupgradeneeded = () => {
    const db = req.result;
    db.createObjectStore('gastos', { keyPath: 'id', autoIncrement: true });
    db.createObjectStore('ajustes');
  };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

function operar(tabla, modo, accion) {
  return conexion.then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(tabla, modo);
    const req = accion(tx.objectStore(tabla));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
  }));
}

export const guardarGasto = gasto => operar('gastos', 'readwrite', t => t.put(gasto));
export const borrarGasto = id => operar('gastos', 'readwrite', t => t.delete(id));
export const listarGastos = () => operar('gastos', 'readonly', t => t.getAll());
export const leerAjuste = clave => operar('ajustes', 'readonly', t => t.get(clave));
export const guardarAjuste = (clave, valor) => operar('ajustes', 'readwrite', t => t.put(valor, clave));