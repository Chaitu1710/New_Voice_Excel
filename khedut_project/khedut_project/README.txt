================================================
  KHEDUT BILL ENTRY — PROJECT FILE STRUCTURE
  Agri Shop Voice Billing System v1.0
================================================

FOLDER STRUCTURE:
-----------------
khedut_project/
│
├── index.html          ← Main HTML file (open this in Chrome)
│
├── css/
│   └── style.css       ← All styles, colours, layout, animations
│
├── js/
│   └── app.js          ← All logic: voice, parsing, Excel export, storage
│
└── README.txt          ← This file

HOW TO RUN:
-----------
1. Keep all files together — do NOT move index.html out of the folder
2. Double-click index.html — it opens in Google Chrome
3. Allow microphone when Chrome asks
4. Start entering bills by voice or manual form

REQUIREMENTS:
-------------
- Google Chrome browser (voice recognition only works in Chrome)
- Internet connection ONLY for first load (loads xlsx library from CDN)
- After first load, works fully offline

FILES EXPLAINED:
----------------
index.html  — Page structure, all HTML elements, overlays, buttons
style.css   — Visual design: colours, fonts, layout, animations
app.js      — Voice parsing, data storage, Excel building, UI logic

DO NOT:
-------
- Do not open index.html from a different folder
- Do not rename app.js or style.css without updating index.html
- Do not open in Firefox or Edge (voice may not work)

DATA STORAGE:
-------------
All bill entries are saved in Chrome's localStorage under key "khedut_db"
Data persists permanently until manually cleared or browser data is wiped.

================================================
