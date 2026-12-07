# LineQA — Offline Phone Data Entry App

A fast, zero-dependency **Progressive Web App (PWA)** designed for phones on a beverage / packaging production floor. Works **100% offline** with local device storage, auto-saved form drafts, CSV/JSON export, and a persistent 4-hour timer with time input.

## Included Sections

1. **Lab / Product Data**: Density, CO₂, O₂, pH, Acidity, Brix, Alcohol, Specific Gravity, Refractive Index, Colour (+ Batch/Sample, optional Time, Notes).
2. **Air Rinser**: Side-by-side **Left** (Left Flow, Left Pressure) and **Right** (Right Flow, Right Pressure) read-outs.
3. **Warmer Values**: pH, Free Chlorine, Temperature, Dew Point.
4. **4-Hour Timer with Time Input**:
   - One-tap **Start 4h Timer**, Pause, Resume, Reset.
   - **Start from Clock Time** input — enter the time your run/check started and it automatically computes the 4-hour deadline and remaining countdown (including overnight shift rollover).
   - Editable **Hours / Minutes** duration (defaults to `4h 00m`).
   - Always visible as a live countdown pill in the top header across all tabs, persists even if you close the app, and chimes/vibrates when due.
5. **Logs & Export**: Filter by section, search, copy individual readings, export to Excel-ready **CSV**, or **Backup/Import JSON**.

---

## Deploy to GitHub Pages

This project is pre-configured for GitHub Pages (relative `./` paths, `.nojekyll`, PNG PWA icons, offline navigation fallback, and `.github/workflows/deploy-pages.yml`).

### 1. Create a GitHub Repository
1. Go to [github.com/new](https://github.com/new) and create a new repository (e.g. `line-qa-tracker`, Public or Private with Pages enabled).
2. Leave it empty (do **not** add a README or `.gitignore`).

### 2. Push This Folder to GitHub
Run these commands inside this folder:

```powershell
git add .
git commit -m "Initial LineQA offline app"
git remote add origin https://github.com/<YOUR-USERNAME>/<YOUR-REPO>.git
git push -u origin main
```

### 3. Enable GitHub Pages
1. In your GitHub repo, open **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions** (recommended — uses `.github/workflows/deploy-pages.yml` automatically on every push to `main`).
   - *(Alternatively, choose **Deploy from a branch**, select `main` and `/ (root)` — `.nojekyll` is already included so both methods work.)*
3. Wait ~30–60 seconds for the **Actions** tab to turn green. Your live HTTPS URL will be:
   ```text
   https://<YOUR-USERNAME>.github.io/<YOUR-REPO>/
   ```

### 4. Install Offline on Your Phone
1. Open your GitHub Pages URL once in your phone's browser.
2. **iPhone (Safari)**: Tap **Share** → **Add to Home Screen** → **Add**.
3. **Android (Chrome)**: Tap **Menu (`⋮`)** → **Install app** (or **Add to Home screen**).
4. Open **LineQA** from your Home Screen — all files are cached locally via Service Worker so it works completely offline with zero signal.
