// Configuration des dossiers réseau utilisés par le dashboard.
//
// IMPORTANT : le navigateur ne peut jamais ouvrir un dossier/fichier à partir
// d'une simple chaîne de chemin (sandbox de sécurité de la File System Access
// API). "expectedPath" ci-dessous n'est donc qu'une AIDE AFFICHÉE À L'ÉCRAN
// pour guider l'utilisateur vers le bon dossier lors du sélecteur natif — ce
// n'est pas utilisé pour ouvrir quoi que ce soit automatiquement.
//
// Le dashboard utilise 2 dossiers : "contourExportPlanning" (source xlsx en
// LECTURE SEULE, réimportée dans son JSON) et "dashboardData", seul dossier où
// il écrit (intervention-state2.json, contour-export-planning.json). Le JSON
// Open NC est généré par Excel à chaque sauvegarde dans "dashboardData" : il
// est simplement relu, sans dossier source dédié.
//
// Contenu (pas de fonction) :
// - DIRECTORIES : les 2 dossiers réseau (planning contour-export, données du
//   dashboard) avec libellé, chemin d'aide et noms de fichiers.
// - OPEN_NC_JSON : nom du JSON des NC généré par Excel.

const DIRECTORIES = {
    contourExportPlanning: {
        label: "Contour export planning",
        expectedPath: "S:/Colomiers/ZAST/SAFRAN PASSENGER INNOVATIONS/03_Airbus/04_Support FAL/07_Planning Avions/",
        // Le nom complet varie (une date est ajoutée à chaque export), mais
        // ce début de nom reste invariable et le dossier ne contient que ce 
        // fichier : on prend le premier fichier dont le nom commence ainsi
        // (voir getFileHandleByPrefix dans fs-files.js).
        xlsxPrefix: "contour-export-Export-planning-for-Suppliers",
        json: "contour-export-planning.json",
    },
    dashboardData: {
        label: "Données du dashboard (dossier dédié)",
        expectedPath: "\\\\SREUVLR230.ONE.AD\\S007\\Colomiers\\ZAST\\Organisation ZAST\\test_francois\\app\\json",
        interventionStateJson: "intervention-state2.json",
    },
};

// JSON des NC, généré par Excel à chaque sauvegarde et lu depuis le dossier
// "dashboardData" (ce n'est pas un dossier à connecter).
const OPEN_NC_JSON = "open-nc-synthesis-new.json";

// Export Zaes (historique des interventions ZAES), lu depuis le même dossier
// "dashboardData". Optionnel : s'il est absent, l'onglet Zaes reste vide.
const ZAES_JSON = "Zaes.json";
