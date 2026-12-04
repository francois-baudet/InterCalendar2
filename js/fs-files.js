// Lecture / écriture de fichiers dans un dossier connecté (handle FS Access API).
//
// Fonctions :
// - readJsonFile(handle, name, fallback) : lit un JSON du dossier (valeur par
//   défaut si absent).
// - writeJsonFile(handle, name, data) : écrit un JSON dans le dossier.
// - getFileHandleByPrefix(handle, prefix) : trouve le 1er fichier dont le nom
//   commence par le préfixe.
// - readWorkbookFromFileHandle(fileHandle) : lit un classeur Excel avec XLSX.

async function readJsonFile(handle, name, fallback) {
    try {
        const fileHandle = await handle.getFileHandle(name);
        const file = await fileHandle.getFile();
        const text = await file.text();
        return text ? JSON.parse(text) : fallback;
    } catch (err) {
        if (err.name === "NotFoundError") return fallback;
        throw err;
    }
}

async function writeJsonFile(handle, name, data) {
    const fileHandle = await handle.getFileHandle(name, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(JSON.stringify(data, null, 2));
    await writable.close();
}

// Certains exports (ex. le fichier de planning) portent une date dans leur
// nom et changent donc à chaque nouvel export : on cherche le premier
// fichier du dossier dont le nom commence par `prefix` plutôt qu'un nom exact.
async function getFileHandleByPrefix(handle, prefix) {
    for await (const entry of handle.values()) {
        if (entry.kind === "file" && entry.name.startsWith(prefix)) return entry;
    }
    throw new Error(`Aucun fichier commençant par "${prefix}" trouvé dans le dossier sélectionné.`);
}

async function readWorkbookFromFileHandle(fileHandle) {
    const file = await fileHandle.getFile();
    const buffer = await file.arrayBuffer();
    return XLSX.read(new Uint8Array(buffer), { type: "array" });
}
