// Création des cartes d'intervention (carte simple, et carte groupe par msn),
// partagée par le kanban (backlog.js) et le calendrier (calendar.js).
//
// Fonctions :
// - createStatusInterSelect(task) : menu déroulant du status d'intervention ;
//   émet l'événement "task-status-change".
// - createTaskCard(task, options) : carte d'une NC (draggable, clic = sélection,
//   double-clic = modale de détail).
// - createMsnGroupCard(msn, groupTasks, options) : carte groupe contenant les NC
//   d'un même msn, déplaçables ensemble.
// - renderGroupedTaskCards(container, tasks, options) : regroupe les tâches par
//   msn et ajoute carte simple ou carte groupe au conteneur.


const STATUS_INTER_OPTIONS = ["à planifier","planifié", "attente ZAST", "attente AIRBUS"];

// Couleur de carte selon la source de la NC (voir sources.js) : SEP (fichier
// Open NC) en bleu, Zaes en jaune.
const SOURCE_CARD_CLASS = { openNc: "task-card--sep", zaes: "task-card--zaes" };

// Menu déroulant status_inter. Le changement est propagé via un événement DOM
// ("task-status-change", à écouter une seule fois par main.js) plutôt qu'un
// callback filé à travers backlog.js/calendar.js/ui.js — cohérent avec le
// fait que ce n'est pas un événement de drop mais une action ponctuelle sur
// la carte elle-même.
function createStatusInterSelect(task) {
    const select = document.createElement("select");
    select.className = "task-card-status";
    select.draggable = false;

    STATUS_INTER_OPTIONS.forEach(value => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value;
        select.appendChild(option);
    });

    select.value = STATUS_INTER_OPTIONS.includes(task.status_inter) ? task.status_inter : STATUS_INTER_OPTIONS[0];

    // Empêche le mousedown sur le select de déclencher le drag de la carte
    // (draggable=true sur un ancêtre peut sinon interférer avec un contrôle
    // de formulaire enfant).
    select.addEventListener("mousedown", event => event.stopPropagation());
    select.addEventListener("change", event => {
        event.stopPropagation();
        select.dispatchEvent(new CustomEvent("task-status-change", {
            bubbles: true,
            detail: { nc: task.nc, status_inter: event.target.value },
        }));
    });

    return select;
}

// Crée une carte pour une tâche (affichage commun Kanban, calendrier et
// sous-carte de groupe). `options.nested` ajoute un style de sous-carte.
function createTaskCard(task, options = {}) {
    // Le backlog ne contient que des NC ouvertes : ce style ne sert que sur le
    // calendrier, pour une NC planifiée puis clôturée côté Excel.
    const isClosed = task.status_nc && task.status_nc.toLowerCase() !== "ouvert";

    const isSelected = options.selectable && state.selectedTaskNc === task.nc;

    const card = document.createElement("div");
    card.className = "task-card" +
        (SOURCE_CARD_CLASS[task.source] ? " " + SOURCE_CARD_CLASS[task.source] : "") +
        (options.nested ? " task-card--nested" : "") +
        (isClosed ? " task-card--closed" : "") +
        (isSelected ? " task-card--selected" : "");
    card.dataset.id = task.nc;

    // Liste (kanban) : station actuelle déduite du planning. Calendrier
    // (hideStatusSelect vrai uniquement là, voir calendar.js) : poste IC
    // renseigné manuellement une fois l'intervention planifiée.
    const currentPoste = options.hideStatusSelect ? (task.poste_ic || "") : (task.currentStation || "");

    const headerRow = document.createElement("div");
    headerRow.className = "task-card-header-row";

    const header = document.createElement("div");
    header.className = "task-card-header";
    header.textContent = ` ${task.nc} — ${task.msn || "MSN ?"}${currentPoste ? " - " + currentPoste : ""}`;

    headerRow.appendChild(header);

    // Repère visuel pour les NC ayant déjà un numéro d'intervention card.
    if (task.ic) {
        const icBadge = document.createElement("span");
        icBadge.className = "task-card-ic-badge";
        icBadge.textContent = "IC";
        icBadge.title = `Intervention card : ${task.ic}`;
        headerRow.appendChild(icBadge);
    }

    // Sur le calendrier, le status se modifie désormais uniquement depuis la
    // modale de détail (voir modal.js) : la carte y reste affichée sans
    // sélecteur.
    if (!options.hideStatusSelect) {
        headerRow.appendChild(createStatusInterSelect(task));
    }

    // Corps de la carte : champs cochés dans les paramètres (voir settings.js).
    const context = options.hideStatusSelect ? "planning" : "backlog";
    const lines = cardFieldLines(task, context);
	
    card.appendChild(headerRow);
    lines.forEach(line => {
        const row = document.createElement("div");
        row.className = "task-card-comment";
        row.textContent = `${line.label} : ${line.text}`;
        card.appendChild(row);
    });

    card.draggable = true;
    card.addEventListener("dragstart", event => {
        // Empêche la propagation vers une éventuelle carte groupe parente :
        // le drag d'une sous-carte ne doit déplacer que sa propre NC.
        event.stopPropagation();
        setDragPayload(event, { type: "nc", nc: task.nc });
    });

    // Sélection au clic (onglet "à planifier" uniquement, voir backlog.js) :
    // surbrillance de la carte + mise en évidence sur le calendrier des
    // jours "Painting"/"Waiting" de son msn (voir main.js / calendar.js).
    // Un second clic sur la carte déjà sélectionnée désélectionne.
    if (options.selectable) {
        card.addEventListener("click", event => {
            if (event.target.closest("select")) return;
            const nextNc = state.selectedTaskNc === task.nc ? null : task.nc;
            card.dispatchEvent(new CustomEvent("task-card-select", {
                bubbles: true,
                detail: { nc: nextNc },
            }));
        });
    }

    card.addEventListener("dblclick", event => {
        event.stopPropagation();
        openTaskModal(task);
    });

    return card;
}

// Carte "groupe" : toutes les NC ouvertes d'un même msn, déplaçables
// ensemble (drag sur l'en-tête du groupe) ou individuellement (drag sur
// une sous-carte). `options` est transmis à chaque sous-carte (ex.
// hideStatusSelect sur le calendrier).
function createMsnGroupCard(msn, groupTasks, options = {}) {
    const group = document.createElement("div");
    group.className = "task-card task-card--group";
    group.dataset.msn = msn;
    group.draggable = true;

    const header = document.createElement("div");
    header.className = "task-card-header";
    header.textContent = `MSN ${msn || "?"} (${groupTasks.length} NC)`;

    const subList = document.createElement("div");
    subList.className = "task-card-sublist";
    groupTasks.forEach(task => {
        subList.appendChild(createTaskCard(task, { ...options, nested: true }));
    });

    group.appendChild(header);
    group.appendChild(subList);

    group.addEventListener("dragstart", event => {
        setDragPayload(event, { type: "msn", msn, ncs: groupTasks.map(t => t.nc) });
    });

    return group;
}

// Regroupe des tâches par msn et les ajoute à `container` : un msn avec une
// seule tâche reste une carte simple, plusieurs deviennent une carte groupe.
// Partagé par le kanban (backlog.js) et le calendrier (calendar.js).
function renderGroupedTaskCards(container, tasks, options = {}) {
    const { grouping } = getSettings();
    const groups = new Map();
    tasks.forEach(task => {
        const key = task.msn || "";
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(task);
    });

    groups.forEach((groupTasks, msn) => {
        const grouped = grouping.enabled && groupTasks.length > 1 && groupTasks.length >= grouping.minCount;
        if (!grouped) {
            container.appendChild(createTaskCard(groupTasks[0], options));
        } else {
            container.appendChild(createMsnGroupCard(msn, groupTasks, options));
        }
    });
}
