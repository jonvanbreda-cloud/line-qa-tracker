# LineQA — Offline Phone Sample Tracker

A fast, zero-dependency **Progressive Web App (PWA)** designed for beverage production & QA lines. Works **100% offline** on Android and iPhone with local device storage, auto-saved drafts, CSV export, 1-tap Shift Summary copy, and a persistent 4-hour timer.

## 3-Tab Layout

### 1. New Sample
Tap **+ New Sample** (captures an automatic date & time stamp, remembers your last Batch/Product) and choose a sample type:
- **Energy**: Density (`g/cm³`), CO₂ Concentration (`vol.`), O₂ (`ppm`), Brix (`°Bx`), pH, Total Acidity (`g/L`)
- **Alcohol**: Density (`g/cm³`), CO₂ (`vol.`), O₂ (`ppm`), Specific Gravity (`SG`), Refractive Index (`nD`), Colour (`nm`), Alcohol Acidity (`g/L`)
- **CCP (Critical Control Point)** — Air Rinser & Warmer together:
  - **Air Rinser**: Left & Right Pressure (`bar`), Left & Right Flow Meter (`L/min`)
  - **Warmer**: Temperature (`°C`), Dew Point (`°C`), pH, Free Chlorine (`ppm`)
- Every sample includes a 1-tap **Pass / Monitor / Action** status pill, **Notes** box, and an optional **Start / Restart 4-hour timer when saving** toggle.

### 2. 4h Timer
- 4-hour countdown timer (`04:00:00`) always visible in the top header pill across all tabs.
- **Start from Clock Time** input (auto-calculates remaining time & handles overnight shifts) plus adjustable Hours/Minutes.
- Persists across phone lock/reloads, with chime, vibration, and overdue banner.

### 3. Logs & Export
- Filter by **All / Energy / Alcohol / CCP**, search by batch/notes/status/date, and **Edit / Copy / Delete** any sample.
- **Export CSV** (Excel-ready), **Copy Shift Summary** (for Teams/WhatsApp/Email), and **Backup / Import JSON**.

---

## Deploying Updates to GitHub Pages

1. Push your latest commit:
   ```powershell
   cd C:\Users\Jon\.gemini\antigravity\scratch\line-qa-tracker
   git push -u origin main
   ```
2. Open your repo **Settings → Pages**:
   - Under **Build and deployment → Source**, pick **GitHub Actions** *(or **Deploy from a branch** → `main` / `/ (root)` — both work out of the box!)*.
3. Open your live app URL:
   ```text
   https://jonvanbreda-cloud.github.io/line-qa-tracker/
   ```
4. On your phone, tap **Share → Add to Home Screen** (iOS Safari) or **Menu (`⋮`) → Install app** (Android Chrome).
