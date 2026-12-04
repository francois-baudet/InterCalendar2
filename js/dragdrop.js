// Sérialisation du payload glissé (une NC seule, ou un groupe de NC d'un
// même msn) et application de la modification correspondante. Ne fait aucun
// rendu : c'est à l'appelant (main.js) de rafraîchir la vue après l'appel.
//
// Fonctions :
// - setDragPayload(event, payload) : mémorise ce qui est glissé (NC ou groupe msn).
// - getDragPayload(event) : relit ce qui est glissé lors du drop.
// - handleDragOver(event) : autorise le drop sur une zone.
// - applyPlannedDate(payload, plannedDate, heureInter) : planifie ou dé-planifie
//   la NC (ou le groupe) en mettant à jour date, status et heure.


// draggedPayload sert de secours pour les navigateurs où
// dataTransfer.getData() n'est pas fiable pendant dragover.
function setDragPayload(event, payload) {
    state.draggedPayload = payload;
    event.dataTransfer.setData("text/plain", JSON.stringify(payload));
}

function getDragPayload(event) {
    const raw = event.dataTransfer.getData("text/plain");
    if (raw) {
        try {
            return JSON.parse(raw);
        } catch (err) {
            // ignore, on retombe sur state.draggedPayload ci-dessous
        }
    }
    return state.draggedPayload;
}

function handleDragOver(event) {
    event.preventDefault();
}

// Applique une nouvelle plannedDate (ou null pour dé-planifier) à une NC
// seule ou à toutes les NC d'un groupe msn. Traité séquentiellement (pas en
// parallèle) : chaque saveInterventionEntry relit le fichier avant d'écrire,
// un Promise.all ferait lire plusieurs entrées la même version périmée.
//
// Un drop sur un jour du calendrier vaut planification (status_inter passe à
// "planifié", heure_inter prend le créneau choisi via timeslot-modal.js — y
// compris en déplaçant une carte d'un jour à un autre, ce qui redemande un
// créneau). Un drop de retour sur le backlog vaut dé-planification
// (status_inter repasse à "à planifier", heure_inter est remise à zéro —
// voir aussi main.js, qui fait le même lien depuis le sélecteur de status).
async function applyPlannedDate(payload, plannedDate, heureInter) {
    const changes = {
        plannedDate,
        status_inter: plannedDate ? "planifié" : "à planifier",
        heure_inter: plannedDate ? heureInter : "",
    };

    if (payload.type === "msn") {
        for (const nc of payload.ncs) {
            await saveInterventionEntry(nc, changes);
        }
    } else {
        await saveInterventionEntry(payload.nc, changes);
    }
}
