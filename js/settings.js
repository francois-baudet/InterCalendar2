// Paramètres de l'application (bouton « Paramètres » de la barre d'outils).
//
// - Sources : onglets du backlog (libellé, fichier JSON, couleur, colonnes du
//   JSON qui portent le NC, le msn, le statut, les descriptions) et fichiers
//   généraux (état des interventions, début du nom du planning xlsx).
// - Cartes : pour chaque onglet, les colonnes du JSON et les champs de
//   l'intervention ; cases d'affichage, ordre et libellé. Idem pour le planning.
// - Champs personnalisés, personnes (assignation), regroupement par msn.
// - Effacement des dossiers mémorisés (handles), avec confirmation.
//
// Les réglages sont enregistrés dans le navigateur (localStorage). Les valeurs
// saisies (champs personnalisés, assignés...) restent dans intervention-state2.json.
//
// Fonctions :
// - getSettings() / saveSettings(next) : lecture (mise en cache) et écriture.
// - getSourceFile(key) : fichier général (réglage, sinon défaut de config.js).
// - getTabs() / getTab(id) : onglets du backlog.
// - tabKeys(tab) : colonnes connues du JSON d'un onglet.
// - backlogRows(tabId) / planningRows() : lignes de configuration des cartes.
// - cardLines(task, rows) : lignes "libellé : valeur" d'une carte.
// - getCustomFields() : champs personnalisés.
// - invalidateRowsCache() : à appeler après un changement de colonnes JSON.
// - wireSettingsPage() : câble la page Paramètres (settings.html).

const SETTINGS_KEY = "dashboard:settings";

const TONES = ["blue", "yellow", "green", "rose", "gray"];
const TONE_LABELS = { blue: "Bleu", yellow: "Jaune", green: "Vert", rose: "Rose", gray: "Gris" };

// Valeurs de NC à ignorer lors de l'import (lignes vides ou marqueurs).
const IGNORED_NC_VALUES = ["", "N/A", "***", "NC???"];

const ROLE_FIELDS = [
    ["nc", "Colonne NC (identifiant)"],
    ["msn", "Colonne avion (msn)"],
    ["status", "Colonne statut"],
    ["description", "Colonne description"],
    ["equipement", "Colonne équipement"],
    ["commentaire", "Colonne commentaire"],
    ["dateReception", "Colonne date de réception"],
];
const TEXT_ROLES = ROLE_FIELDS;

const SOURCE_DEFAULTS = {
    interventionStateJson: DIRECTORIES.dashboardData.interventionStateJson,
    planningXlsxPrefix: DIRECTORIES.contourExportPlanning.xlsxPrefix,
};

const DEFAULT_TABS = [
    {
        id: "sep", label: "SEP", file: "open-nc-synthesis-new.json", color: "blue",
        roles: {
            nc: "NC", msn: "Avion", status: "Closed", description: "Description",
            equipement: "Equipement", commentaire: "Commentaires", dateReception: "Date de reception",
        },
        openValues: ["ouvert"],
    },
    {
        id: "zaes", label: "Zaes", file: ZAES_JSON, color: "yellow",
        roles: {
            nc: "Defect number", msn: "MSN", status: "Status", description: "Descriptif NC",
            equipement: "Equipmt type", commentaire: "Comment", dateReception: "AIB Date Request",
        },
        openValues: ["waiting zaes"],
    },
];

const DEFAULT_GROUPING = { enabled: true, crossTabs: false, otherTabSymbol: true };

const DEFAULT_PLANNING_LINES = [
    ["b:nc", "b:msn", "b:poste_ic"],
    ["b:description"],
    ["b:equipement", "b:heure_inter"],
    ["b:assignees"],
];

// Champs de l'intervention (non liés au JSON). `value` renvoie le texte affiché.
const BUILTIN_FIELDS = [
    { key: "b:nc", label: "NC", value: t => t.nc },
    { key: "b:msn", label: "msn", value: t => t.msn },
    { key: "b:description", label: "Description", value: t => t.description },
    { key: "b:equipement", label: "Équipement", value: t => t.equipement },
    { key: "b:commentaire", label: "Commentaire", value: t => t.commentaire },
    { key: "b:date_reception", label: "Date de réception", value: t => t.date_reception },
    { key: "b:status_nc", label: "Status NC", value: t => t.status_nc },
    { key: "b:status_inter", label: "Status intervention", value: t => t.status_inter },
    { key: "b:heure_inter", label: "Heure intervention", value: t => t.heure_inter },
    { key: "b:ic", label: "Intervention card (ic)", value: t => t.ic },
    { key: "b:poste_ic", label: "Poste IC", value: t => t.poste_ic },
    { key: "b:plannedDate", label: "Date planifiée", value: t => t.plannedDate },
    { key: "b:currentStation", label: "Station actuelle (planning)", value: t => t.currentStation },
    { key: "b:assignees", label: "Assigné à", value: t => (t.assignees || []).join(", ") },
];

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

let cachedSettings = null;
let rowsCache = new Map();

function loadSettingsFromStorage() {
    let stored = {};
    try {
        stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {};
    } catch (err) {
        stored = {};
    }
    return {
        sources: { ...(stored.sources || {}) },
        tabs: Array.isArray(stored.tabs) ? stored.tabs : clone(DEFAULT_TABS),
        backlogCards: stored.backlogCards && typeof stored.backlogCards === "object" ? stored.backlogCards : {},
        planningCards: Array.isArray(stored.planningCards) ? stored.planningCards : null,
        customFields: (Array.isArray(stored.customFields) ? stored.customFields : [])
            .map(field => ({ ...field, type: customFieldType(field) })),
        people: Array.isArray(stored.people) ? stored.people : [],
        currentPerson: typeof stored.currentPerson === "string" ? stored.currentPerson : "",
        grouping: { ...DEFAULT_GROUPING, ...(stored.grouping || {}) },
    };
}

// Objet partagé : ne pas le modifier, passer par saveSettings().
function getSettings() {
    if (!cachedSettings) cachedSettings = loadSettingsFromStorage();
    return cachedSettings;
}

function saveSettings(next) {
    cachedSettings = next;
    rowsCache = new Map();
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
}

function invalidateRowsCache() {
    rowsCache = new Map();
}

function getSourceFile(key) {
    return getSettings().sources[key] || SOURCE_DEFAULTS[key];
}

function getTabs() {
    return getSettings().tabs;
}

function getTab(id) {
    return getTabs().find(tab => tab.id === id);
}

function getCustomFields() {
    return getSettings().customFields;
}

// Types proposés pour un champ personnalisé. Un champ « date » s'édite avec un
// sélecteur de date sur les cartes et dans la fiche.
const CUSTOM_FIELD_TYPES = [
    { value: "texte", label: "Texte" },
    { value: "date", label: "Date" },
];

// Type d'un champ personnalisé. Sans type enregistré, le champ « Prochaine
// dispo » est une date, les autres sont du texte.
function customFieldType(field) {
    if (CUSTOM_FIELD_TYPES.some(type => type.value === field.type)) return field.type;
    return /prochaine\s+dispo/i.test(field.label || "") ? "date" : "texte";
}

// Valeur d'un champ date au format attendu par <input type="date"> (AAAA-MM-JJ).
// Accepte aussi JJ/MM/AAAA ; toute autre valeur est rendue vide.
function dateInputValue(value) {
    const text = String(value || "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
    const fr = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    return fr ? `${fr[3]}-${fr[2]}-${fr[1]}` : "";
}

// Colonnes des JSON relevées au dernier import, par onglet. Stockées dans le
// navigateur pour que la page Paramètres puisse les proposer sans le tableau de bord.
const JSON_KEYS_STORAGE = "dashboard:jsonKeys";

function getJsonKeys() {
    try {
        return JSON.parse(localStorage.getItem(JSON_KEYS_STORAGE) || "{}") || {};
    } catch (err) {
        return {};
    }
}

function saveJsonKeys(keysByTab) {
    localStorage.setItem(JSON_KEYS_STORAGE, JSON.stringify(keysByTab));
}

// Colonnes du JSON d'un onglet : celles des rôles (toujours) + celles vues à l'import.
function tabKeys(tab) {
    const roleKeys = Object.values(tab.roles || {}).filter(Boolean);
    const known = getJsonKeys()[tab.id] || [];
    return [...new Set([...roleKeys, ...known])];
}

// Disposition par défaut d'une carte : une liste de lignes, chaque ligne étant
// la liste des champs placés côte à côte.
function defaultBacklogLines(tab) {
    return [
        [tab.roles.nc, tab.roles.msn].filter(Boolean).map(k => `json:${k}`),
        [tab.roles.description].filter(Boolean).map(k => `json:${k}`),
        [tab.roles.equipement].filter(Boolean).map(k => `json:${k}`),
    ].filter(line => line.length > 0);
}

// Options d'affichage d'un champ : légende ("Libellé : valeur" ou valeur seule),
// gras, alignement dans sa ligne (gauche, centre, droite).
const FIELD_ALIGNS = ["left", "center", "right"];

function fieldStyle(source) {
    return {
        legend: source.legend !== false,
        bold: !!source.bold,
        align: FIELD_ALIGNS.includes(source.align) ? source.align : "left",
        editable: !!source.editable,
    };
}

// Champs modifiables sur la carte : valeurs saisies dans l'application (champs
// personnalisés et ic, poste IC, heure d'intervention), enregistrées dans
// intervention-state2.json. Les colonnes du fichier source restent en lecture seule.
const EDITABLE_BUILTIN_KEYS = ["b:ic", "b:poste_ic", "b:heure_inter"];

function isEditableKey(key) {
    return key.startsWith("c:") || EDITABLE_BUILTIN_KEYS.includes(key);
}

// Lignes de configuration d'une carte : une par colonne JSON, champ de
// l'intervention et champ personnalisé. Chaque champ affiché a une ligne
// (`line`, numérotée à partir de 1) et une position dans la ligne (`order`).
// `stored` vient des paramètres ; sans configuration enregistrée, on affiche
// la disposition `defaultLines`.
function buildFieldRows({ keys, stored, defaultLines, customFields }) {
    const all = [
        ...keys.map(k => ({ key: `json:${k}`, label: k })),
        ...BUILTIN_FIELDS.map(f => ({ key: f.key, label: f.label })),
        ...customFields.map(f => ({ key: `c:${f.id}`, label: f.label })),
    ];
    const hasStored = Array.isArray(stored);
    const storedMap = new Map(hasStored ? stored.map(row => [row.key, row]) : []);

    const defaults = new Map();
    defaultLines.forEach((line, li) => line.forEach((key, pi) => defaults.set(key, { line: li + 1, order: pi + 1 })));

    return all.map(field => {
        const saved = storedMap.get(field.key);
        if (saved) {
            return {
                key: field.key,
                label: saved.label || field.label,
                show: !!saved.show,
                line: Number(saved.line) || 0,
                order: Number(saved.order) || 0,
                ...fieldStyle(saved),
            };
        }
        const d = defaults.get(field.key);
        return {
            key: field.key,
            label: field.label,
            show: hasStored ? false : !!d,
            line: d ? d.line : 0,
            order: d ? d.order : 0,
            ...fieldStyle({}),
        };
    });
}

function backlogRows(tabId) {
    const cacheKey = `tab:${tabId}`;
    if (!rowsCache.has(cacheKey)) {
        const tab = getTab(tabId);
        const rows = tab
            ? buildFieldRows({
                keys: tabKeys(tab),
                stored: getSettings().backlogCards[tabId],
                defaultLines: defaultBacklogLines(tab),
                customFields: getCustomFields(),
            })
            : [];
        rowsCache.set(cacheKey, rows);
    }
    return rowsCache.get(cacheKey);
}

function planningRows() {
    if (!rowsCache.has("planning")) {
        const keys = [];
        rowsCache.set("planning", buildFieldRows({
            keys,
            stored: getSettings().planningCards,
            defaultLines: DEFAULT_PLANNING_LINES,
            customFields: getCustomFields(),
        }));
    }
    return rowsCache.get("planning");
}

// Valeur d'un champ de carte pour une NC.
function fieldValue(task, key) {
    if (key.startsWith("json:")) return task.raw ? task.raw[key.slice(5)] : "";
    if (key.startsWith("c:")) return task[key.slice(2)] || "";
    const builtin = BUILTIN_FIELDS.find(f => f.key === key);
    return builtin ? builtin.value(task) : "";
}

// Lignes d'une carte : tableau de lignes, chaque ligne étant la liste des
// champs "libellé : valeur" placés côte à côte (champs vides omis).
// Un champ affiché sans ligne (ancien réglage) va en fin de carte.
function cardLines(task, rows) {
    const shown = rows.filter(row => row.show).sort((a, b) => {
        const la = a.line || 999, lb = b.line || 999;
        return la !== lb ? la - lb : a.order - b.order;
    });

    const lines = [];
    let current = null;
    shown.forEach(row => {
        const value = String(fieldValue(task, row.key) ?? "");
        const editable = !!row.editable && isEditableKey(row.key);
        // Un champ vide n'apparaît pas, sauf s'il est modifiable (à renseigner).
        if (!value && !editable) return;
        const lineNo = row.line || 999;
        if (!current || current.no !== lineNo) {
            current = { no: lineNo, items: [] };
            lines.push(current);
        }
        // Type d'un champ personnalisé (texte ou date) : sert à l'édition sur la carte.
        const customField = row.key.startsWith("c:")
            ? getCustomFields().find(field => field.id === row.key.slice(2))
            : null;
        current.items.push({
            key: row.key,
            label: row.label,
            text: value,
            value,
            fieldType: customField ? customFieldType(customField) : "texte",
            legend: row.legend !== false,
            bold: !!row.bold,
            align: FIELD_ALIGNS.includes(row.align) ? row.align : "left",
            editable,
        });
    });
    return lines.map(line => line.items);
}

// ---------------------------------------------------------------------------
// Modale de paramétrage
// ---------------------------------------------------------------------------

function renderTabBlock(tab, draft) {
    const id = tab.id;
    const roleInputs = TEXT_ROLES.map(([role, label]) => `
        <label class="settings-row">
            <span>${escapeHtml(label)}</span>
            <input type="text" list="keys-${id}" name="tab-role-${id}-${role}" value="${escapeHtml((tab.roles || {})[role] || "")}">
        </label>`).join("");

    const colors = TONES.map(c => `<option value="${c}" ${c === tab.color ? "selected" : ""}>${TONE_LABELS[c]}</option>`).join("");

    return `
        <div class="tab-block" data-tab="${escapeHtml(id)}">
            <div class="tab-block-head">
                <input type="text" name="tab-label-${id}" value="${escapeHtml(tab.label)}" aria-label="Nom de l'onglet">
                <input type="text" name="tab-file-${id}" value="${escapeHtml(tab.file)}" class="tab-file" aria-label="Fichier JSON">
                <select name="tab-color-${id}" aria-label="Couleur">${colors}</select>
                <button type="button" data-action="remove-tab" data-id="${escapeHtml(id)}">Supprimer l'onglet</button>
            </div>
            <div class="settings-grid">
                ${roleInputs}
                <label class="settings-row">
                    <span>Valeurs de statut considérées ouvertes</span>
                    <input type="text" name="tab-open-${id}" value="${escapeHtml((tab.openValues || []).join(", "))}" placeholder="ex. ouvert">
                </label>
            </div>
            <datalist id="keys-${id}">${tabKeys(tab).map(k => `<option value="${escapeHtml(k)}">`).join("")}</datalist>
        </div>`;
}

function keyHint(key) {
    if (key.startsWith("json:")) return "colonne du JSON";
    if (key.startsWith("c:")) return "champ personnalisé";
    return "champ de l'intervention";
}

// Glisser-déposer : à gauche les champs disponibles, à droite une carte vierge.
// La carte est une suite de lignes ; les champs d'une même ligne s'affichent
// côte à côte. La zone du bas crée une nouvelle ligne. Un champ reposé à
// gauche est masqué. Chaque champ n'affiche que son nom.
function renderDndScope(scope, title, rows) {
    const chip = row => {
        const style = fieldStyle(row);
        return `<div class="dnd-chip" draggable="true" data-key="${escapeHtml(row.key)}" data-label="${escapeHtml(row.label)}"`
            + ` data-legend="${style.legend ? 1 : 0}" data-bold="${style.bold ? 1 : 0}" data-align="${style.align}"`
            + ` data-editable="${style.editable ? 1 : 0}">${escapeHtml(row.label)}</div>`;
    };

    const shown = rows.filter(row => row.show);
    const lineNumbers = [...new Set(shown.map(row => row.line || 999))].sort((a, b) => a - b);
    const lines = lineNumbers.map(no => shown
        .filter(row => (row.line || 999) === no)
        .sort((a, b) => a.order - b.order));
    const hidden = rows.filter(row => !row.show);

    return `
        <div class="dnd-scope" data-scope="${escapeHtml(scope)}">
            <h4>${escapeHtml(title)}</h4>
            <div class="dnd-layout">
                <div class="dnd-zone dnd-pool" data-zone="pool">
                    <p class="settings-hint">Champs disponibles. Glisser sur la carte pour l'afficher.</p>
                    ${hidden.map(chip).join("")}
                </div>
                <div class="dnd-card-mock">
                    <div class="dnd-card-header">Aperçu de la carte</div>
                    <div class="dnd-card-body">
                        ${lines.map(line => `<div class="dnd-zone dnd-line" data-zone="line">${line.map(chip).join("")}</div>`).join("")}
                        <div class="dnd-zone dnd-newline" data-zone="newline">Glisser ici pour une nouvelle ligne</div>
                    </div>
                    <p class="settings-hint">Les champs d'une même ligne s'affichent côte à côte, de gauche à droite. Reposer un champ à gauche le masque.</p>
                <div class="dnd-options" hidden>
                    <strong class="dnd-options-title"></strong>
                    <label class="settings-row settings-row--check"><input type="checkbox" class="o-legend"> <span>Afficher la légende</span></label>
                    <label class="settings-row settings-row--check"><input type="checkbox" class="o-bold"> <span>En gras</span></label>
                    <label class="settings-row">
                        <span>Alignement dans la ligne</span>
                        <select class="o-align">
                            <option value="left">À gauche</option>
                            <option value="center">Au centre</option>
                            <option value="right">À droite</option>
                        </select>
                    </label>
                    <label class="settings-row settings-row--check"><input type="checkbox" class="o-editable"> <span>Modifiable sur la carte</span></label>
                    <p class="settings-hint o-editable-hint"></p>
                </div>
                </div>
            </div>
        </div>`;
}

// Glisser-déposer : le champ suit le curseur dans la zone survolée (même bloc
// de cartes uniquement). Le DOM est ensuite lu tel quel à l'enregistrement.
// Aperçu : dans la carte, chaque champ s'affiche avec ses options (légende,
// gras, alignement, modifiable). Dans la zone de gauche, il garde son nom.
function refreshChipPreviews(root) {
    root.querySelectorAll(".dnd-chip").forEach(chip => {
        const inCard = Boolean(chip.closest('[data-zone="line"]'));
        const legend = chip.dataset.legend !== "0";
        const bold = chip.dataset.bold === "1";
        const align = chip.dataset.align || "left";
        const editable = chip.dataset.editable === "1";
        const sample = editable ? "[ valeur ]" : "valeur";

        chip.textContent = inCard ? (legend ? `${chip.dataset.label} : ${sample}` : sample) : chip.dataset.label;
        chip.classList.toggle("dnd-chip--preview", inCard);
        chip.classList.toggle("dnd-chip--bold", inCard && bold);
        chip.classList.remove("dnd-chip--left", "dnd-chip--center", "dnd-chip--right");
        if (inCard) chip.classList.add(`dnd-chip--${align}`);
    });
}

let draggedChip = null;

function wireDndLayout(body) {
    const sameScope = zone => Boolean(draggedChip && zone && zone.closest(".dnd-scope") === draggedChip.closest(".dnd-scope"));

    body.addEventListener("dragstart", event => {
        const chip = event.target.closest(".dnd-chip");
        if (!chip) return;
        draggedChip = chip;
        chip.classList.add("dnd-chip--dragging");
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", chip.dataset.key);
    });

    body.addEventListener("dragover", event => {
        const zone = event.target.closest("[data-zone]");
        if (!sameScope(zone)) return;
        event.preventDefault();

        // La nouvelle ligne est créée au dépôt, pas au survol.
        if (zone.dataset.zone === "newline") return;

        const others = [...zone.querySelectorAll(".dnd-chip")].filter(chip => chip !== draggedChip);
        let next;
        if (zone.dataset.zone === "line") {
            // Dans une ligne : insertion selon la position horizontale.
            next = others.find(chip => {
                const box = chip.getBoundingClientRect();
                return event.clientX < box.left + box.width / 2;
            });
        } else {
            // Zone de gauche : liste verticale.
            next = others.find(chip => {
                const box = chip.getBoundingClientRect();
                return event.clientY < box.top + box.height / 2;
            });
        }
        if (next) zone.insertBefore(draggedChip, next);
        else zone.appendChild(draggedChip);
    });

    body.addEventListener("drop", event => {
        const zone = event.target.closest("[data-zone]");
        if (!draggedChip || !sameScope(zone)) return;
        event.preventDefault();

        if (zone.dataset.zone === "newline") {
            const line = document.createElement("div");
            line.className = "dnd-zone dnd-line";
            line.dataset.zone = "line";
            line.appendChild(draggedChip);
            zone.parentNode.insertBefore(line, zone);
        }
    });

    // Clic sur un champ : ouvre ses options (légende, gras, alignement).
    body.addEventListener("click", event => {
        const chip = event.target.closest(".dnd-chip");
        if (!chip) return;
        const scopeEl = chip.closest(".dnd-scope");
        scopeEl.querySelectorAll(".dnd-chip--selected").forEach(c => c.classList.remove("dnd-chip--selected"));
        chip.classList.add("dnd-chip--selected");

        const panel = scopeEl.querySelector(".dnd-options");
        panel.hidden = false;
        panel.querySelector(".dnd-options-title").textContent = `Options : ${chip.dataset.label}`;
        panel.querySelector(".o-legend").checked = chip.dataset.legend === "1";
        panel.querySelector(".o-bold").checked = chip.dataset.bold === "1";
        panel.querySelector(".o-align").value = chip.dataset.align || "left";

        const canEdit = isEditableKey(chip.dataset.key);
        panel.querySelector(".o-editable").checked = canEdit && chip.dataset.editable === "1";
        panel.querySelector(".o-editable").disabled = !canEdit;
        panel.querySelector(".o-editable-hint").textContent = canEdit
            ? ""
            : "Non disponible : cette colonne vient du fichier source. Seuls les champs personnalisés, ic, poste IC et heure d'intervention sont modifiables.";
    });

    // Modification des options : on met à jour le champ sélectionné.
    body.addEventListener("change", event => {
        const panel = event.target.closest(".dnd-options");
        if (!panel) return;
        const chip = panel.closest(".dnd-scope").querySelector(".dnd-chip--selected");
        if (!chip) return;
        chip.dataset.legend = panel.querySelector(".o-legend").checked ? "1" : "0";
        chip.dataset.bold = panel.querySelector(".o-bold").checked ? "1" : "0";
        chip.dataset.align = panel.querySelector(".o-align").value;
        chip.dataset.editable = panel.querySelector(".o-editable").checked && !panel.querySelector(".o-editable").disabled ? "1" : "0";
        refreshChipPreviews(scopeEl);
    });

    body.addEventListener("dragend", () => {
        if (draggedChip) draggedChip.classList.remove("dnd-chip--dragging");
        draggedChip = null;
        // Les lignes vidées par le glisser disparaissent.
        body.querySelectorAll('[data-zone="line"]').forEach(line => {
            if (!line.querySelector(".dnd-chip")) line.remove();
        });
        refreshChipPreviews(body);
    });
}

function renderSettingsForm(draft) {
    const body = document.getElementById("settings-body");

    const sources = [
        ["interventionStateJson", "Fichier d'état des interventions"],
        ["planningXlsxPrefix", "Début du nom du planning xlsx"],
    ].map(([key, label]) => `
        <label class="settings-row">
            <span>${escapeHtml(label)}</span>
            <input type="text" name="src-${key}" value="${escapeHtml(draft.sources[key] || SOURCE_DEFAULTS[key])}">
        </label>`).join("");

    const tabBlocks = draft.tabs.map(tab => renderTabBlock(tab, draft)).join("")
        || "<p class=\"settings-hint\">Aucun onglet. Ajoutez-en un ci-dessous.</p>";

    const backlogTables = draft.tabs.map(tab => renderDndScope(
        tab.id,
        `Cartes de l'onglet « ${tab.label} »`,
        buildFieldRows({
            keys: tabKeys(tab),
            stored: draft.backlogCards[tab.id],
            defaultLines: defaultBacklogLines(tab),
            customFields: draft.customFields,
        })
    )).join("");

    const planningTable = renderDndScope(
        "planning",
        "Cartes du planning (tous onglets)",
        buildFieldRows({
            keys: [],
            stored: draft.planningCards,
            defaultLines: DEFAULT_PLANNING_LINES,
            customFields: draft.customFields,
        })
    );

    const typeOptions = selected => CUSTOM_FIELD_TYPES
        .map(type => `<option value="${type.value}" ${type.value === selected ? "selected" : ""}>${type.label}</option>`)
        .join("");

    const customRows = draft.customFields.map(field => `
        <div class="settings-custom-row">
            <input type="text" data-custom-id="${escapeHtml(field.id)}" value="${escapeHtml(field.label)}">
            <select data-custom-type="${escapeHtml(field.id)}">${typeOptions(customFieldType(field))}</select>
            <button type="button" data-action="remove-field" data-id="${escapeHtml(field.id)}">Supprimer</button>
        </div>`).join("") || "<p class=\"settings-hint\">Aucun champ personnalisé.</p>";

    const personRows = draft.people.map((name, index) => `
        <div class="settings-custom-row">
            <input type="text" data-person="${index}" value="${escapeHtml(name)}">
            <button type="button" data-action="remove-person" data-index="${index}">Supprimer</button>
        </div>`).join("") || "<p class=\"settings-hint\">Aucune personne définie.</p>";

    // Choix de la personne connectée (« je suis »), parmi les personnes listées.
    const meOptions = draft.people
        .map(name => `<option value="${escapeHtml(name)}" ${name === draft.currentPerson ? "selected" : ""}>${escapeHtml(name)}</option>`)
        .join("");
    const meField = `
        <label class="settings-row">
            <span>Je suis</span>
            <select name="current-person">
                <option value="">— aucune —</option>
                ${meOptions}
            </select>
        </label>`;

    body.innerHTML = `
        <h3>Sources de données</h3>
        <p class="settings-hint">Fichiers lus dans le dossier « Données du dashboard ». Un champ vide reprend le nom par défaut. Toute modification d'un onglet ou d'un fichier recharge les sources.</p>
        ${sources}

        <h3>Onglets du backlog</h3>
        <p class="settings-hint">Chaque onglet lit un fichier JSON. Indiquez la colonne qui porte le NC, le msn et le statut, puis les valeurs de statut considérées ouvertes (séparées par des virgules).</p>
        ${tabBlocks}
        <div class="settings-custom-row">
            <input type="text" id="new-tab-label" placeholder="Nom du nouvel onglet">
            <input type="text" id="new-tab-file" placeholder="Fichier JSON (ex. mon-export.json)">
            <button type="button" data-action="add-tab">Ajouter l'onglet</button>
        </div>

        <h3>Cartes du backlog</h3>
        <p class="settings-hint">Pour chaque onglet : colonnes du JSON et champs de l'intervention. Les colonnes du JSON apparaissent après le premier chargement du fichier.</p>
        ${backlogTables || "<p class=\"settings-hint\">Aucun onglet.</p>"}

        <h3>Cartes du planning</h3>
        <p class="settings-hint">Même configuration pour les cartes placées dans le calendrier.</p>
        ${planningTable}

        <h3>Champs personnalisés</h3>
        <p class="settings-hint">Champs libres, renseignables dans la fiche d'une intervention, puis affichables sur les cartes (cases ci-dessus).</p>
        ${customRows}
        <div class="settings-custom-row">
            <input type="text" id="new-field-label" placeholder="Nom du nouveau champ">
            <select id="new-field-type">${typeOptions("texte")}</select>
            <button type="button" data-action="add-field">Ajouter</button>
        </div>

        <h3>Personnes</h3>
        <p class="settings-hint">Personnes auxquelles une intervention peut être assignée (une ou plusieurs). Renommer ou supprimer une personne ne modifie pas les interventions déjà assignées.</p>
        ${personRows}
        ${meField}
        <div class="settings-custom-row">
            <input type="text" id="new-person-name" placeholder="Nom de la personne">
            <button type="button" data-action="add-person">Ajouter</button>
        </div>

        <h3>Regroupement par msn</h3>
        <label class="settings-row settings-row--check">
            <input type="checkbox" name="group-enabled" ${draft.grouping.enabled ? "checked" : ""}>
            <span>Regrouper les NC d'un même msn (dès 2 NC)</span>
        </label>
        <label class="settings-row settings-row--check">
            <input type="checkbox" name="group-crossTabs" ${draft.grouping.crossTabs ? "checked" : ""}>
            <span>Dans le calendrier, regrouper aussi les NC venant d'onglets différents</span>
        </label>
        <label class="settings-row settings-row--check">
            <input type="checkbox" name="group-symbol" ${draft.grouping.otherTabSymbol ? "checked" : ""}>
            <span>Sur le backlog, afficher un symbole si une NC ouverte d'un autre onglet concerne le même msn</span>
        </label>

        <h3>Maintenance</h3>
        <p class="settings-hint">Efface les dossiers mémorisés dans ce navigateur. Il faudra les reconnecter avec « Connecter les dossiers réseau ».</p>
        <button type="button" data-action="forget-folders">Oublier les dossiers</button>
    `;
    refreshChipPreviews(body);
}

// Lit le formulaire et renvoie les paramètres correspondants (sans les enregistrer).
function readSettingsForm(form) {
    const val = name => {
        const input = form.querySelector(`[name="${name}"]`);
        return input ? input.value.trim() : "";
    };

    const sources = {};
    Object.keys(SOURCE_DEFAULTS).forEach(key => {
        const value = val(`src-${key}`);
        if (value && value !== SOURCE_DEFAULTS[key]) sources[key] = value;
    });

    const tabs = [...form.querySelectorAll(".tab-block[data-tab]")].map(block => {
        const id = block.dataset.tab;
        const roles = {};
        TEXT_ROLES.forEach(([role]) => { roles[role] = val(`tab-role-${id}-${role}`); });
        return {
            id,
            label: val(`tab-label-${id}`) || id,
            file: val(`tab-file-${id}`),
            color: val(`tab-color-${id}`) || "gray",
            roles,
            openValues: val(`tab-open-${id}`).split(",").map(s => s.trim()).filter(Boolean),
        };
    });

    // Carte : chaque ligne (de haut en bas), puis chaque champ (de gauche à
    // droite). Zone de gauche : champs masqués. Ligne et position viennent du DOM.
    const chipStyle = chip => fieldStyle({
        legend: chip.dataset.legend !== "0",
        bold: chip.dataset.bold === "1",
        align: chip.dataset.align,
        editable: chip.dataset.editable === "1",
    });

    const rowsOf = scope => {
        const scopeEl = form.querySelector(`.dnd-scope[data-scope="${scope}"]`);
        if (!scopeEl) return [];
        const out = [];
        scopeEl.querySelectorAll('[data-zone="line"]').forEach((lineEl, li) => {
            lineEl.querySelectorAll(".dnd-chip").forEach((chip, pi) => {
                out.push({ key: chip.dataset.key, label: chip.dataset.label, show: true, line: li + 1, order: pi + 1, ...chipStyle(chip) });
            });
        });
        scopeEl.querySelectorAll('[data-zone="pool"] .dnd-chip').forEach((chip, i) => {
            out.push({ key: chip.dataset.key, label: chip.dataset.label, show: false, line: 0, order: 100 + i, ...chipStyle(chip) });
        });
        return out;
    };

    const backlogCards = {};
    tabs.forEach(tab => { backlogCards[tab.id] = rowsOf(tab.id); });

    const customFields = [...form.querySelectorAll("[data-custom-id]")]
        .map(input => {
            const typeSelect = input.closest(".settings-custom-row").querySelector("[data-custom-type]");
            const type = typeSelect ? typeSelect.value : "texte";
            return { id: input.dataset.customId, label: input.value.trim(), type };
        })
        .filter(field => field.label);

    const people = [...new Set(
        [...form.querySelectorAll("[data-person]")].map(input => input.value.trim()).filter(Boolean)
    )];

    const checked = name => {
        const input = form.querySelector(`[name="${name}"]`);
        return input ? input.checked : false;
    };

    // La personne choisie doit exister dans la liste (sinon : aucune).
    const currentPersonChoice = val("current-person");

    return {
        sources,
        tabs,
        backlogCards,
        planningCards: rowsOf("planning"),
        customFields,
        people,
        currentPerson: people.includes(currentPersonChoice) ? currentPersonChoice : "",
        grouping: {
            enabled: checked("group-enabled"),
            crossTabs: checked("group-crossTabs"),
            otherTabSymbol: checked("group-symbol"),
        },
    };
}

// Efface les dossiers mémorisés (handles IndexedDB), après confirmation.
// Le tableau de bord demandera alors de reconnecter les dossiers.
async function forgetFolders() {
    if (!confirm("Oublier les dossiers connectés ? Il faudra les sélectionner à nouveau sur le tableau de bord.")) return;
    try {
        await idbClearAll();
        showSettingsMessage("Dossiers oubliés. Ouvrez le tableau de bord et cliquez sur « Connecter les dossiers réseau ».");
    } catch (err) {
        console.error(err);
        showSettingsMessage(`Erreur : ${err.message}`);
    }
}

function showSettingsMessage(text) {
    document.getElementById("settings-message").textContent = text;
}

// Page Paramètres (settings.html) : affiche les réglages, puis enregistre et
// revient au tableau de bord, qui relit les réglages à son chargement.
function wireSettingsPage() {
    const form = document.getElementById("settings-form");
    const body = document.getElementById("settings-body");

    wireDndLayout(body);
    renderSettingsForm(getSettings());

    // Actions : on relit le formulaire (sans rien enregistrer), on modifie le
    // brouillon, puis on le redessine.
    body.addEventListener("click", event => {
        const button = event.target.closest("[data-action]");
        if (!button) return;
        const action = button.dataset.action;

        if (action === "forget-folders") {
            forgetFolders();
            return;
        }

        const draft = readSettingsForm(form);
        if (action === "add-tab") {
            const label = document.getElementById("new-tab-label").value.trim();
            const file = document.getElementById("new-tab-file").value.trim();
            if (!label) return;
            const used = draft.tabs.map(tab => tab.color);
            const color = TONES.find(tone => !used.includes(tone)) || "gray";
            draft.tabs.push({ id: `tab_${Date.now()}`, label, file, color, roles: {}, openValues: [] });
        } else if (action === "remove-tab") {
            const id = button.dataset.id;
            draft.tabs = draft.tabs.filter(tab => tab.id !== id);
            delete draft.backlogCards[id];
        } else if (action === "add-field") {
            const label = document.getElementById("new-field-label").value.trim();
            if (!label) return;
            const type = document.getElementById("new-field-type").value;
            draft.customFields.push({ id: `custom_${Date.now()}`, label, type });
        } else if (action === "remove-field") {
            const id = button.dataset.id;
            draft.customFields = draft.customFields.filter(field => field.id !== id);
        } else if (action === "add-person") {
            const name = document.getElementById("new-person-name").value.trim();
            if (!name) return;
            draft.people.push(name);
        } else if (action === "remove-person") {
            draft.people.splice(Number(button.dataset.index), 1);
        }
        renderSettingsForm(draft);
    });

    document.getElementById("settings-reset").addEventListener("click", () => {
        renderSettingsForm({
            sources: {},
            tabs: clone(DEFAULT_TABS),
            backlogCards: {},
            planningCards: null,
            customFields: [],
            people: getSettings().people,
            currentPerson: getSettings().currentPerson,
            grouping: { ...DEFAULT_GROUPING },
        });
    });

    form.addEventListener("submit", event => {
        event.preventDefault();
        saveSettings(readSettingsForm(form));
        window.location.href = "dashboard.html";
    });
}
