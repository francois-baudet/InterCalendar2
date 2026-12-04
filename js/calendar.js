// Calendrier (colonne droite : interventions planifiées).
//
// Fonctions :
// - renderCalendarView(onDrop) : point d'entrée, choisit la vue mois ou semaine.
// - renderMonthView(year, month, onDrop, alertDates) : dessine la grille du mois
//   (jours du mois précédent/suivant compris).
// - mondayOf(date) : renvoie le lundi 00:00 de la semaine d'une date.
// - shiftWeek(days) : décale la semaine affichée de `days` jours.
// - formatWeekLabel(start, end) : texte "Semaine du ... au ...".
// - renderWeekView(onDrop, alertDates) : dessine les 7 jours de la semaine affichée.
// - getAlertHighlightDates() : jours où le msn de la carte sélectionnée est en
//   poste Painting/Waiting (à surligner).
// - appendDayCell(...) : crée une case jour (survol, drop, cartes, badge msn).
// - renderTasksInDay(dayCell, dateStr) : affiche les cartes planifiées ce jour
//   et le badge du nombre de msn.
// - formatDate(year, month, day) : formate en "YYYY-MM-DD".


// `onDrop(payload, dateStr)` est fourni par main.js : il applique le
// changement (applyPlannedDate) puis rafraîchit l'affichage. Le calendrier ne
// connaît pas la logique de sauvegarde, seulement comment déclencher un drop.
//
// Point d'entrée unique, appelé partout ailleurs (main.js, ui.js) : bascule
// entre vue mois et vue semaine selon state.calendarView, pour que la
// navigation prev/next et le chargement des sources n'aient pas à connaître
// les deux implémentations.
function renderCalendarView(onDrop) {
    const alertDates = getAlertHighlightDates();
    const grid = document.getElementById("calendar-grid");
    grid.classList.toggle("calendar-grid--week", state.calendarView === "week");

    if (state.calendarView === "week") {
        renderWeekView(onDrop, alertDates);
    } else {
        renderMonthView(state.currentYear, state.currentMonth, onDrop, alertDates);
    }
}

function renderMonthView(year, month, onDrop, alertDates) {
    const monthLabel = document.getElementById("month-label");
    const grid = document.getElementById("calendar-grid");
    grid.innerHTML = "";

    const monthNames = [
        "Janvier", "Février", "Mars", "Avril", "Mai", "Juin",
        "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"
    ];

    monthLabel.textContent = `${monthNames[month]} ${year}`;

    const firstDay = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();

    let startingDay = firstDay.getDay();
    startingDay = (startingDay + 6) % 7; // 0 = lundi

    // Jours de fin du mois précédent, pour afficher une 1ère semaine complète
    // (jours réels et fonctionnels, pas des cases vides) — grisés via
    // day--outside.
    for (let i = startingDay; i > 0; i--) {
        const day = prevMonthDays - i + 1;
        const cellMonth = month === 0 ? 11 : month - 1;
        const cellYear = month === 0 ? year - 1 : year;
        appendDayCell(grid, cellYear, cellMonth, day, onDrop, true, alertDates);
    }

    for (let day = 1; day <= daysInMonth; day++) {
        appendDayCell(grid, year, month, day, onDrop, false, alertDates);
    }

    // Jours de début du mois suivant, pour compléter la dernière semaine.
    const totalCells = startingDay + daysInMonth;
    const trailingDays = (7 - (totalCells % 7)) % 7;
    for (let day = 1; day <= trailingDays; day++) {
        const cellMonth = month === 11 ? 0 : month + 1;
        const cellYear = month === 11 ? year + 1 : year;
        appendDayCell(grid, cellYear, cellMonth, day, onDrop, true, alertDates);
    }
}

function mondayOf(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    const offset = (d.getDay() + 6) % 7; // 0 = lundi
    d.setDate(d.getDate() - offset);
    return d;
}

// Décale la semaine affichée (vue semaine) de `days` jours (±7 pour
// précédent/suivant). Initialise sur la semaine courante si jamais affichée.
function shiftWeek(days) {
    if (!state.currentWeekStart) state.currentWeekStart = mondayOf(new Date());
    const d = new Date(state.currentWeekStart);
    d.setDate(d.getDate() + days);
    state.currentWeekStart = d;
}

function formatWeekLabel(start, end) {
    const opts = { day: "numeric", month: "long" };
    const startStr = start.toLocaleDateString("fr-FR", opts);
    const endStr = end.toLocaleDateString("fr-FR", { ...opts, year: "numeric" });
    return `Semaine du ${startStr} au ${endStr}`;
}

// Vue semaine : les 7 jours de la semaine affichée (state.currentWeekStart,
// un lundi), en cases pleine hauteur (voir .calendar-grid--week) pour montrer
// plus de cartes par jour. Réutilise appendDayCell (mêmes cartes, même drop,
// même badge msn que la vue mois) — aucun jour "outside" ici, tous les 7
// jours appartiennent à la semaine affichée.
function renderWeekView(onDrop, alertDates) {
    if (!state.currentWeekStart) state.currentWeekStart = mondayOf(new Date());

    const monthLabel = document.getElementById("month-label");
    const grid = document.getElementById("calendar-grid");
    grid.innerHTML = "";

    const start = state.currentWeekStart;
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    monthLabel.textContent = formatWeekLabel(start, end);

    for (let i = 0; i < 7; i++) {
        const d = new Date(start);
        d.setDate(d.getDate() + i);
        appendDayCell(grid, d.getFullYear(), d.getMonth(), d.getDate(), onDrop, false, alertDates);
    }
}

// Jours (YYYY-MM-DD) où le msn de la carte sélectionnée (onglet "à
// planifier", voir cards.js/main.js) est sur un poste "Painting"/"Waiting"
// d'après son planning — mis en évidence en rouge clair sur le calendrier.
function getAlertHighlightDates() {
    const dates = new Set();
    if (!state.selectedTaskNc) return dates;

    const task = state.tasks.find(t => t.nc === state.selectedTaskNc);
    if (!task) return dates;

    const today = new Date().toISOString().slice(0, 10);

    (task.planningRows || []).forEach(row => {
        if (!row.poste_start || !isAlertPoste(row.poste_planning)) return;

        const end = row.poste_end || today;
        const cursor = new Date(`${row.poste_start}T00:00:00`);
        const endDate = new Date(`${end}T00:00:00`);
        while (cursor <= endDate) {
            dates.add(cursor.toISOString().slice(0, 10));
            cursor.setDate(cursor.getDate() + 1);
        }
    });

    return dates;
}

// `outside` : jour appartenant au mois précédent/suivant, affiché pour
// compléter une semaine mais visuellement atténué (day--outside). Reste
// pleinement fonctionnel (tâches affichées, drop actif) — voir §5 du cahier
// des charges.
function appendDayCell(grid, year, month, day, onDrop, outside, alertDates) {
    const cell = document.createElement("div");
    const dayOfWeek = new Date(year, month, day).getDay(); // 0 = dimanche, 6 = samedi
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const dateStr = formatDate(year, month, day);
    const isAlertHighlighted = alertDates.has(dateStr);
    const now = new Date();
    const isToday = dateStr === formatDate(now.getFullYear(), now.getMonth(), now.getDate());

    cell.className = "day" +
        (isToday ? " day--today" : "") +
        (outside ? " day--outside" : "") +
        (isWeekend ? " day--weekend" : "") +
        (isAlertHighlighted ? " day--alert-highlight" : "");

    cell.dataset.date = dateStr;

    const number = document.createElement("div");
    number.className = "day-number";
    number.textContent = day.toString();

    const content = document.createElement("div");
    content.className = "day-content";

    cell.appendChild(number);
    cell.appendChild(content);

    // Popover de résumé (nc/msn/ic/poste) au survol du jour — voir
    // day-popover.js. Couvre aussi le survol des cartes à l'intérieur : voir
    // le commentaire en tête de ce fichier. Désactivé en vue semaine (les
    // cases y sont déjà assez grandes pour tout voir directement).
    cell.addEventListener("mouseenter", () => {
        if (state.calendarView === "week") return;
        showDayPopover(cell, dateStr);
    });
    cell.addEventListener("mouseleave", hideDayPopover);

    cell.addEventListener("dragover", handleDragOver);
    cell.addEventListener("drop", async event => {
        event.preventDefault();
        const payload = getDragPayload(event);
        if (!payload) return;

        // Un drop sur un jour demande de choisir un créneau horaire
        // avant de planifier ; annuler (croix, fond, champ vide) n'
        // applique aucun changement.
        const heureInter = await askTimeSlot();
        if (heureInter === null) return;

        onDrop(payload, dateStr, heureInter);
    });

    grid.appendChild(cell);

    renderTasksInDay(cell, dateStr);
}

function renderTasksInDay(dayCell, dateStr) {
    const content = dayCell.querySelector(".day-content");
    content.innerHTML = "";

    const existingBadge = dayCell.querySelector(".day-msn-badge");
    if (existingBadge) existingBadge.remove();

    const dayTasks = state.tasks.filter(task => task.plannedDate === dateStr && passesFilters(task));

    // Regroupées par msn, comme dans le backlog.
    renderGroupedTaskCards(content, dayTasks, { hideStatusSelect: true });

    // Nombre de msn distincts planifiés ce jour-là, affiché en haut à droite
    // de la case.
    const msnCount = new Set(dayTasks.map(task => task.msn).filter(Boolean)).size;
    if (msnCount > 0) {
        const badge = document.createElement("div");
        badge.className = "day-msn-badge";
        badge.textContent = msnCount;
        badge.title = `${msnCount} msn planifié(s) ce jour`;
        dayCell.appendChild(badge);
    }
}

function formatDate(year, month, day) {
    const m = String(month + 1).padStart(2, "0");
    const d = String(day).padStart(2, "0");
    return `${year}-${m}-${d}`;
}
