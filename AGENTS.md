# AGENTS.md

## Repo Shape
- The browser app is static: `index.html` contains the markup, styles, and JavaScript.
- `apps-script.gs` is the Google Apps Script backend/proxy code to deploy manually in Google.
- There is no package manifest, lockfile, build config, CI workflow, or test runner in this repo.
- `README.md` only contains the project title; prefer `index.html` as the source of truth.

## Commands
- Do not run `npm`, `pnpm`, `yarn`, or framework commands unless a manifest is added first.
- For a local smoke test, serve or open `index.html` in a browser; there is no build step.

## App Wiring
- The UI uploads an invoice image, converts it to base64 with `FileReader`, and posts actions to Google Apps Script.
- The Google Apps Script endpoint is hardcoded in `APPS_SCRIPT_URL` inside `index.html`.
- `action: "extract"` sends the image to Apps Script, which calls Gemini with `GEMINI_API_KEY` from Script Properties and returns parsed invoice JSON.
- The UI renders Gemini's response into editable fields; saving should use the reviewed form values, not raw model output.
- `action: "save"` sends the reviewed invoice plus the original image to Apps Script, which saves the image in Drive and appends rows to `Facturas` and `ItemsFactura`.
- `Proveedores` is rebuilt from `Facturas` after each save; do not hand-maintain provider totals in the UI.
- `action: "config"` lists sheets whose names start with `STOCK`; the UI sends the selected `stockSheetName` on save.
- Saving updates the selected stock sheet: product names are matched in column B and purchased quantities are added to column E; unknown products are not appended automatically and a fully unmatched/empty stock sheet blocks the save.
- Internal sheets (`Facturas`, `ItemsFactura`, `Proveedores`, `Logs`) are kept for audit data and hidden after save.
- The Gemini model string and extraction prompt live in `apps-script.gs`; keep prompt/output schema changes coordinated with the editable DOM fields.

## Editing Notes
- Preserve the current plain HTML/CSS/JS approach unless the user explicitly asks to introduce tooling.
- After UI or flow changes, manually verify the mobile-first upload/extract/send flow in a browser because there are no automated tests.
