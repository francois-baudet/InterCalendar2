// Connexion aux dossiers réseau (File System Access API).
//
// Fonctions :
// - verifyPermission(handle, requestIfNeeded) : vérifie (ou demande) l'accès
//   lecture/écriture à un dossier.
// - tryRestoreAllDirectories() : au chargement, retrouve silencieusement les
//   dossiers mémorisés ; false si l'un manque.
// - connectAllDirectories(onStep) : sur clic, reconnecte ou fait choisir chaque
//   dossier et le mémorise.


async function verifyPermission(handle, requestIfNeeded) {
    const opts = { mode: "readwrite" };
    if ((await handle.queryPermission(opts)) === "granted") return true;
    if (!requestIfNeeded) return false;
    return (await handle.requestPermission(opts)) === "granted";
}

// Reconnexion silencieuse au chargement de la page : ne montre jamais de
// popup (requestPermission sans geste utilisateur échouerait). Renvoie false
// si un seul des dossiers n'a pas de permission déjà accordée.
async function tryRestoreAllDirectories() {
    const handles = {};
    for (const key of DIRECTORY_KEYS) {
        const handle = await idbGet(dirHandleKey(key));
        if (!handle || !(await verifyPermission(handle, false))) return false;
        handles[key] = handle;
    }
    state.directoryHandles = handles;
    return true;
}

// Reconnecte ou sélectionne, dans l'ordre, les dossiers réseau. Appelé
// depuis un clic (geste utilisateur disponible pour requestPermission /
// showDirectoryPicker). Ne redemande que les dossiers qui n'ont pas encore
// de permission accordée.
async function connectAllDirectories(onStep) {
    for (const key of DIRECTORY_KEYS) {
        const config = DIRECTORIES[key];
        const existingHandle = await idbGet(dirHandleKey(key));

        if (existingHandle && (await verifyPermission(existingHandle, true))) {
            state.directoryHandles[key] = existingHandle;
            continue;
        }

        if (onStep) onStep(config);
        const handle = await window.showDirectoryPicker({ mode: "readwrite" });
        await idbSet(dirHandleKey(key), handle);
        state.directoryHandles[key] = handle;
    }
}
