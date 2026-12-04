// Persistance des handles de dossiers réseau (File System Access API) dans
// IndexedDB, pour éviter de re-sélectionner les dossiers à chaque visite.
//
// Fonctions :
// - dirHandleKey(key) : clé IndexedDB d'un dossier.
// - openHandleDB() : ouvre la base IndexedDB.
// - idbGet(key) : lit une valeur.
// - idbSet(key, value) : écrit une valeur.

const HANDLE_DB_NAME = "dashboard-fs-handles";
const HANDLE_STORE_NAME = "handles";

function dirHandleKey(key) {
    return `dir:${key}`;
}

function openHandleDB() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(HANDLE_DB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(HANDLE_STORE_NAME);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function idbGet(key) {
    const db = await openHandleDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(HANDLE_STORE_NAME, "readonly");
        const req = tx.objectStore(HANDLE_STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

// Efface tous les handles de dossiers (et les dates de cache des xlsx) : il
// faudra reconnecter les dossiers au prochain clic sur « Connecter ».
async function idbClearAll() {
    const db = await openHandleDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(HANDLE_STORE_NAME, "readwrite");
        tx.objectStore(HANDLE_STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

async function idbSet(key, value) {
    const db = await openHandleDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(HANDLE_STORE_NAME, "readwrite");
        tx.objectStore(HANDLE_STORE_NAME).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}
