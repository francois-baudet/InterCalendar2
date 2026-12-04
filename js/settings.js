// Paramètres de l'application (bouton « Paramètres » de la barre d'outils) :
// noms des fichiers sources, contenu des cartes (backlog et planning), champs
// personnalisés, filtres d'affichage et regroupement des NC par avion.
//
// Les réglages sont enregistrés dans le navigateur (localStorage), pas dans le
// dossier partagé : chaque poste garde ses propres préférences d'affichage.
// Les valeurs des champs personnalisés, elles, sont des données : elles sont
// enregistrées dans intervention-state2.json, comme ic et poste_ic.
//
// Fonctions :
// - getSettings() / saveSettings(next) : lecture (mise en cache) et écriture.
// - getSourceFile(key) : nom d'un fichier source (réglage, sinon défaut de config.js).
// - getCustomFields() : champs personnalisés définis dans les paramètres.
// - getAllCardFields(customFields) : champs disponibles pour une carte.
// - cardFieldLines(task, context) : lignes "libellé : valeur" d'une carte
//   (context = "backlog" ou "planning").
// - passesFilters(task) : applique les filtres d'affichage à une NC.
// - openSettingsModal() / closeSettingsModal() : modale de paramétrage.
// - wireSettingsModal() : câble la modale (appelé par main.js).

const SETTINGS_KEY = "dashboard:settings";

// Noms de fichiers par défaut (config.js). Un réglage vide garde ces valeurs.
const SOURCE_FILE_DEFAULTS = {
    openNcJson: OPEN_NC_JSON,
    zaesJson: ZAES_JSON,
    planningXlsxPrefix: DIRECTORIES.contourExportPlanning.xlsxPrefix,
    interventionStateJson: DIRECTORIES.dashboardData.interventionStateJson,
};

const SOURCE_FIELDS = [
    { key: "openNcJson", label: "Fichier Open NC (SEP)" },
    { key: "zaesJson", label: "Fichier Zaes" },
    { key: "planningXlsxPrefix", label: "Début du nom du planning xlsx" },
    { key: "interventionStateJson", label: "Fichier d'état des interventions" },
];

const DEFAULT_SETTINGS = {
    sources: {},
    cards: {
        backlog: ["description", "equipement"],
        planning: ["description", "equipement", "heure_inter", "assignees"],
    },
    customFields: [], // [{ id, label }]
    people: [],       // noms des personnes auxquelles une intervention peut être assignée
    filters: { msnContains: "", equipementContains: "", hideClosed: false },
    grouping: { enabled: true, minCount: 2 },
};

// Champs proposés pour les cartes. `value` renvoie le texte affiché.
const BUILTIN_CARD_FIELDS = [
    { id: "description", label: "Description", value: t => t.description },
    { id: "equipement", label: "Équipement", value: t => t.equipement },
    { id: "commentaire", label: "Commentaire", value: t => t.commentaire },
    { id: "date_reception", label: "Date de réception", value: t => t.date_reception },
    { id: "status_nc", label: "Status NC", value: t => t.status_nc },
    { id: "status_inter", label: "Status intervention", value: t => t.status_inter },
    { id: "heure_inter", label: "Heure intervention", value: t => t.heure_inter },
    { id: "ic", label: "Intervention card (ic)", value: t => t.ic },
    { id: "poste_ic", label: "Poste IC", value: t => t.poste_ic },
    { id: "plannedDate", label: "Date planifiée", value: t => t.plannedDate },
    { id: "assignees", label: "Assigné à", value: t => (t.assignees || []).join(", ") },
];

let cachedSettings = null;

function loadSettingsFromStorage() {
    let stored = {};
    try {
        stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {};
    } catch (err) {
        stored = {};
    }
    return {
        sources: { ...(stored.sources || {}) },
        cards: { ...DEFAULT_SETTINGS.cards, ...(stored.cards || {}) },
        customFields: Array.isArray(stored.customFields) ? stored.customFields : [],
        people: Array.isArray(stored.people) ? stored.people : [],
        filters: { ...DEFAULT_SETTINGS.filters, ...(stored.filters || {}) },
        grouping: { ...DEFAULT_SETTINGS.grouping, ...(stored.grouping || {}) },
    };
}

// Objet partagé : ne pas le modifier, passer par saveSettings().
function getSettings() {
    if (!cachedSettings) cachedSettings = loadSettingsFromStorage();
    return cachedSettings;
}

function saveSettings(next) {
    cachedSettings = next;
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
}

function getSourceFile(key) {
    return getSettings().sources[key] || SOURCE_FILE_DEFAULTS[key];
}

function getCustomFields() {
    return getSettings().customFields;
}

function getAllCardFields(customFields = getCustomFields()) {
    const custom = customFields.map(f => ({
        id: f.id,
        label: f.label,
        value: t => t[f.id],
    }));
    return [...BUILTIN_CARD_FIELDS, ...custom];
}

// Lignes "libellé : valeur" d'une carte, dans l'ordre du catalogue, pour les
// champs cochés dans les paramètres (contexte backlog ou planning).
function cardFieldLines(task, context) {
    const selected = getSettings().cards[context] || [];
    return getAllCardFields()
        .filter(field => selected.includes(field.id))
        .map(field => ({ label: field.label, text: String(field.value(task) ?? "") }))
        .filter(line => line.text);
}

// Filtres d'affichage (backlog et calendrier) : msn et équipement contenant un
// texte, et masquage des NC clôturées.
function passesFilters(task) {
    const f = getSettings().filters;
    if (f.hideClosed && task.status_nc && task.status_nc.toLowerCase() !== "ouvert") return false;

    const msnNeedle = f.msnContains.trim().toLowerCase();
    if (msnNeedle && !String(task.msn || "").toLowerCase().includes(msnNeedle)) return false;

    const equipementNeedle = f.equipementContains.trim().toLowerCase();
    if (equipementNeedle && !String(task.equipement || "").toLowerCase().includes(equipementNeedle)) return false;

    return true;
}

// ---------------------------------------------------------------------------
// Modale de paramétrage
// ---------------------------------------------------------------------------

function renderSettingsForm(draft) {
    const body = document.getElementById("settings-body");
    const fields = getAllCardFields(draft.customFields);

    const sources = SOURCE_FIELDS.map(({ key, label }) => `
        <label class="settings-row">
            <span>${escapeHtml(label)}</span>
            <input type="text" name="src-${key}" value="${escapeHtml(draft.sources[key] || SOURCE_FILE_DEFAULTS[key])}">
        </label>`).join("");

    const cardRows = fields.map(field => `
        <tr>
            <td>${escapeHtml(field.label)}</td>
            <td><input type="checkbox" name="card-backlog" value="${escapeHtml(field.id)}"
                ${draft.cards.backlog.includes(field.id) ? "checked" : ""}></td>
            <td><input type="checkbox" name="card-planning" value="${escapeHtml(field.id)}"
                ${draft.cards.planning.includes(field.id) ? "checked" : ""}></td>
        </tr>`).join("");

    const customRows = draft.customFields.map(field => `
        <div class="settings-custom-row">
            <input type="text" data-custom-id="${escapeHtml(field.id)}" value="${escapeHtml(field.label)}">
            <button type="button" data-action="remove-field" data-id="${escapeHtml(field.id)}">Supprimer</button>
        </div>`).join("") || "<p class=\"settings-hint\">Aucun champ personnalisé.</p>";

    const personRows = draft.people.map((name, index) => `
        <div class="settings-custom-row">
            <input type="text" data-person="${index}" value="${escapeHtml(name)}">
            <button type="button" data-action="remove-person" data-index="${index}">Supprimer</button>
        </div>`).join("") || "<p class=\"settings-hint\">Aucune personne définie.</p>";

    body.innerHTML = `
        <h3>Sources de données</h3>
        <p class="settings-hint">Noms des fichiers lus dans le dossier « Données du dashboard ». Un champ vide reprend le nom par défaut. Changer un nom recharge les sources.</p>
        ${sources}

        <h3>Contenu des cartes</h3>
        <p class="settings-hint">Champs affichés sous l'en-tête (NC — msn — poste) de chaque carte.</p>
        <table class="settings-table">
            <thead><tr><th>Champ</th><th>Backlog</th><th>Planning</th></tr></thead>
            <tbody>${cardRows}</tbody>
        </table>

        <h3>Champs personnalisés</h3>
        <p class="settings-hint">Champs libres, renseignables dans la fiche d'une intervention, puis affichables sur les cartes.</p>
        ${customRows}
        <div class="settings-custom-row">
            <input type="text" id="new-field-label" placeholder="Nom du nouveau champ">
            <button type="button" data-action="add-field">Ajouter</button>
        </div>

        <h3>Personnes</h3>
        <p class="settings-hint">Personnes auxquelles une intervention peut être assignée (une ou plusieurs). Renommer ou supprimer une personne ne modifie pas les interventions déjà assignées.</p>
        ${personRows}
        <div class="settings-custom-row">
            <input type="text" id="new-person-name" placeholder="Nom de la personne">
            <button type="button" data-action="add-person">Ajouter</button>
        </div>

        <h3>Filtres d'affichage</h3>
        <label class="settings-row">
            <span>msn contient</span>
            <input type="text" name="filter-msn" value="${escapeHtml(draft.filters.msnContains)}">
        </label>
        <label class="settings-row">
            <span>Équipement contient</span>
            <input type="text" name="filter-equipement" value="${escapeHtml(draft.filters.equipementContains)}">
        </label>
        <label class="settings-row settings-row--check">
            <input type="checkbox" name="filter-hideClosed" ${draft.filters.hideClosed ? "checked" : ""}>
            <span>Masquer les NC clôturées</span>
        </label>

        <h3>Regroupement par avion</h3>
        <label class="settings-row settings-row--check">
            <input type="checkbox" name="group-enabled" ${draft.grouping.enabled ? "checked" : ""}>
            <span>Regrouper les NC d'un même msn</span>
        </label>
        <label class="settings-row">
            <span>Nombre minimum de NC pour un groupe</span>
            <input type="number" name="group-minCount" min="2" max="20" value="${Number(draft.grouping.minCount) || 2}">
        </label>
    `;
}

// Lit le formulaire et renvoie les paramètres correspondants (sans les enregistrer).
function readSettingsForm(form) {
    const sources = {};
    SOURCE_FIELDS.forEach(({ key }) => {
        const value = form.querySelector(`[name="src-${key}"]`).value.trim();
        if (value && value !== SOURCE_FILE_DEFAULTS[key]) sources[key] = value;
    });

    const checked = name => [...form.querySelectorAll(`[name="${name}"]:checked`)].map(input => input.value);

    const customFields = [...form.querySelectorAll("[data-custom-id]")]
        .map(input => ({ id: input.dataset.customId, label: input.value.trim() }))
        .filter(field => field.label);

    const people = [...new Set(
        [...form.querySelectorAll("[data-person]")].map(input => input.value.trim()).filter(Boolean)
    )];

    return {
        sources,
        cards: { backlog: checked("card-backlog"), planning: checked("card-planning") },
        customFields,
        people,
        filters: {
            msnContains: form.querySelector('[name="filter-msn"]').value.trim(),
            equipementContains: form.querySelector('[name="filter-equipement"]').value.trim(),
            hideClosed: form.querySelector('[name="filter-hideClosed"]').checked,
        },
        grouping: {
            enabled: form.querySelector('[name="group-enabled"]').checked,
            minCount: Math.max(2, Number(form.querySelector('[name="group-minCount"]').value) || 2),
        },
    };
}

function openSettingsModal() {
    renderSettingsForm(getSettings());
    document.getElementById("settings-modal").hidden = false;
}

function closeSettingsModal() {
    document.getElementById("settings-modal").hidden = true;
}

function wireSettingsModal() {
    const modal = document.getElementById("settings-modal");
    const form = document.getElementById("settings-form");
    const body = document.getElementById("settings-body");

    document.getElementById("open-settings").addEventListener("click", openSettingsModal);
    document.getElementById("settings-close").addEventListener("click", closeSettingsModal);
    document.getElementById("settings-cancel").addEventListener("click", closeSettingsModal);
    modal.addEventListener("click", event => {
        if (event.target === modal) closeSettingsModal();
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && !modal.hidden) closeSettingsModal();
    });

    // Ajout / suppression de champs personnalisés : on relit le formulaire
    // (sans rien enregistrer), on modifie la liste, puis on redessine.
    body.addEventListener("click", event => {
        const action = event.target.dataset.action;
        if (!action) return;

        const draft = readSettingsForm(form);
        if (action === "add-field") {
            const label = document.getElementById("new-field-label").value.trim();
            if (!label) return;
            draft.customFields.push({ id: `custom_${Date.now()}`, label });
        } else if (action === "remove-field") {
            const id = event.target.dataset.id;
            draft.customFields = draft.customFields.filter(field => field.id !== id);
        } else if (action === "add-person") {
            const name = document.getElementById("new-person-name").value.trim();
            if (!name) return;
            draft.people.push(name);
        } else if (action === "remove-person") {
            draft.people.splice(Number(event.target.dataset.index), 1);
        }
        renderSettingsForm(draft);
    });

    document.getElementById("settings-reset").addEventListener("click", () => {
        renderSettingsForm(DEFAULT_SETTINGS);
    });

    form.addEventListener("submit", event => {
        event.preventDefault();
        const before = SOURCE_FIELDS.map(({ key }) => getSourceFile(key));
        saveSettings(readSettingsForm(form));
        const sourcesChanged = SOURCE_FIELDS.some(({ key }, i) => getSourceFile(key) !== before[i]);
        closeSettingsModal();
        document.dispatchEvent(new CustomEvent("settings-changed", { detail: { sourcesChanged } }));
    });
}
