# SHRI GURU TEG BAHADUR PLATINUM SCHOOL — COMPLETE SCHOOL ERP

**Address:** Village Dabka, Barapura, District Pilibhit, Uttar Pradesh, India – 262121  
**Academic Session:** 2026–2027  

An offline-first, SQLite-backed, modular School ERP desktop & web application built with React, TypeScript, Tailwind CSS, Electron, and Node.js built-in SQLite (`node:sqlite`).

---

## Project Folder Structure

```text
├── electron/
│   ├── main.ts                 # Secure Electron main process (contextIsolation, %APPDATA% DB, printToPDF)
│   ├── preload.ts                # Context-isolated IPC bridge (window.erpApi)
│   └── tsconfig.json             # Electron TypeScript compilation configuration
├── shared/
│   ├── db/
│   │   ├── paths.ts              # External user-data directory resolver (%APPDATA%/SGTBPlatinumSchoolERP)
│   │   ├── schema.ts             # Normalized SQLite schema + automatic pre-migration backup
│   │   └── seed.ts               # Initial school profile, classes Nursery–XII, masters, & sample data
│   ├── services/
│   │   ├── authService.ts        # scrypt hashing, first-run Principal claim, Bearer sessions, RBAC
│   │   ├── coreService.ts        # Masters, School Profile, Student Management, Roll Numbers, Dashboard
│   │   ├── academicsService.ts   # Exams, Marks validation & audit trail, Report Cards, Marksheet, Remedial
│   │   ├── operationsService.ts  # Fees, Double-Entry Accounting, Timetable, Seating Plan, Backups
│   │   └── erpGateway.ts         # Unified IPC / API dispatcher with role enforcement
│   └── types/
│       └── erp.ts                # Shared TypeScript interfaces
├── src/
│   ├── components/               # Modular UI views, charts, modals, and A4 print templates
│   ├── services/                 # Unified frontend client (Electron IPC or Express HTTP)
│   └── utils/                    # Excel (XLSX) import/export helpers
├── server.ts                     # Express + Vite server (port 3000) for web/LAN preview
├── electron-builder.yml          # NSIS Windows installer config (deleteAppDataOnUninstall: false)
├── BUILD_EXE.bat                 # One-click Windows EXE installer build script
└── package.json                  # Dependencies and npm scripts
```

---

## Installation & Running

### 1. Prerequisites
- **Node.js 22.x LTS or newer** (includes native `node:sqlite` with zero C++ native rebuild issues).

### 2. Local Web / LAN Server Mode
```bash
npm install
npm run dev
```
Open `http://localhost:3000`. On first launch, set your Principal username & passcode in the First-Run Principal Setup screen.

### 3. Electron Desktop Mode (Development)
```bash
npm install --save-dev electron electron-builder concurrently wait-on
npm run electron:dev
```

---

## Building the Windows NSIS Installer (`EXE`)

### Option A: Automated Cloud Build via GitHub Actions (No Windows PC Needed)
A GitHub Actions workflow is configured in **`.github/workflows/build-windows-exe.yml`**:
1. Push your repository to GitHub (`main`/`master`) or trigger **Actions -> Build Windows EXE Installer -> Run workflow**.
2. GitHub automatically builds on `windows-latest` (Node 22), typechecks frontend & Electron, bundles `dist/` + `dist-electron/`, and packages the NSIS `.exe` installer.
3. Download **`SGTB-Platinum-School-ERP-Windows-EXE`** from the workflow run's **Artifacts** (pushing a `v*` tag like `v1.0.0` also attaches the `.exe` to a GitHub Release automatically).

### Option B: One-Click Local Windows Build (`BUILD_EXE.bat`)
Double-click **`BUILD_EXE.bat`** on Windows (or run `npm run electron:build` after installing Electron dev tools):
1. Installs dependencies & Electron build tools (`electron`, `electron-builder`).
2. Runs frontend & Electron typechecks (`npm run lint`, `npm run electron:typecheck`).
3. Builds the frontend (`npm run build`) and bundles Electron `.cjs` main/preload (`npm run electron:compile`).
4. Packages the Windows NSIS installer into `./release/SGTB-Platinum-School-ERP-Setup-*.exe`.

---

## Data-Safe Storage, Backup, Restore & Updates

### External Data Storage Location
All school records are stored **outside** the application installation directory so uninstalling or installing an updated EXE never deletes school data:
- **Windows Desktop:** `%APPDATA%\SGTBPlatinumSchoolERP\`
  - `database\sgtb_platinum_erp.db` — Primary SQLite database (WAL mode)
  - `backups\` — Manual, Automatic, Pre-Update, and Pre-Migration `.db` backups
  - `documents\` — Exported and attached student documents

### Backup & Restore
1. Go to **Backup & Restore** in the sidebar.
2. Click **Create Manual Backup** to generate a timestamped, SHA-256 verified snapshot (existing backups are never overwritten).
3. Click **Verify Integrity** to validate checksum and database readability, or **Export .DB** to copy to an external USB drive.
4. Click **Restore** to validate a selected snapshot and automatically create a `Pre-Update` safety backup first.

### Safe Software Updates
When installing a newer version of the EXE:
- Run the new NSIS installer (`SGTB-Platinum-School-ERP-Setup-*.exe`).
- On startup, if the schema version increases, the application automatically creates a `pre-migration-*.db` backup inside `backups/` before applying any non-destructive table migrations.
