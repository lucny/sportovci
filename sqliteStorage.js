// Datová vrstva nad SQLite.
// Tento modul zapouzdřuje SQL dotazy, aby hlavní serverový soubor
// pracoval jen s funkcemi typu create/get/update/delete a neřešil detaily DB API.
const path = require("path");
const fs = require("fs");
const sqlite3 = require("sqlite3").verbose();

// Umístění databázového souboru.
const dataDirectory = path.join(__dirname, "data");
const databasePath = path.join(dataDirectory, "sportovci.db");

// Zajistí existenci data složky před otevřením databáze.
if (!fs.existsSync(dataDirectory)) {
  fs.mkdirSync(dataDirectory, { recursive: true });
}

// Otevření (nebo vytvoření) SQLite databáze.
const db = new sqlite3.Database(databasePath);

/**
 * @typedef {Object} AthleteRecord
 * @property {number} [id]
 * @property {string} first_name
 * @property {string} last_name
 * @property {string} birth_date
 * @property {number|string} weight
 * @property {number|string} height
 * @property {string} country
 * @property {string} sport
 * @property {string} photo
 * @property {string} career
 */

// Pomocná funkce pro SQL příkazy typu INSERT/UPDATE/DELETE.
// Vrací Promise s lastID a počtem změněných řádků.
/**
 * Spustí SQL příkaz bez návratu datasetu (INSERT/UPDATE/DELETE).
 *
 * @param {string} sql SQL příkaz.
 * @param {Array<string|number>} [params=[]] Parametry pro prepared statement.
 * @returns {Promise<{id: number, changes: number}>}
 */
const run = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(error) {
      if (error) {
        reject(error);
        return;
      }

      resolve({ id: this.lastID, changes: this.changes });
    });
  });

// Pomocná funkce pro SQL dotaz vracející právě jeden řádek.
/**
 * Spustí SQL dotaz vracející jeden řádek.
 *
 * @param {string} sql SQL dotaz.
 * @param {Array<string|number>} [params=[]] Parametry pro prepared statement.
 * @returns {Promise<any | undefined>}
 */
const get = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.get(sql, params, (error, row) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(row);
    });
  });

// Pomocná funkce pro SQL dotaz vracející více řádků.
/**
 * Spustí SQL dotaz vracející více řádků.
 *
 * @param {string} sql SQL dotaz.
 * @param {Array<string|number>} [params=[]] Parametry pro prepared statement.
 * @returns {Promise<any[]>}
 */
const all = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.all(sql, params, (error, rows) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(rows);
    });
  });

// Vytvoří tabulku athletes, pokud ještě neexistuje.
// Spouští se při startu serveru.
/**
 * Inicializuje schéma databáze (tabulka athletes).
 *
 * @returns {Promise<void>}
 */
const initializeDatabase = async () => {
  await run(`
    CREATE TABLE IF NOT EXISTS athletes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      birth_date TEXT NOT NULL,
      weight REAL NOT NULL,
      height REAL NOT NULL,
      country TEXT NOT NULL,
      sport TEXT NOT NULL,
      photo TEXT NOT NULL,
      career TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);
};

// Načte seznam sportovců pro tabulkový výpis.
// Vrací jen sloupce potřebné pro přehledovou stránku.
/**
 * Načte všechny sportovce pro výpis v tabulce.
 *
 * @returns {Promise<AthleteRecord[]>}
 */
const getAllAthletes = () =>
  all(`
    SELECT id, first_name, last_name, birth_date, weight, height, country, sport, photo
    FROM athletes
    ORDER BY last_name ASC, first_name ASC
  `);

// Načte detail jednoho sportovce podle ID.
/**
 * Načte sportovce podle ID.
 *
 * @param {number|string} id ID sportovce.
 * @returns {Promise<AthleteRecord | undefined>}
 */
const getAthleteById = (id) => get("SELECT * FROM athletes WHERE id = ?", [id]);

// Vytvoří nový záznam sportovce.
// Parametr athlete je očekáván jako normalizovaný objekt z validační vrstvy.
/**
 * Vytvoří nový záznam sportovce.
 *
 * @param {AthleteRecord} athlete Data sportovce.
 * @returns {Promise<{id: number, changes: number}>}
 */
const createAthlete = (athlete) =>
  run(
    `
      INSERT INTO athletes (
        first_name,
        last_name,
        birth_date,
        weight,
        height,
        country,
        sport,
        photo,
        career,
        updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `,
    [
      athlete.first_name,
      athlete.last_name,
      athlete.birth_date,
      athlete.weight,
      athlete.height,
      athlete.country,
      athlete.sport,
      athlete.photo,
      athlete.career,
    ]
  );

// Upraví existující záznam sportovce podle ID.
// Vrácená hodnota changes signalizuje, zda se nějaký řádek skutečně aktualizoval.
/**
 * Aktualizuje sportovce podle ID.
 *
 * @param {number|string} id ID sportovce.
 * @param {AthleteRecord} athlete Nová data sportovce.
 * @returns {Promise<{id: number, changes: number}>}
 */
const updateAthlete = (id, athlete) =>
  run(
    `
      UPDATE athletes
      SET first_name = ?,
          last_name = ?,
          birth_date = ?,
          weight = ?,
          height = ?,
          country = ?,
          sport = ?,
          photo = ?,
          career = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    [
      athlete.first_name,
      athlete.last_name,
      athlete.birth_date,
      athlete.weight,
      athlete.height,
      athlete.country,
      athlete.sport,
      athlete.photo,
      athlete.career,
      id,
    ]
  );

// Odstraní sportovce podle ID.
/**
 * Smaže sportovce podle ID.
 *
 * @param {number|string} id ID sportovce.
 * @returns {Promise<{id: number, changes: number}>}
 */
const deleteAthlete = (id) => run("DELETE FROM athletes WHERE id = ?", [id]);

// Veřejné API modulu pro použití v serverové vrstvě.
module.exports = {
  initializeDatabase,
  getAllAthletes,
  getAthleteById,
  createAthlete,
  updateAthlete,
  deleteAthlete,
};
