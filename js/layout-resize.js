// Poignée de redimensionnement entre la colonne backlog (gauche) et le
// calendrier (droite). Glisser la poignée change la largeur de la colonne
// backlog ; la largeur est mémorisée dans localStorage.
//
// Fonctions :
// - clampBacklogWidth(px) : borne la largeur entre un minimum et ce qu'il reste
//   pour le calendrier.
// - applyBacklogWidth(px) : applique la largeur à la colonne backlog.
// - wirePanelResizer() : câble la poignée (pointeur) et restaure la largeur mémorisée.

const BACKLOG_WIDTH_KEY = "dashboard:backlogWidth";
const MIN_BACKLOG_WIDTH = 220; // px
const MIN_CALENDAR_WIDTH = 320; // px

let backlogWidth = null; // px, null = largeur par défaut de la feuille de style

function clampBacklogWidth(px) {
    const layout = document.querySelector(".layout");
    const resizer = document.getElementById("panel-resizer");
    // Marge = padding + gaps du .layout (environ 1rem de chaque côté et de chaque
    // côté de la poignée), approximée large pour ne jamais déborder.
    const reserved = (resizer ? resizer.offsetWidth : 8) + 64;
    const max = Math.max(MIN_BACKLOG_WIDTH, layout.clientWidth - MIN_CALENDAR_WIDTH - reserved);
    return Math.round(Math.min(Math.max(px, MIN_BACKLOG_WIDTH), max));
}

function applyBacklogWidth(px) {
    backlogWidth = clampBacklogWidth(px);
    document.querySelector(".panel--backlog").style.flex = `0 0 ${backlogWidth}px`;
}

function wirePanelResizer() {
    const resizer = document.getElementById("panel-resizer");
    const backlog = document.querySelector(".panel--backlog");
    if (!resizer || !backlog) return;

    const saved = Number(localStorage.getItem(BACKLOG_WIDTH_KEY));
    if (saved > 0) applyBacklogWidth(saved);

    resizer.addEventListener("pointerdown", event => {
        event.preventDefault();
        const startX = event.clientX;
        const startWidth = backlog.getBoundingClientRect().width;

        resizer.setPointerCapture(event.pointerId);
        resizer.classList.add("panel-resizer--active");
        document.body.classList.add("is-resizing");

        const onMove = moveEvent => applyBacklogWidth(startWidth + moveEvent.clientX - startX);

        const onUp = () => {
            resizer.removeEventListener("pointermove", onMove);
            resizer.removeEventListener("pointerup", onUp);
            resizer.removeEventListener("pointercancel", onUp);
            resizer.classList.remove("panel-resizer--active");
            document.body.classList.remove("is-resizing");
            if (backlogWidth !== null) localStorage.setItem(BACKLOG_WIDTH_KEY, String(backlogWidth));
        };

        resizer.addEventListener("pointermove", onMove);
        resizer.addEventListener("pointerup", onUp);
        resizer.addEventListener("pointercancel", onUp);
    });

    // Fenêtre redimensionnée : on rebride la largeur mémorisée.
    window.addEventListener("resize", () => {
        if (backlogWidth !== null) applyBacklogWidth(backlogWidth);
    });
}

document.addEventListener("DOMContentLoaded", wirePanelResizer);
