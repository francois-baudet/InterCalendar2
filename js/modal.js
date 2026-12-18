// Modale de détail d'une NC : toutes ses informations + le planning de son
// msn. Ouverte au double-clic sur une carte (voir cards.js).
//
// Fonctions :
// - escapeHtml(value) : échappe le texte pour l'insérer dans du HTML.
// - field(label, value) : ligne de détail en lecture seule.
// - editableField(label, fieldName, value) : ligne avec champ texte modifiable.
// - statusField(label) : emplacement du menu de status d'intervention.
// - renderPlanningTable(planningRows) : tableau Poste/Début/Fin du planning du msn.
// - assignLanes(rows) : place les barres de la timeline sur des lignes sans chevauchement.
// - buildTimeline(planningRows) : timeline J-30 / J+90 du planning (postes
//   d'alerte en rouge).
// - renderTaskModalContent(task) : HTML complet de la modale.
// - wireEditableFields(content, task) : relie les champs modifiables et le menu
//   de status aux événements.
// - openTaskModal(task) / closeTaskModal() : ouvre / ferme la modale.


function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[ch]));
}

function field(label, value) {
    return `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value || "—")}</dd>`;
}

// Champ texte éditable (ic, poste_ic...). Le changement est propagé via
// l'événement DOM "task-field-change" (écouté une seule fois par main.js),
// cohérent avec "task-status-change" utilisé pour le sélecteur de statut.
// `type` : "text" (défaut) ou "date" (champ personnalisé de type date).
function editableField(label, fieldName, value, type = "text") {
    const shown = type === "date" ? dateInputValue(value) : value;
    return `
        <dt><label for="modal-field-${fieldName}">${escapeHtml(label)}</label></dt>
        <dd>
            <input type="${type === "date" ? "date" : "text"}" class="modal-input" id="modal-field-${fieldName}"
                   data-field="${fieldName}" value="${escapeHtml(shown)}">
        </dd>
    `;
}

// Emplacement du sélecteur status_inter, rempli après coup par
// wireEditableFields (le select est créé via cards.js pour rester cohérent
// avec celui affiché sur les cartes du backlog).
function statusField(label) {
    return `<dt>${escapeHtml(label)}</dt><dd data-status-select></dd>`;
}

function renderPlanningTable(planningRows) {
    if (!planningRows || planningRows.length === 0) {
        return "<p>Aucune ligne de planning pour ce msn.</p>";
    }

    const rows = planningRows.map(row => `
        <tr>
            <td>${escapeHtml(row.poste_planning)}</td>
            <td>${escapeHtml(row.poste_start)}</td>
            <td>${escapeHtml(row.poste_end)}</td>
        </tr>
    `).join("");

    return `
        <table class="modal-table">
            <thead><tr><th>Poste</th><th>Début</th><th>Fin</th></tr></thead>
            <tbody>${rows}</tbody>
        </table>
    `;
}

const LANE_HEIGHT = 28; // px
const LANE_GAP = 4; // px
const TRACK_PADDING = 6; // px, haut + bas

// Range une bar dans la première "lane" libre (algorithme glouton classique
// d'intervalles qui se chevauchent), pour éviter que 2 lignes de planning
// se recouvrant dans le temps ne se dessinent l'une sur l'autre.
function assignLanes(rows) {
    const sorted = [...rows].sort((a, b) => a.startTime - b.startTime);
    const laneEnds = [];

    sorted.forEach(row => {
        let lane = laneEnds.findIndex(end => end <= row.startTime);
        if (lane === -1) lane = laneEnds.length;
        laneEnds[lane] = row.endTime;
        row.lane = lane;
    });

    return { rows: sorted, laneCount: laneEnds.length };
}

const DAY_MS = 86400000;
const TIMELINE_DAYS_BEFORE = 30;
const TIMELINE_DAYS_AFTER = 90;

function buildTimeline(planningRows) {
    const todayTime = Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
    const windowStart = todayTime - TIMELINE_DAYS_BEFORE * DAY_MS;
    const windowEnd = todayTime + TIMELINE_DAYS_AFTER * DAY_MS;

    const usable = (planningRows || [])
        .filter(row => row.poste_start)
        .map(row => ({
            ...row,
            startTime: Date.parse(`${row.poste_start}T00:00:00Z`),
            endTime: row.poste_end ? Date.parse(`${row.poste_end}T00:00:00Z`) : null,
            ongoing: !row.poste_end,
        }))
        .map(row => ({
            ...row,
            endTime: row.endTime === null ? Math.max(todayTime, row.startTime) : row.endTime,
        }))
        // Ignore les évènements qui ne durent qu'un jour (ou moins) : trop
        // courts pour occuper une barre lisible sur la timeline.
        .filter(row => row.endTime - row.startTime > DAY_MS)
        // Ne garde que ce qui intersecte la fenêtre affichée [-30j, +90j]
        .filter(row => row.endTime >= windowStart && row.startTime <= windowEnd)
        // Rogne aux bornes de la fenêtre pour l'affichage
        .map(row => ({
            ...row,
            startTime: Math.max(row.startTime, windowStart),
            endTime: Math.min(row.endTime, windowEnd),
        }));

    if (usable.length === 0) {
        return "<p>Aucune ligne de planning à afficher entre J-30 et J+90.</p>";
    }

    const minTime = windowStart;
    const maxTime = windowEnd;
    const span = maxTime - minTime;

    const { rows, laneCount } = assignLanes(usable);
    const trackHeight = laneCount * LANE_HEIGHT + (laneCount - 1) * LANE_GAP + TRACK_PADDING * 2;

    const bars = rows.map(row => {
        const left = ((row.startTime - minTime) / span) * 100;
        const width = Math.max(((row.endTime - row.startTime) / span) * 100, 1.5);
        const top = TRACK_PADDING + row.lane * (LANE_HEIGHT + LANE_GAP);
        const label = row.poste_planning || "?";
        const range = `${row.poste_start} → ${row.ongoing ? "en cours" : row.poste_end}`;

        // Postes "Painting" / "Waiting" mis en évidence en rouge dans la
        // timeline (poste bloquant/en attente, à repérer d'un coup d'œil).
        const isAlert = isAlertPoste(label);

        const classes = "timeline-bar"
            + (row.ongoing ? " timeline-bar--ongoing" : "")
            + (isAlert ? " timeline-bar--alert" : "");

        return `
            <div class="${classes}"
                 style="left:${left}%; width:${width}%; top:${top}px; height:${LANE_HEIGHT}px;"
                 title="${escapeHtml(`${label} : ${range}`)}">${escapeHtml(label)}</div>
        `;
    }).join("");

    const todayLeft = ((todayTime - minTime) / span) * 100;
    const todayMarker = `<div class="timeline-today" style="left:${todayLeft}%;" title="Aujourd'hui"></div>`;

    const startLabel = new Date(minTime).toISOString().slice(0, 10);
    const endLabel = new Date(maxTime).toISOString().slice(0, 10);

    return `
        <div class="timeline">
            <div class="timeline-track" style="height:${trackHeight}px;">
                ${bars}
                ${todayMarker}
            </div>
            <div class="timeline-axis">
                <span>${escapeHtml(startLabel)}</span>
                <span>${escapeHtml(endLabel)}</span>
            </div>
        </div>
    `;
}

// Cases à cocher des personnes (paramètres) : une intervention peut avoir
// plusieurs assignés. Le changement est propagé par wireEditableFields.
function assigneesField(task) {
    const people = getSettings().people;
    const assigned = task.assignees || [];
    const boxes = people.length === 0
        ? "<span class=\"settings-hint\">Aucune personne définie (voir Paramètres).</span>"
        : people.map(name => `
            <label class="assignee-option">
                <input type="checkbox" data-assignee value="${escapeHtml(name)}" ${assigned.includes(name) ? "checked" : ""}>
                ${escapeHtml(name)}
            </label>`).join("");
    return `<dt>Assigné à</dt><dd class="assignee-list">${boxes}</dd>`;
}

function renderTaskModalContent(task) {
    return `
        <h3 id="modal-title"> ${escapeHtml(task.nc)} —  ${escapeHtml(task.msn || "?")}</h3>

        <dl class="modal-fields">
            ${field("Status NC", task.status_nc)}
            ${field("Date de réception", task.date_reception)}
            ${field("Équipement", task.equipement)}
            ${field("Description", task.description)}
            ${field("Commentaire", task.commentaire)}
            ${editableField("Intervention card (ic)", "ic", task.ic)}
            ${editableField("Poste IC", "poste_ic", task.poste_ic)}
            ${field("Station actuelle (planning)", task.currentStation)}
            ${editableField("Heure intervention", "heure_inter", task.heure_inter)}
            ${statusField("Status intervention")}
            ${field("Date planifiée", task.plannedDate)}
            ${getCustomFields().map(f => editableField(f.label, f.id, task[f.id] || "", f.type)).join("")}
            ${assigneesField(task)}
        </dl>

        <h4>Planning (msn ${escapeHtml(task.msn || "?")})</h4>
        ${buildTimeline(task.planningRows)}
        ${renderPlanningTable(task.planningRows)}
    `;
}

function wireEditableFields(content, task) {
    content.querySelectorAll(".modal-input[data-field]").forEach(input => {
        input.addEventListener("change", event => {
            const field = event.target.dataset.field;
            input.dispatchEvent(new CustomEvent("task-field-change", {
                bubbles: true,
                detail: { nc: task.nc, changes: { [field]: event.target.value } },
            }));
        });
    });

    // Assignation : on renvoie la liste complète des personnes cochées.
    content.querySelectorAll("[data-assignee]").forEach(input => {
        input.addEventListener("change", () => {
            const assignees = [...content.querySelectorAll("[data-assignee]:checked")].map(box => box.value);
            input.dispatchEvent(new CustomEvent("task-field-change", {
                bubbles: true,
                detail: { nc: task.nc, changes: { assignees } },
            }));
        });
    });

    const statusContainer = content.querySelector("[data-status-select]");
    if (statusContainer) {
        statusContainer.appendChild(createStatusInterSelect(task));
    }
}

function openTaskModal(task) {
    const overlay = document.getElementById("task-modal");
    const content = document.getElementById("modal-content");
    content.innerHTML = renderTaskModalContent(task);
    wireEditableFields(content, task);
    overlay.hidden = false;
}

function closeTaskModal() {
    document.getElementById("task-modal").hidden = true;
}
