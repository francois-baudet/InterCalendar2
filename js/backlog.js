// Kanban (colonne gauche), 2 onglets :
// - "toPlan" : NC ouvertes, pas encore planifiées.
// - "overdue" : NC ouvertes, planifiées à une date déjà passée (auraient dû
//   être traitées mais n'ont jamais été clôturées côté Excel).
//
// Fonctions :
// - renderBacklog() : vide puis remplit la colonne gauche avec les NC ouvertes
//   de l'onglet actif ("à planifier" ou "passées, toujours ouvertes"), groupées par msn.


// Note : le drop sur state.backlogElement (dé-planification) est câblé une
// seule fois par main.js, pas ici — l'élément persiste entre les rendus,
// contrairement aux cellules du calendrier qui sont recréées à chaque appel.
function renderBacklog() {
    state.backlogElement.innerHTML = "";

    const today = new Date().toISOString().slice(0, 10);
    const isOverdueView = state.backlogView === "overdue";

    const tasks = state.tasks.filter(task => {
        if (task.source !== state.backlogSource) return false;
        if (!passesFilters(task)) return false;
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
