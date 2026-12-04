// Sélecteur de créneau horaire, affiché au drop d'une tâche sur un jour du
// calendrier (voir calendar.js). askTimeSlot() renvoie une Promise qui se
// résout avec le créneau choisi, ou null si l'utilisateur annule.
//
// Fonctions :
// - closeWith(value) : ferme la modale et renvoie le créneau choisi (ou null).
// - askTimeSlot() : ouvre la modale, renvoie une Promise résolue avec le créneau.
// - wireTimeSlotModal() : câble les boutons, le champ libre et l'annulation.

let resolvePromise = null;

function closeWith(value) {
    document.getElementById("timeslot-modal").hidden = true;
    if (resolvePromise) {
        resolvePromise(value);
        resolvePromise = null;
    }
}

function askTimeSlot() {
    const overlay = document.getElementById("timeslot-modal");
    const customInput = document.getElementById("timeslot-custom-input");
    customInput.value = "";
    overlay.hidden = false;
    customInput.focus();

    return new Promise(resolve => {
        resolvePromise = resolve;
    });
}

// Câblage des boutons/champ (appelé une seule fois par main.js au chargement).
function wireTimeSlotModal() {
    document.querySelectorAll(".timeslot-option").forEach(button => {
        button.addEventListener("click", () => closeWith(button.dataset.value));
    });

    const customInput = document.getElementById("timeslot-custom-input");
    const confirmCustom = () => closeWith(customInput.value.trim() || null);

    document.getElementById("timeslot-custom-confirm").addEventListener("click", confirmCustom);
    customInput.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            event.preventDefault();
            confirmCustom();
        }
    });

    document.getElementById("timeslot-cancel").addEventListener("click", () => closeWith(null));
    document.getElementById("timeslot-modal").addEventListener("click", event => {
        if (event.target.id === "timeslot-modal") closeWith(null);
    });
}
