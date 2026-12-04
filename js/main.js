// Point d'entrée : câblage du DOM, des dossiers réseau et du drag & drop.
// Modèle de données : voir ../../doc/CAHIER_DES_CHARGES.md
//
// Fonctions et écouteurs :
// - refreshView() : reconstruit les tâches puis redessine backlog et calendrier.
// - onDrop(payload, plannedDate, heureInter) : applique un drop, sauvegarde,
//   rafraîchit.
// - écouteur "task-status-change" : sauvegarde le status ; autre que "planifié"
//   = dé-planifie.
// - écouteur "task-field-change" : sauvegarde un champ édité dans la modale.
// - écouteur "task-card-select" : mémorise la carte sélectionnée et redessine.
// - écouteur DOMContentLoaded : câble boutons, onglets, navigation, modales,
//   drop sur le backlog, puis reconnecte les dossiers et charge les sources.


function refreshView() {
    buildTasks();
    renderBacklog();
    renderCalendarView(onDrop);
}

// Applique le drop (NC seule ou groupe msn) puis rafraîchit tout l'affichage.
// applyPlannedDate met aussi status_inter à "planifié"/"à planifier" et, si
// fourni (choisi via timeslot-modal.js lors d'un drop sur un jour), heure_inter.
async function onDrop(payload, plannedDate, heureInter) {
    try {
        await applyPlannedDate(payload, plannedDate, heureInter);
        refreshView();
    } catch (err) {
        console.error(err);
        setStatus(`Erreur d'enregistrement : ${err.message}`);
    }
}

// Changement du menu déroulant status_inter (carte ou modale, voir cards.js
// / modal.js) : événement délégué une seule fois plutôt qu'un callback filé
// à travers backlog.js/calendar.js/ui.js. Choisir un status autre que
// "planifié" dé-planifie la tâche (elle redevient une simple NC à planifier).
document.addEventListener("task-status-change", async event => {
    const { nc, status_inter } = event.detail;
    const changes = { status_inter };
    if (status_inter !== "planifié") {
        changes.plannedDate = null;
        changes.heure_inter = "";
    }

    try {
        await saveInterventionEntry(nc, changes);
        refreshView();
    } catch (err) {
        console.error(err);
        setStatus(`Erreur d'enregistrement : ${err.message}`);
    }
});

// Modification d'un champ texte éditable dans la modale (ic, poste_ic...).
document.addEventListener("task-field-change", async event => {
    const { nc, changes } = event.detail;
    try {
        await saveInterventionEntry(nc, changes);
        refreshView();
    } catch (err) {
        console.error(err);
        setStatus(`Erreur d'enregistrement : ${err.message}`);
    }
});

// Sélection d'une carte dans l'onglet "à planifier" (voir cards.js) :
// surbrillance de la carte + mise en évidence sur le calendrier des jours où
// son msn est en poste "Painting"/"Waiting" (voir calendar.js).
document.addEventListener("task-card-select", event => {
    state.selectedTaskNc = event.detail.nc;
    renderBacklog();
    renderCalendarView(onDrop);
});

document.addEventListener("DOMContentLoaded", async () => {
    state.backlogElement = document.getElementById("backlog");
    state.statusLabel = document.getElementById("status-label");
    state.refreshButton = document.getElementById("refresh-sources");

    wireTimeSlotModal();
    wireSettingsModal();

    // Paramètres modifiés : si un nom de fichier source a changé, on relit les
    // sources ; sinon on redessine seulement (cartes, filtres, regroupement).
    document.addEventListener("settings-changed", async event => {
        if (event.detail.sourcesChanged && !state.refreshButton.disabled) {
            await loadAllSources();
        } else {
            refreshView();
        }
    });

    // Fermeture de la modale de détail (voir modal.js) : bouton, clic sur le
    // fond, ou touche Échap.
    document.getElementById("modal-close").addEventListener("click", closeTaskModal);
    document.getElementById("task-modal").addEventListener("click", event => {
        if (event.target.id === "task-modal") closeTaskModal();
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape") closeTaskModal();
    });

    // Drop sur la colonne backlog -> dé-planifie la tâche (ou le groupe).
    // Câblé une seule fois : state.backlogElement persiste entre les rendus.
    state.backlogElement.addEventListener("dragover", event => event.preventDefault());
    state.backlogElement.addEventListener("drop", event => {
        event.preventDefault();
        const payload = getDragPayload(event);
        if (payload) onDrop(payload, null);
    });

    // Le sens de prev/next dépend de la vue active (mois ou semaine).
    document.getElementById("prev-month").addEventListener("click", () => {
        if (state.calendarView === "week") {
            shiftWeek(-7);
        } else if (state.currentMonth === 0) {
            state.currentMonth = 11;
            state.currentYear--;
        } else {
            state.currentMonth--;
        }
        renderCalendarView(onDrop);
    });

    document.getElementById("next-month").addEventListener("click", () => {
        if (state.calendarView === "week") {
            shiftWeek(7);
        } else if (state.currentMonth === 11) {
            state.currentMonth = 0;
            state.currentYear++;
        } else {
            state.currentMonth++;
        }
        renderCalendarView(onDrop);
    });

    // Onglets de vue du calendrier (mois / semaine, voir calendar.js).
    document.querySelectorAll(".calendar-tab").forEach(tab => {
        tab.addEventListener("click", () => {
            state.calendarView = tab.dataset.view;
            document.querySelectorAll(".calendar-tab").forEach(t => {
                t.classList.toggle("active", t === tab);
            });
            renderCalendarView(onDrop);
        });
    });

    // Onglets source de la colonne gauche : fichier Open NC actuel ou Zaes.json
    // (voir backlog.js et sources.js).
    document.querySelectorAll(".source-tab").forEach(tab => {
        tab.addEventListener("click", () => {
            state.backlogSource = tab.dataset.source;
            document.querySelectorAll(".source-tab").forEach(t => {
                t.classList.toggle("active", t === tab);
            });
            renderBacklog();
        });
    });

    // Onglets de la colonne gauche (à planifier / passées mais toujours
    // ouvertes, voir backlog.js).
    document.querySelectorAll(".backlog-tab").forEach(tab => {
        tab.addEventListener("click", () => {
            state.backlogView = tab.dataset.view;
            document.querySelectorAll(".backlog-tab").forEach(t => {
                t.classList.toggle("active", t === tab);
            });
            renderBacklog();
        });
    });

    document.getElementById("connect-folder").addEventListener("click", async () => {
        try {
            await connectAllDirectories(config => {
                setStatus(`Sélectionnez le dossier "${config.label}" (${config.expectedPath})...`);
            });
            await loadAllSources();
        } catch (err) {
            if (err.name !== "AbortError") {
                console.error(err);
                setStatus(`Erreur de connexion : ${err.message}`);
            }
        }
    });

    state.refreshButton.addEventListener("click", () => refreshAllSources());

    // Efface les dossiers mémorisés (IndexedDB) en cas de problème d'accès :
    // il faut alors les reconnecter avec « Connecter les dossiers réseau ».
    document.getElementById("forget-folders").addEventListener("click", async () => {
        if (!confirm("Oublier les dossiers connectés ? Il faudra les sélectionner à nouveau.")) return;
        try {
            await idbClearAll();
            state.directoryHandles = { contourExportPlanning: null, dashboardData: null };
            state.refreshButton.disabled = true;
            renderFolderHints();
            setStatus("Dossiers oubliés. Cliquez sur « Connecter les dossiers réseau ».");
        } catch (err) {
            console.error(err);
            setStatus(`Erreur : ${err.message}`);
        }
    });

    renderBacklog();
    renderCalendarView(onDrop);

    const restored = await tryRestoreAllDirectories();
    if (restored) {
        await loadAllSources();
    } else {
        renderFolderHints();
        setStatus("Non connecté. Cliquez sur \"Connecter les dossiers réseau\" pour démarrer.");
    }
});
