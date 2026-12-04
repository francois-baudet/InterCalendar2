// Import des sources (xlsx planning + JSON Open NC, généré par Excel à chaque
// sauvegarde) + gestion du fichier mutable intervention-state2.json + jointure
// en mémoire des 3 sources.
//
// Fonctions :
// - msnJoinKey(value) : clé de jointure d'un msn (chiffres seuls, sans zéros de tête).
// - importIfChanged(...) : relit le xlsx seulement s'il a changé (sinon recharge
//   son JSON), et écrit le JSON.
// - parseContourExportPlanningSheet(sheet) : transforme la feuille planning en
//   { msn: [lignes de poste] }.
// - importOpenNcSynthesis() : lit le JSON des NC et remplit state.openNcSynthesis.
// - importContourExportPlanning(force) : importe le planning contour-export.
// - loadInterventionState() : lit intervention-state2.json.
// - saveInterventionEntry(nc, changes) : relit, modifie une NC, réécrit le fichier.
// - isAlertPoste(label) : vrai pour les postes Painting / Waiting.
// - currentStationFromPlanning(planningRows) : station actuelle d'un msn.
// - buildTasks() : fusionne NC, état d'intervention et planning dans state.tasks.


// Les msn ne s'écrivent pas forcément de façon identique d'une source à
// l'autre (préfixe, espaces, tirets, zéros non significatifs...) : la
// jointure ne se fait donc que sur les chiffres qu'il contient, zéros de tête
// retirés (ex. "MSN-0123" et "123" -> "123").
function msnJoinKey(value) {
    const digits = String(value || "").replace(/\D/g, "");
    return digits.replace(/^0+(?=\d)/, "");
}

// Les JSON (Open NC, planning) vivent tous dans le dossier dashboardData
// (à côté de intervention-state2.json). Le JSON Open NC est produit par Excel
// et lu tel quel ; seul le planning contour-export est importé depuis un xlsx.
//
// Ne reparse le xlsx que si son File.lastModified a changé depuis le dernier
// import réussi (mémorisé dans IndexedDB, sous "mtime:<key>") : sinon on
// recharge simplement le JSON déjà généré. Évite de reparser un classeur
// entier (beaucoup plus coûteux qu'un JSON) à chaque simple rechargement de
// page. `force: true` (bouton "Rafraîchir les sources Excel") court-circuite
// ce cache et reparse systématiquement.
async function importIfChanged(key, getFileHandle, parseSheet, config, force) {
    const writeHandle = state.directoryHandles.dashboardData;
    const cacheKey = `mtime:${key}`;

    const fileHandle = await getFileHandle(state.directoryHandles[key]);
    const file = await fileHandle.getFile();
    const mtime = file.lastModified;

    if (!force) {
        const cachedMtime = await idbGet(cacheKey);
        if (cachedMtime === mtime) {
            const cached = await readJsonFile(writeHandle, config.json, null);
            if (cached) return cached;
            // JSON absent malgré un cache valide (ex. supprimé manuellement) :
            // on retombe sur un réimport complet ci-dessous.
        }
    }

    const workbook = await readWorkbookFromFileHandle(fileHandle);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const data = parseSheet(sheet);

    await writeJsonFile(writeHandle, config.json, data);
    await idbSet(cacheKey, mtime);
    return data;
}

function parseContourExportPlanningSheet(sheet) {
    const rows = readRowsByColumns(sheet, CONTOUR_EXPORT_COLUMNS);
    const byMsn = {};
    rows.forEach(r => {
        const msn = String(r.msn_planning || "").trim();
        const key = msnJoinKey(msn);
        if (!key) return;

        if (!byMsn[key]) byMsn[key] = [];
        byMsn[key].push({
            msn_planning: msn,
            poste_planning: String(r.poste_planning || "").trim(),
            poste_start: excelDateToISO(r.poste_start),
            poste_end: excelDateToISO(r.poste_end),
        });
    });
    return byMsn;
}

async function importOpenNcSynthesis() {
    const fileName = getSourceFile("openNcJson");
    const raw = await readJsonFile(state.directoryHandles.dashboardData, fileName, null);
    if (!Array.isArray(raw)) {
        throw new Error(`Fichier introuvable ou invalide (liste attendue) dans le dossier JSON : "${fileName}"`);
    }

    const str = value => String(value ?? "").trim();
    const byNc = {};
    raw.forEach(row => {
        const nc = str(row["NC"]);
        if (!nc) return;

        byNc[nc] = {
            nc,
            msn: str(row["Avion"]),
            status_nc: str(row["Closed"]),
            date_reception: str(row["Date de reception"]).slice(0, 10) || null,
            equipement: str(row["Equipement"]),
            description: str(row["Description"]),
            commentaire: str(row["Commentaires"]),
        };
    });
    state.openNcSynthesis = byNc;
}

// Lit Zaes.json (historique ZAES) et le ramène à la forme des NC Open NC, pour
// que backlog, calendrier et modale l'affichent de la même façon. Clé = colonne
// "Defect number" ; les lignes vides, "N/A", "***" ou "NC???" sont ignorées, de
// même que les doublons (on garde la première occurrence).
const ZAES_PLACEHOLDER_NUMBERS = ["N/A", "***", "NC???"];

async function importZaes() {
    const raw = await readJsonFile(state.directoryHandles.dashboardData, getSourceFile("zaesJson"), null);
    state.zaesNc = {};
    if (!Array.isArray(raw)) return;

    const str = value => String(value ?? "").trim();
    raw.forEach(row => {
        const nc = str(row["Defect number"]);
        if (!nc || ZAES_PLACEHOLDER_NUMBERS.includes(nc) || state.zaesNc[nc]) return;

        const status = str(row["Status"]);
        state.zaesNc[nc] = {
            nc,
            msn: str(row["MSN"]),
            // Même convention que l'Open NC : "Ouvert" = à traiter, "Clos" sinon.
            // Une ligne sans statut reste hors backlog (ni ouvert ni clos).
            status_nc: !status ? "" : (status.toLowerCase() === "closed" ? "Clos" : "Ouvert"),
            date_reception: str(row["AIB Date Request"]).slice(0, 10) || null,
            equipement: str(row["Equipmt type"]),
            description: str(row["Descriptif NC"]),
            commentaire: str(row["Comment"]),
        };
    });
}

async function importContourExportPlanning(force) {
    const config = DIRECTORIES.contourExportPlanning;
    state.contourExportPlanning = await importIfChanged(
        "contourExportPlanning",
        handle => getFileHandleByPrefix(handle, getSourceFile("planningXlsxPrefix")),
        parseContourExportPlanningSheet,
        config,
        force
    );
}

async function loadInterventionState() {
    const config = DIRECTORIES.dashboardData;
    const handle = state.directoryHandles.dashboardData;
    state.interventionState = await readJsonFile(handle, getSourceFile("interventionStateJson"), {});
}

// Relit le fichier, applique la modif d'une seule entrée (par nc), réécrit.
// Ce cycle relire->fusionner->écrire limite la casse en cas d'écriture
// concurrente par un autre utilisateur du dashboard.
async function saveInterventionEntry(nc, changes) {
    const config = DIRECTORIES.dashboardData;
    const handle = state.directoryHandles.dashboardData;
    const fresh = await readJsonFile(handle, getSourceFile("interventionStateJson"), {});

    fresh[nc] = {
        ...(fresh[nc] || {}),
        ...changes,
        lastModified: new Date().toISOString(),
    };

    await writeJsonFile(handle, getSourceFile("interventionStateJson"), fresh);
    state.interventionState = fresh;
}

// Poste "bloquant" à mettre en évidence (timeline de la modale, et
// surbrillance calendrier au clic sur une carte — voir modal.js/calendar.js).
function isAlertPoste(label) {
    return /painting|waiting/i.test(label || "");
}

// Détermine la station actuelle d'un msn à partir de ses lignes de planning :
// en priorité une ligne encore ouverte (pas de poste_end) déjà commencée,
// sinon celle dont la période couvre aujourd'hui, sinon la dernière position
// connue (poste_start le plus récent déjà passé).
function currentStationFromPlanning(planningRows) {
    if (!planningRows || planningRows.length === 0) return "";

    const today = new Date().toISOString().slice(0, 10);

    const ongoing = planningRows.find(row => row.poste_start && !row.poste_end && row.poste_start <= today);
    if (ongoing) return ongoing.poste_planning;

    const current = planningRows.find(row =>
        row.poste_start && row.poste_end && row.poste_start <= today && today <= row.poste_end);
    if (current) return current.poste_planning;

    const past = planningRows
        .filter(row => row.poste_start && row.poste_start <= today)
        .sort((a, b) => (a.poste_start < b.poste_start ? 1 : -1))[0];

    return past ? past.poste_planning : "";
}

// Une tâche par NC des deux sources ; `source` ("openNc" | "zaes") indique
// d'où elle vient. Les deux partagent interventionState (clé = nc) et le
// planning contour-export (jointure par msn). Le backlog n'affiche que la
// source active (state.backlogSource) ; le calendrier affiche les deux.
function buildTasks() {
    const toTask = (nc, source) => {
        const entry = state.interventionState[nc.nc] || {};
        const planningRows = state.contourExportPlanning[msnJoinKey(nc.msn)] || [];

        return {
            ...nc,
            source,
            ic: entry.ic || "",
            poste_ic: entry.poste_ic || "",
            heure_inter: entry.heure_inter || "",
            status_inter: entry.status_inter || "",
            plannedDate: entry.plannedDate || null,
            assignees: Array.isArray(entry.assignees) ? entry.assignees : [],
            planningRows,
            currentStation: currentStationFromPlanning(planningRows),
            // Champs personnalisés (paramètres) : valeurs saisies dans la fiche.
            ...Object.fromEntries(getCustomFields().map(f => [f.id, entry[f.id] || ""])),
        };
    };

    state.tasks = [
        ...Object.values(state.openNcSynthesis).map(nc => toTask(nc, "openNc")),
        ...Object.values(state.zaesNc).map(nc => toTask(nc, "zaes")),
    ];
}
