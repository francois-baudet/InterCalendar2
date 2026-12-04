// État partagé de l'application (un seul objet mutable, référencé par tous
// les autres scripts). Utiliser des propriétés (state.tasks = ...) plutôt
// que réassigner `state` lui-même : c'est un `const` partagé globalement
// entre tous les fichiers chargés sur la page (scripts classiques, pas de
// modules ES — voir dashboard.html).
//
// Contenu (pas de fonction) :
// - state : objet partagé (dossiers, données des 3 sources, tâches, mois/semaine
//   affichés, onglets, sélection, glisser-déposer, références DOM).
// - DIRECTORY_KEYS : clés des dossiers à connecter.
// - CONTOUR_EXPORT_COLUMNS : lettres des colonnes lues dans le planning.

const state = {
    directoryHandles: {
        contourExportPlanning: null,
        dashboardData: null,
    },

    sourceRecords: {},          // { [tabId]: { [nc]: { nc, msn, status_nc, date_reception, equipement, description, commentaire, raw } } } (voir importBacklogTabs dans sources.js)
    jsonKeys: {},               // { [tabId]: [colonnes du JSON] }, relevées à l'import
    contourExportPlanning: {},  // { [msn]: [ { msn_planning, poste_planning, poste_start, poste_end }, ... ] }
    interventionState: {},      // { [nc]: { ic, poste_ic, heure_inter, status_inter, plannedDate, lastModified } }

    tasks: [],                  // Fusion en mémoire des 3 structures ci-dessus (reconstruite via buildTasks())

    currentMonth: new Date().getMonth(), // 0 = janvier
    currentYear: new Date().getFullYear(),

    calendarView: "month",  // "month" | "week"
    currentWeekStart: null, // Date (lundi 00:00) de la semaine affichée en vue semaine, initialisée à la volée

    backlogView: "toPlan",  // "toPlan" | "overdue"
    backlogSource: "sep",   // id de l'onglet du backlog affiché (voir settings.js, getTabs)
    selectedTaskNc: null,   // nc de la carte sélectionnée (onglet "à planifier"), pour la mise en évidence calendrier

    draggedPayload: null, // { type: "nc", nc } ou { type: "msn", msn, ncs: [...] }

    // Références DOM peuplées par main.js au chargement de la page
    backlogElement: null,
    statusLabel: null,
    refreshButton: null,
};

const DIRECTORY_KEYS = ["contourExportPlanning", "dashboardData"];

// Colonnes des fichiers sources (voir inputs.xlsx), adressées par lettre de colonne
const CONTOUR_EXPORT_COLUMNS = {
    msn_planning: "c",
    poste_planning: "h",
    poste_start: "j",
    poste_end: "l",
};
