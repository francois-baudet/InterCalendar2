// Kanban (colonne gauche) : un onglet par source (paramètres → Sources du
// backlog, chacun avec sa couleur), puis 2 vues :
// - "toPlan" : NC ouvertes, pas encore planifiées.
// - "overdue" : NC ouvertes, planifiées à une date déjà passée (auraient dû
//   être traitées mais n'ont jamais été clôturées côté Excel).
//
// Fonctions :
// - renderSourceTabs() : affiche les onglets sources, dans l'ordre des paramètres.
// - renderBacklog() : vide puis remplit la colonne gauche avec les NC ouvertes
//   de l'onglet source et de la vue actives, groupées par msn.
// - otherTabImpact(task) : NC ouvertes d'un autre onglet qui concernent le même
//   msn (symbole affiché sur la carte, voir cards.js).


// Onglets sources : recréés à chaque rendu, à partir des paramètres.
function renderSourceTabs() {
    const container = document.getElementById("source-tabs");
    const tabs = getTabs();

    if (!tabs.some(tab => tab.id === state.backlogSource)) {
        state.backlogSource = tabs.length > 0 ? tabs[0].id : null;
    }

    container.innerHTML = "";
    tabs.forEach(tab => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `tab source-tab tone-${tab.color}` + (tab.id === state.backlogSource ? " active" : "");
        button.textContent = tab.label;
        button.addEventListener("click", () => {
            state.backlogSource = tab.id;
            renderBacklog();
        });
        container.appendChild(button);
    });
}

// NC ouvertes d'un autre onglet dont le msn est le même. Vide si le msn est
// inconnu ou si le symbole est désactivé dans les paramètres.
function otherTabImpact(task) {
    if (!task.msn || !getSettings().grouping.otherTabSymbol) return [];
    const key = msnJoinKey(task.msn);
    return state.tasks.filter(other =>
        other.source !== task.source &&
        msnJoinKey(other.msn) === key &&
        other.status_nc.toLowerCase() === "ouvert"
    );
}

// Note : le drop sur state.backlogElement (dé-planification) est câblé une
// seule fois par main.js, pas ici — l'élément persiste entre les rendus,
// contrairement aux cellules du calendrier qui sont recréées à chaque appel.
function renderBacklog() {
    renderSourceTabs();
    state.backlogElement.innerHTML = "";

    const today = new Date().toISOString().slice(0, 10);
    const isOverdueView = state.backlogView === "overdue";

    const tasks = state.tasks.filter(task => {
        if (task.source !== state.backlogSource) return false;
        if (task.status_nc.toLowerCase() !== "ouvert") return false;
        return isOverdueView
            ? Boolean(task.plannedDate) && task.plannedDate < today
            : !task.plannedDate;
    });

    if (tasks.length === 0) {
        const emptyMsg = document.createElement("div");
        emptyMsg.style.fontSize = "0.8rem";
        emptyMsg.style.color = "#6b7280";
        emptyMsg.textContent = isOverdueView
            ? "Aucune intervention passée encore ouverte."
            : "Aucune intervention à planifier.";
        state.backlogElement.appendChild(emptyMsg);
        return;
    }

    // Sélectionnable (surbrillance + mise en évidence calendrier) uniquement
    // dans l'onglet "à planifier" — voir cards.js.
    renderGroupedTaskCards(state.backlogElement, tasks, { selectable: !isOverdueView });
}
