// Création des cartes d'intervention (carte simple, et carte groupe par msn),
// partagée par le kanban (backlog.js) et le calendrier (calendar.js).
//
// Fonctions :
// - createStatusInterSelect(task) : menu déroulant du status d'intervention ;
//   émet l'événement "task-status-change".
// - createTaskCard(task, options) : carte d'une NC (draggable, clic = sélection,
//   double-clic = modale de détail). Couleur = onglet de la NC ; corps = champs
//   configurés (settings.js) ; symbole si une autre onglet concerne le même msn.
// - createMsnGroupCard(msn, groupTasks, options) : carte groupe contenant les NC
//   d'un même msn, déplaçables ensemble.
// - renderGroupedTaskCards(container, tasks, options) : regroupe les tâches par
//   msn (réglages « regroupement ») et ajoute carte simple ou carte groupe.


const STATUS_INTER_OPTIONS = ["à planifier","planifié", "attente ZAST", "attente AIRBUS"];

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

// Vrai si la NC est assignée à la personne choisie dans les paramètres
// (« Je suis »). Affiché par un liseret sur la carte (classe task-card--mine).
function isAssignedToMe(task) {
    const me = getSettings().currentPerson;
    return Boolean(me) && (task.assignees || []).includes(me);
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
        (task.tone ? " " + task.tone : "") +
        (isAssignedToMe(task) ? " task-card--mine" : "") +
        (options.nested ? " task-card--nested" : "") +
        (isClosed ? " task-card--closed" : "") +
        (isSelected ? " task-card--selected" : "");
    card.dataset.id = task.nc;

    // Ligne du haut : seulement les éléments d'interface (statut, symbole).
    // Tout le texte de la carte vient des champs configurés (settings.js).
    const headerRow = document.createElement("div");
    headerRow.className = "task-card-header-row";

    // Symbole (backlog) : une NC ouverte d'un autre onglet concerne le même msn.
    if (!options.hideStatusSelect) {
        const impacts = otherTabImpact(task);
        if (impacts.length > 0) {
            const symbol = document.createElement("span");
            symbol.className = "task-card-impact";
            symbol.textContent = "⚠";
            symbol.title = impacts
                .map(other => `${other.nc} (${getTab(other.source) ? getTab(other.source).label : other.source})`)
                .join("\n");
            headerRow.appendChild(symbol);
        }
    }

    // Sur le calendrier, le status se modifie désormais uniquement depuis la
    // modale de détail (voir modal.js) : la carte y reste affichée sans
    // sélecteur.
    if (!options.hideStatusSelect) {
        headerRow.appendChild(createStatusInterSelect(task));
    }

    // Corps de la carte : champs cochés dans les paramètres (voir settings.js),
    // pour l'onglet de la NC (backlog) ou pour le planning.
    const rows = options.hideStatusSelect ? planningRows() : backlogRows(task.source);
    const lines = cardLines(task, rows);

    card.appendChild(headerRow);
    // Une ligne de la carte = des champs côte à côte (voir settings.js, cardLines).
    lines.forEach(items => {
        const row = document.createElement("div");
        row.className = "task-card-line";
        items.forEach(item => {
            const field = document.createElement("span");
            field.className = "task-card-comment";
            if (item.bold) field.classList.add("task-card-field--bold");
            field.classList.add(`task-card-field--${item.align}`);

            if (item.editable) {
                // Champ modifiable : saisie directe. La clé "b:ic" ou "c:id" donne
                // le nom de la valeur dans intervention-state2.json (ic, c_id...).
                if (item.legend) field.append(`${item.label} : `);
                const input = document.createElement("input");
                const isDate = item.fieldType === "date";
                input.type = isDate ? "date" : "text";
                input.className = "task-card-input";
                input.value = isDate ? dateInputValue(item.value) : item.value;
                input.draggable = false;
                input.placeholder = item.label;
                input.addEventListener("mousedown", event => event.stopPropagation());
                input.addEventListener("change", () => {
                    input.dispatchEvent(new CustomEvent("task-field-change", {
                        bubbles: true,
                        detail: { nc: task.nc, changes: { [item.key.slice(2)]: input.value.trim() } },
                    }));
                });
                field.appendChild(input);
            } else {
                field.textContent = item.legend ? `${item.label} : ${item.text}` : item.text;
            }
            row.appendChild(field);
        });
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
            // Un clic sur un menu ou un champ de saisie ne doit pas re-rendre la
            // liste (sinon le champ disparaît et perd le focus).
            if (event.target.closest("select, input")) return;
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

// Carte "groupe" : toutes les NC d'un même msn, déplaçables ensemble (drag sur
// l'en-tête du groupe) ou individuellement (drag sur une sous-carte). `options`
// est transmis à chaque sous-carte (ex. hideStatusSelect sur le calendrier).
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

// Regroupe les tâches par msn et les ajoute à `container`. Réglages (settings.js) :
// - enabled : regroupement activé ou non ; sinon chaque NC est une carte simple ;
// - crossTabs : dans le calendrier, possibilité de regrouper des NC d'onglets
//   différents (sinon le regroupement reste dans un même onglet).
// Une NC sans msn n'est jamais regroupée.
function renderGroupedTaskCards(container, tasks, options = {}) {
    const { grouping } = getSettings();
    const groups = new Map();

    tasks.forEach(task => {
        const msnKey = msnJoinKey(task.msn);
        if (!msnKey || !grouping.enabled) {
            groups.set(`nc:${task.source}:${task.nc}`, [task]);
            return;
        }
        // Le backlog n'affiche qu'un onglet à la fois : la clé par onglet ne
        // change rien là-bas, elle ne joue que dans le calendrier.
        const key = grouping.crossTabs ? `msn:${msnKey}` : `msn:${task.source}:${msnKey}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(task);
    });

    groups.forEach(groupTasks => {
        if (groupTasks.length === 1) {
            container.appendChild(createTaskCard(groupTasks[0], options));
        } else {
            container.appendChild(createMsnGroupCard(groupTasks[0].msn, groupTasks, options));
        }
    });
}
