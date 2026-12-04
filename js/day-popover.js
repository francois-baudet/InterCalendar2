// Popover au survol d'un jour du calendrier (et de ses cartes) : résumé
// rapide des interventions planifiées ce jour-là (nc, msn, ic, poste), sans
// ouvrir la modale complète d'une seule NC (voir modal.js).
//
// mouseenter/mouseleave ne bubblent pas : survoler une carte à l'intérieur
// de la case (sans quitter la case) ne redéclenche ni mouseenter ni
// mouseleave sur la case elle-même — un seul écouteur sur la case (posé par
// calendar.js) suffit donc à couvrir aussi le survol de ses cartes.
//
// Fonctions :
// - getDayPopoverElement() : crée (une fois) l'élément HTML du popover.
// - buildDayPopoverContent(dateStr) : tableau NC/MSN/IC/Poste des interventions du jour.
// - showDayPopover(dayCell, dateStr) : affiche le popover près de la case jour.
// - hideDayPopover() : le masque, après un court délai anti-clignotement.

let dayPopoverEl = null;
let dayPopoverHideTimer = null;

function getDayPopoverElement() {
    if (!dayPopoverEl) {
        dayPopoverEl = document.createElement("div");
        dayPopoverEl.className = "day-popover";
        dayPopoverEl.hidden = true;
        document.body.appendChild(dayPopoverEl);
    }
    return dayPopoverEl;
}

function buildDayPopoverContent(dateStr) {
    const dayTasks = state.tasks.filter(task => task.plannedDate === dateStr);
    if (dayTasks.length === 0) return "";

    const rows = dayTasks.map(task => `
        <tr>
            <td>${escapeHtml(task.nc)}</td>
            <td>${escapeHtml(task.msn || "—")}</td>
            <td>${escapeHtml(task.ic || "—")}</td>
            <td>${escapeHtml(task.poste_ic || "—")}</td>
        </tr>
    `).join("");

    const dateLabel = new Date(`${dateStr}T00:00:00`).toLocaleDateString("fr-FR", {
        weekday: "long", day: "numeric", month: "long",
    });

    return `
        <div class="day-popover-title">${escapeHtml(dateLabel)}</div>
        <table class="day-popover-table">
            <thead><tr><th>NC</th><th>MSN</th><th>IC</th><th>Poste</th></tr></thead>
            <tbody>${rows}</tbody>
        </table>
    `;
}

function showDayPopover(dayCell, dateStr) {
    clearTimeout(dayPopoverHideTimer);

    const content = buildDayPopoverContent(dateStr);
    if (!content) return; // rien de planifié ce jour-là : pas de popover

    const popover = getDayPopoverElement();
    popover.innerHTML = content;
    popover.hidden = false;

    const rect = dayCell.getBoundingClientRect();
    const popoverRect = popover.getBoundingClientRect();

    let left = Math.min(rect.left, window.innerWidth - popoverRect.width - 8);
    left = Math.max(8, left);

    let top = rect.bottom + 6;
    if (top + popoverRect.height > window.innerHeight) {
        top = rect.top - popoverRect.height - 6;
    }

    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
}

function hideDayPopover() {
    // Petit délai pour éviter tout clignotement en passant d'une carte à
    // une autre à l'intérieur de la même case.
    dayPopoverHideTimer = setTimeout(() => {
        if (dayPopoverEl) dayPopoverEl.hidden = true;
    }, 80);
}
