// Orchestration : statut affiché, aide au choix des dossiers, chargement et
// rafraîchissement de toutes les sources.
//
// Fonctions :
// - setStatus(message) : affiche le message de statut.
// - renderFolderHints() : affiche l'aide sur les dossiers à choisir.
// - hideFolderHints() : masque cette aide une fois connecté.
// - loadAllSources() : charge NC, planning et état d'intervention, puis affiche.
// - refreshAllSources() : relit les sources en forçant le planning, puis affiche.


function setStatus(message) {
    if (state.statusLabel) state.statusLabel.textContent = message;
}

function renderFolderHints() {
    const container = document.getElementById("folder-hints");
    if (!container) return;

    container.hidden = false;
    container.innerHTML = "";
    DIRECTORY_KEYS.forEach(key => {
        const config = DIRECTORIES[key];
        const item = document.createElement("div");
        item.textContent = `${config.label} : ${config.expectedPath}`;
        container.appendChild(item);
    });
}

// Les chemins ne sont utiles à afficher que tant que les dossiers ne sont pas
// déjà connectés (handles restaurés depuis IndexedDB) : une fois connecté,
// l'aide n'apporte plus rien et encombre l'écran.
function hideFolderHints() {
    const container = document.getElementById("folder-hints");
    if (container) container.hidden = true;
}

// Message de statut après import : nombre de NC, et fichiers d'onglet introuvables.
function sourcesStatusMessage(prefix, missing) {
    const count = state.tasks.length;
    const tabs = getTabs().length;
    const absent = missing && missing.length ? ` Fichier(s) introuvable(s) : ${missing.join(", ")}.` : "";
    return `${prefix} — ${count} NC sur ${tabs} onglet(s).${absent}`;
}

// Le rendu (buildTasks + backlog + calendrier) passe par refreshView() (main.js).
async function loadAllSources() {
    setStatus("Chargement des sources...");
    try {
        const [missing] = await Promise.all([
            importBacklogTabs(),
            importContourExportPlanning(),
            loadInterventionState(),
        ]);
        refreshView();
        state.refreshButton.disabled = false;
        hideFolderHints();
        setStatus(sourcesStatusMessage("Connecté", missing));
    } catch (err) {
        console.error(err);
        setStatus(`Erreur de chargement : ${err.message}`);
    }
}

async function refreshAllSources() {
    setStatus("Rafraîchissement des sources...");
    try {
        // Relit le JSON Open NC ; force=true contourne le cache lastModified
        // du planning xlsx et le reparse toujours (geste explicite).
        const [missing] = await Promise.all([importBacklogTabs(), importContourExportPlanning(true)]);
        refreshView();
        setStatus(sourcesStatusMessage("Sources rafraîchies", missing));
    } catch (err) {
        console.error(err);
        setStatus(`Erreur de rafraîchissement : ${err.message}`);
    }
}
