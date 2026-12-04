// Import des sources (onglets du backlog = fichiers JSON, planning xlsx) +
// gestion du fichier mutable intervention-state2.json + jointure en mémoire.
//
// Fonctions :
// - msnJoinKey(value) : clé de jointure d'un msn (chiffres seuls, sans zéros de tête).
// - importIfChanged(...) : relit le xlsx seulement s'il a changé (sinon recharge
//   son JSON), et écrit le JSON.
// - parseContourExportPlanningSheet(sheet) : transforme la feuille planning en
//   { msn: [lignes de poste] }.
// - importBacklogTabs() : lit le JSON de chaque onglet du backlog (paramètres) et
//   remplit state.sourceRecords ; renvoie les libellés des fichiers introuvables.
// - importContourExportPlanning(force) : importe le planning contour-export.
// - loadInterventionState() : lit intervention-state2.json.
// - saveInterventionEntry(nc, changes) : relit, modifie une NC, réécrit le fichier.
// - isAlertPoste(label) : vrai pour les postes Painting / Waiting.
// - currentStationFromPlanning(planningRows) : station actuelle d'un msn.
// - buildTasks() : fusionne NC des onglets, état d'intervention et planning dans state.tasks.

// Les msn ne s'écrivent pas forcément de façon identique d'une source à
// l'autre (préfixe, espaces, tirets, zéros non significatifs...) : la
// jointure ne se fait donc que sur les chiffres qu'il contient, zéros de tête
// retirés (ex. "MSN-0123" et "123" -> "123").
function msnJoinKey(value) {
    const digits = String(value || "").replace(/\D/g, "");
    return digits.replace(/^0+(?=\d)/, "");
}

// Les JSON (onglets, planning) vivent dans le dossier dashboardData (à côté de
// intervention-state2.json). Les JSON des onglets sont produits ailleurs (Excel)
// et lus tels quels ; seul le planning contour-export est importé depuis un xlsx.
//
// Ne reparse le xlsx que si son File.lastModified a changé depuis le dernier
// import réussi (mémorisé dans IndexedDB, sous "mtime:<key>") : sinon on
// recharge simplement le JSON déjà généré. `force: true` (bouton "Rafraîchir")
// court-circuite ce cache et reparse systématiquement.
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

// Lit chaque onglet du backlog : son fichier JSON, et la colonne qui porte le
// NC, le msn, le statut et les descriptions (rôles de l'onglet, voir settings.js).
// Une NC n'apparaît qu'une fois (première occurrence, tous onglets confondus) ;
// les lignes vides ou marqueurs (N/A, ***, NC???) sont ignorées.
async function importBacklogTabs() {
    const dir = state.directoryHandles.dashboardData;
    const str = value => String(value ?? "").trim();
    const seen = new Set();
    const records = {};
    const missing = [];

    for (const tab of getTabs()) {
        const raw = await readJsonFile(dir, tab.file, null);
        if (!Array.isArray(raw)) {
            records[tab.id] = {};
            state.jsonKeys[tab.id] = [];
            missing.push(tab.label);
            continue;
        }

        const roles = tab.roles;
        const openValues = (tab.openValues || []).map(v => v.toLowerCase());
        state.jsonKeys[tab.id] = Object.keys(raw[0] || {});

        const byNc = {};
        raw.forEach(row => {
            const nc = str(row[roles.nc]);
            if (IGNORED_NC_VALUES.includes(nc) || seen.has(nc)) return;
            seen.add(nc);

            const status = str(row[roles.status]);
            const isOpen = openValues.includes(status.toLowerCase());
            byNc[nc] = {
                nc,
                raw: row,
                msn: str(row[roles.msn]),
                // "Ouvert" = à traiter (statut listé dans openValues), "Clos" sinon.
                // Une ligne sans statut reste hors backlog (ni ouvert ni clos).
                status_nc: !status ? "" : (isOpen ? "Ouvert" : "Clos"),
                date_reception: str(row[roles.dateReception]).slice(0, 10) || null,
                equipement: str(row[roles.equipement]),
                description: str(row[roles.description]),
                commentaire: str(row[roles.commentaire]),
            };
        });
        records[tab.id] = byNc;
    }

    state.sourceRecords = records;
    saveJsonKeys(state.jsonKeys);
    invalidateRowsCache();
    return missing;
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
    const handle = state.directoryHandles.dashboardData;
    state.interventionState = await readJsonFile(handle, getSourceFile("interventionStateJson"), {});
}

// Relit le fichier, applique la modif d'une seule entrée (par nc), réécrit.
// Ce cycle relire->fusionner->écrire limite la casse en cas d'écriture
// concurrente par un autre utilisateur du dashboard.
async function saveInterventionEntry(nc, changes) {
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

// Une tâche par NC de chaque onglet. `source` = id de l'onglet, `tone` = couleur
// de l'onglet (classe CSS). Tous partagent interventionState (clé = nc) et le
// planning contour-export (jointure par msn). Le backlog n'affiche que l'onglet
// actif (state.backlogSource) ; le calendrier affiche les NC planifiées de tous.
function buildTasks() {
    const toTask = (nc, tab) => {
        const entry = state.interventionState[nc.nc] || {};
        const planningRows = state.contourExportPlanning[msnJoinKey(nc.msn)] || [];

        return {
            ...nc,
            source: tab.id,
            tone: `tone-${tab.color}`,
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

    state.tasks = getTabs().flatMap(tab =>
        Object.values(state.sourceRecords[tab.id] || {}).map(nc => toTask(nc, tab))
    );
}
