# Sportovci - CRUD aplikace v Node.js, Express, EJS a SQLite

## Popis projektu

Tento projekt rozšiřuje principy ukázky ze složky `webova_anketa`, ale místo ukládání odpovědí do JSON souboru používá databázi SQLite. Aplikace umožňuje evidovat známé sportovce a pracovat s nimi pomocí kompletní sady operací CRUD:

- **Create** - přidání nového sportovce pomocí formuláře
- **Read** - výpis sportovců v tabulce a zobrazení detailu
- **Update** - úprava existujícího záznamu
- **Delete** - odstranění záznamu z databáze

Každý sportovec obsahuje tyto údaje:

- jméno
- příjmení
- datum narození
- váha
- výška
- stát
- sportovní odvětví
- fotka
- kariéra

Fotografie se nahrává ze souboru a ukládá se do složky `public/photos`.

## Použité technologie

- Node.js
- Express
- EJS
- SQLite
- Multer (upload souborů)

## Struktura projektu

```text
sportovci/
├── data/
├── public/
│   └── css/
│       └── styles.css
├── views/
│   ├── blocks/
│   │   ├── footer.ejs
│   │   └── header.ejs
│   ├── 404.ejs
│   ├── detail.ejs
│   ├── error.ejs
│   ├── form.ejs
│   └── index.ejs
├── .gitignore
├── index.js
├── package.json
└── README.md
```

## Instalace a spuštění

1. Otevřete terminál ve složce projektu `sportovci`.
2. Nainstalujte závislosti:
   - `npm install`
3. Spusťte server:
   - `npm start`
4. Otevřete prohlížeč na adrese:
   - [http://localhost:3000](http://localhost:3000)

## Chování aplikace

- Při prvním spuštění se automaticky vytvoří databáze `data/sportovci.db` a tabulka `athletes`.
- Úvodní stránka zobrazuje tabulku sportovců s ikonami pro detail, úpravu a smazání.
- Formulář používá HTML validaci i serverovou kontrolu.
- Seznam sportů a států se načítá ze souboru `data/form-options.json`.
- Databázové operace jsou oddělené v modulu `sqliteStorage.js`.
- Detail sportovce nabízí zobrazení všech uložených údajů včetně fotografie.

## Možná rozšíření

- nahrávání obrázků na server místo zadávání URL
- filtrování a vyhledávání sportovců
- stránkování většího množství dat
- rozdělení aplikace do více modulů
