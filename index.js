// Hlavní server aplikace (Express + EJS), který řeší:
// - zobrazení seznamu, detailu a formulářů
// - zpracování CRUD akcí nad sportovci
// - upload fotografií do složky public/photos
// - validaci vstupních dat a předávání dat do šablon
const express = require("express");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const storage = require("./sqliteStorage");

// Inicializace Express aplikace a základní konstanty.
const app = express();
const PORT = 3000;
// Složka, kam se ukládají nahrané fotografie sportovců.
const photosDirectory = path.join(__dirname, "public", "photos");
// Konfigurační JSON se seznamy povolených sportů a států.
const optionsPath = path.join(__dirname, "data", "form-options.json");

// Zajistí existenci cílové složky pro uploady (bez pádu při prvním startu).
if (!fs.existsSync(photosDirectory)) {
  fs.mkdirSync(photosDirectory, { recursive: true });
}

// Konfigurace uložení souborů pro multer.
const fileStorage = multer.diskStorage({
  // Cílová složka uploadu.
  destination: (req, file, callback) => {
    callback(null, photosDirectory);
  },
  // Vytvoří bezpečný a relativně čitelný název souboru:
  // timestamp + "očištěný" původní název + původní přípona.
  filename: (req, file, callback) => {
    const extension = path.extname(file.originalname || "").toLowerCase();
    const safeBaseName = path
      .basename(file.originalname || "fotka", extension)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "fotka";

    callback(null, `${Date.now()}-${safeBaseName}${extension || ".jpg"}`);
  },
});

// Middleware pro upload jednoho souboru (pole "photo").
// Současně omezuje typ souboru a maximální velikost.
const upload = multer({
  storage: fileStorage,
  // Akceptujeme jen obrázky (image/*).
  fileFilter: (req, file, callback) => {
    if (file.mimetype.startsWith("image/")) {
      callback(null, true);
      return;
    }

    callback(new Error("Lze nahrát pouze obrázek."));
  },
  limits: {
    // Limit 5 MB na jednu fotografii.
    fileSize: 5 * 1024 * 1024,
  },
});

// Načtení konfiguračních voleb formuláře (sporty, státy) ze souboru.
const formOptions = JSON.parse(fs.readFileSync(optionsPath, "utf8"));
// Sety pro rychlou validaci hodnot O(1).
const allowedSports = new Set(formOptions.sports);
const allowedCountries = new Set(formOptions.countries);

/**
 * @typedef {Object} AthleteFormData
 * @property {string} first_name
 * @property {string} last_name
 * @property {string} birth_date
 * @property {string|number} weight
 * @property {string|number} height
 * @property {string} country
 * @property {string} sport
 * @property {string} photo
 * @property {string} career
 */

// Výchozí (prázdný) model sportovce pro formulář "nový záznam".
const emptyAthlete = {
  first_name: "",
  last_name: "",
  birth_date: "",
  weight: "",
  height: "",
  country: "",
  sport: "",
  photo: "",
  career: "",
};

/**
 * Převede data z req.body do interního objektu sportovce.
 * Ořezává mezery u textových polí, aby se normalizoval vstup.
 *
 * @param {Record<string, any>} body Data z HTTP formuláře.
 * @returns {AthleteFormData} Normalizovaný objekt sportovce bez souboru fotky.
 */
const mapAthleteFromBody = (body) => ({
  first_name: (body.first_name || "").trim(),
  last_name: (body.last_name || "").trim(),
  birth_date: body.birth_date || "",
  weight: body.weight || "",
  height: body.height || "",
  country: (body.country || "").trim(),
  sport: (body.sport || "").trim(),
  career: (body.career || "").trim(),
});

/**
 * Bezpečně smaže právě nahraný soubor (typicky při chybě validace/DB).
 *
 * @param {Express.Multer.File | undefined} file Soubor z upload middleware.
 * @returns {void}
 */
const removeUploadedFileIfExists = (file) => {
  if (file && file.path && fs.existsSync(file.path)) {
    fs.unlinkSync(file.path);
  }
};

/**
 * Smaže uloženou fotografii podle relativní cesty z DB (/photos/xxx.jpg).
 * Používá path.basename kvůli bezpečnému vytažení názvu souboru.
 *
 * @param {string} photoPath Relativní cesta uložená v databázi.
 * @returns {void}
 */
const removeStoredPhotoIfExists = (photoPath) => {
  if (!photoPath) {
    return;
  }

  const fileName = path.basename(photoPath);
  const absolutePath = path.join(photosDirectory, fileName);
  if (fs.existsSync(absolutePath)) {
    fs.unlinkSync(absolutePath);
  }
};

/**
 * Validace formuláře sportovce.
 * Vrací pole chyb + normalizovaný objekt (číselná pole převedená na Number).
 * Option requirePhoto je true při vytváření nového záznamu.
 *
 * @param {AthleteFormData} athlete Data sportovce k validaci.
 * @param {{ requirePhoto?: boolean }} [options] Doplňující validační pravidla.
 * @returns {{ errors: string[], normalizedAthlete: AthleteFormData }} Výsledek validace.
 */
const validateAthlete = (athlete, options = {}) => {
  const { requirePhoto = false } = options;
  const errors = [];
  const weight = Number(athlete.weight);
  const height = Number(athlete.height);

  if (!athlete.first_name) {
    errors.push("Vyplňte jméno sportovce.");
  }

  if (!athlete.last_name) {
    errors.push("Vyplňte příjmení sportovce.");
  }

  if (!athlete.birth_date) {
    errors.push("Vyplňte datum narození.");
  }

  if (!Number.isFinite(weight) || weight <= 0) {
    errors.push("Váha musí být kladné číslo.");
  }

  if (!Number.isFinite(height) || height <= 0) {
    errors.push("Výška musí být kladné číslo.");
  }

  if (!athlete.country) {
    errors.push("Vyplňte stát.");
  } else if (!allowedCountries.has(athlete.country)) {
    errors.push("Vyberte stát ze seznamu.");
  }

  if (!athlete.sport) {
    errors.push("Vyplňte sportovní odvětví.");
  } else if (!allowedSports.has(athlete.sport)) {
    errors.push("Vyberte sportovní odvětví ze seznamu.");
  }

  if (requirePhoto && !athlete.photo) {
    errors.push("Nahrajte fotku sportovce.");
  }

  if (!athlete.career) {
    errors.push("Doplňte stručný popis kariéry.");
  }

  return {
    errors,
    normalizedAthlete: {
      ...athlete,
      weight: Number.isFinite(weight) ? weight : athlete.weight,
      height: Number.isFinite(height) ? height : athlete.height,
    },
  };
};

/**
 * Pomocná funkce pro jednotné vykreslení formuláře (nový/edit).
 * Snižuje duplicitu v routách.
 *
 * @param {import("express").Response} res Express response objekt.
 * @param {Object} [options] Parametry vykreslení formuláře.
 * @param {string} [options.title]
 * @param {string} [options.heading]
 * @param {string} [options.action]
 * @param {string} [options.submitLabel]
 * @param {AthleteFormData} [options.athlete]
 * @param {string[]} [options.errors]
 * @param {boolean} [options.isEdit]
 * @param {string[]} [options.sports]
 * @param {string[]} [options.countries]
 * @returns {void}
 */
const renderForm = (res, options = {}) => {
  const {
    title,
    heading,
    action,
    submitLabel,
    athlete = emptyAthlete,
    errors = [],
    isEdit = false,
    sports = formOptions.sports,
    countries = formOptions.countries,
  } = options;

  res.render("form", {
    title,
    heading,
    action,
    submitLabel,
    athlete,
    errors,
    isEdit,
    sports,
    countries,
  });
};

// Parsování x-www-form-urlencoded dat z formulářů.
app.use(express.urlencoded({ extended: true }));
// Publikace statických souborů (CSS, obrázky, nahrané fotky v /photos).
app.use(express.static(path.join(__dirname, "public")));
// Nastavení EJS jako šablonovacího systému.
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// Kořenová adresa přesměruje na hlavní seznam sportovců.
app.get("/", (req, res) => {
  res.redirect("/sportovci");
});

// READ (list): výpis všech sportovců.
app.get("/sportovci", async (req, res, next) => {
  try {
    const athletes = await storage.getAllAthletes();

    res.render("index", {
      title: "Seznam sportovců",
      athletes,
      notice: req.query.notice || "",
    });
  } catch (error) {
    next(error);
  }
});

// CREATE (form): formulář pro nového sportovce.
app.get("/sportovci/novy", (req, res) => {
  renderForm(res, {
    title: "Nový sportovec",
    heading: "Přidání sportovce",
    action: "/sportovci",
    submitLabel: "Uložit sportovce",
    athlete: emptyAthlete,
  });
});

// CREATE (submit): zpracuje nový záznam včetně uploadu fotky.
app.post("/sportovci", upload.single("photo"), async (req, res, next) => {
  // Poskládá data z formuláře a doplní cestu k nahrané fotce.
  const athlete = mapAthleteFromBody(req.body);
  athlete.photo = req.file ? `/photos/${req.file.filename}` : "";

  // Při vytváření je fotografie povinná.
  const { errors, normalizedAthlete } = validateAthlete(athlete, {
    requirePhoto: true,
  });

  // Pokud validace neprojde, uklidí dočasně nahraný soubor a vrátí formulář s chybami.
  if (errors.length > 0) {
    removeUploadedFileIfExists(req.file);
    renderForm(res, {
      title: "Nový sportovec",
      heading: "Přidání sportovce",
      action: "/sportovci",
      submitLabel: "Uložit sportovce",
      athlete,
      errors,
    });
    return;
  }

  try {
    // Uloží záznam do databáze.
    await storage.createAthlete(normalizedAthlete);

    res.redirect("/sportovci?notice=Sportovec byl úspěšně přidán.");
  } catch (error) {
    // Při DB chybě uklidí nově nahraný soubor, aby nevznikl orphan file.
    removeUploadedFileIfExists(req.file);
    next(error);
  }
});

// READ (detail): detail jednoho sportovce podle ID.
app.get("/sportovci/:id", async (req, res, next) => {
  try {
    const athlete = await storage.getAthleteById(req.params.id);

    if (!athlete) {
      res.status(404).render("404", {
        title: "Sportovec nenalezen",
        message: "Požadovaný sportovec v databázi neexistuje.",
      });
      return;
    }

    res.render("detail", {
      title: `${athlete.first_name} ${athlete.last_name}`,
      athlete,
      notice: req.query.notice || "",
    });
  } catch (error) {
    next(error);
  }
});

// UPDATE (form): formulář pro editaci existujícího záznamu.
app.get("/sportovci/:id/upravit", async (req, res, next) => {
  try {
    const athlete = await storage.getAthleteById(req.params.id);

    if (!athlete) {
      res.status(404).render("404", {
        title: "Sportovec nenalezen",
        message: "Záznam, který chcete upravit, nebyl nalezen.",
      });
      return;
    }

    renderForm(res, {
      title: "Upravit sportovce",
      heading: `Úprava záznamu: ${athlete.first_name} ${athlete.last_name}`,
      action: `/sportovci/${athlete.id}`,
      submitLabel: "Uložit změny",
      athlete,
      isEdit: true,
    });
  } catch (error) {
    next(error);
  }
});

// UPDATE (submit): uloží změny záznamu, volitelně i novou fotku.
app.post("/sportovci/:id", upload.single("photo"), async (req, res, next) => {
  try {
    // Nejprve načte původní záznam kvůli kontrole existence a správě fotky.
    const existingAthlete = await storage.getAthleteById(req.params.id);
    if (!existingAthlete) {
      removeUploadedFileIfExists(req.file);
      res.status(404).render("404", {
        title: "Sportovec nenalezen",
        message: "Záznam, který chcete upravit, nebyl nalezen.",
      });
      return;
    }

    // Pokud nebyla nahrána nová fotka, zachová původní cestu.
    const athlete = mapAthleteFromBody(req.body);
    athlete.photo = req.file ? `/photos/${req.file.filename}` : existingAthlete.photo;

    const { errors, normalizedAthlete } = validateAthlete(athlete);

    // Při nevalidních datech uklidí upload a vrátí formulář.
    if (errors.length > 0) {
      removeUploadedFileIfExists(req.file);
      // Když už byla nová fotka smazána (kvůli chybě), v náhledu zobrazíme původní.
      const athleteForForm = req.file
        ? { ...athlete, photo: existingAthlete.photo }
        : athlete;
      renderForm(res, {
        title: "Upravit sportovce",
        heading: `Úprava záznamu ID ${req.params.id}`,
        action: `/sportovci/${req.params.id}`,
        submitLabel: "Uložit změny",
        athlete: { ...athleteForForm, id: req.params.id },
        errors,
        isEdit: true,
      });
      return;
    }

    // Uloží změny do DB.
    const result = await storage.updateAthlete(req.params.id, normalizedAthlete);

    if (result.changes === 0) {
      removeUploadedFileIfExists(req.file);
      res.status(404).render("404", {
        title: "Sportovec nenalezen",
        message: "Záznam, který chcete upravit, nebyl nalezen.",
      });
      return;
    }

    // Pokud byla nahrána nová fotka, smaže starý soubor z disku.
    if (req.file && existingAthlete.photo !== normalizedAthlete.photo) {
      removeStoredPhotoIfExists(existingAthlete.photo);
    }

    res.redirect(`/sportovci/${req.params.id}?notice=Záznam byl úspěšně upraven.`);
  } catch (error) {
    // Při výjimce uklidí nahraný soubor, aby nezůstal bez vazby v DB.
    removeUploadedFileIfExists(req.file);
    next(error);
  }
});

// DELETE: smaže záznam a následně i fotografii z disku.
app.post("/sportovci/:id/smazat", async (req, res, next) => {
  try {
    // Načte původní záznam kvůli cestě k fotce.
    const existingAthlete = await storage.getAthleteById(req.params.id);
    const result = await storage.deleteAthlete(req.params.id);

    if (result.changes === 0) {
      res.status(404).render("404", {
        title: "Sportovec nenalezen",
        message: "Záznam, který chcete smazat, nebyl nalezen.",
      });
      return;
    }

    // Po úspěšném smazání DB záznamu odstraní i soubor fotky.
    if (existingAthlete) {
      removeStoredPhotoIfExists(existingAthlete.photo);
    }

    res.redirect("/sportovci?notice=Záznam byl odstraněn.");
  } catch (error) {
    next(error);
  }
});

// Catch-all pro neexistující adresy.
app.use((req, res) => {
  res.status(404).render("404", {
    title: "Stránka nenalezena",
    message: "Požadovaná stránka neexistuje.",
  });
});

// Specializovaný handler chyb uploadu (multer + vlastní kontrola typu).
app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    res.status(400).render("error", {
      title: "Chyba při nahrávání",
      message: "Nahrávaný soubor je příliš velký. Maximální velikost je 5 MB.",
    });
    return;
  }

  if (error && error.message === "Lze nahrát pouze obrázek.") {
    res.status(400).render("error", {
      title: "Neplatný soubor",
      message: "Lze nahrát pouze obrázkové soubory.",
    });
    return;
  }

  next(error);
});

// Obecný handler serverových chyb.
app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).render("error", {
    title: "Chyba serveru",
    message: "Při zpracování požadavku došlo k chybě. Zkuste to prosím znovu.",
  });
});

// Start aplikace až po inicializaci databáze.
storage.initializeDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server běží na adrese http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Nepodařilo se inicializovat databázi.", error);
    process.exit(1);
  });
