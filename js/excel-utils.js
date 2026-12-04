// Lecture générique de classeurs Excel par lettres de colonnes, et
// conversion des dates Excel.
//
// Fonctions :
// - readRowsByColumns(sheet, columnMap, startRow) : lit une feuille Excel et
//   renvoie des objets à partir de lettres de colonnes.
// - excelDateToISO(value) : convertit une date Excel (nombre ou texte) en "YYYY-MM-DD".

// startRow = 1 : la ligne 0 (en-têtes) est ignorée.
function readRowsByColumns(sheet, columnMap, startRow = 1) {
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 });
    const result = [];

    for (let i = startRow; i < rows.length; i++) {
        const cols = rows[i];
        if (!cols) continue;

        const record = {};
        let hasValue = false;

        for (const [field, letter] of Object.entries(columnMap)) {
            const idx = XLSX.utils.decode_col(letter.toUpperCase());
            const raw = cols[idx];
            record[field] = raw;
            if (raw !== undefined && raw !== null && raw !== "") hasValue = true;
        }

        if (hasValue) result.push(record);
    }

    return result;
}

// Convertit les formats de dates Excel en "YYYY-MM-DD"
function excelDateToISO(value) {
    if (value == null || value === "") return null;

    if (typeof value === "number") {
        const epoch = new Date(Date.UTC(1899, 11, 30));
        const date = new Date(epoch.getTime() + value * 86400000);

        const y = date.getUTCFullYear();
        const m = String(date.getUTCMonth() + 1).padStart(2, "0");
        const d = String(date.getUTCDate()).padStart(2, "0");

        return `${y}-${m}-${d}`;
    }

    let str = String(value).trim();

    // Cellule "date + heure" (ex. "2026-10-14 15:27:00", ou avec un "T") :
    // on ne garde que la partie date, l'heure n'est pas utilisée ici.
    const timeIdx = str.search(/[ T]\d{1,2}:\d{2}/);
    if (timeIdx !== -1) {
        str = str.slice(0, timeIdx).trim();
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;

    let match = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (match) {
        const d = match[1].padStart(2, "0");
        const m = match[2].padStart(2, "0");
        const y = match[3];
        return `${y}-${m}-${d}`;
    }

    match = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
    if (match) {
        const y = match[1];
        const m = match[2].padStart(2, "0");
        const d = match[3].padStart(2, "0");
        return `${y}-${m}-${d}`;
    }

    return null;
}
