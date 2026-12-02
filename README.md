# HITS Lab Record Portal

Online lab-record app for programming labs: students log in with their register number, write and run code
(C, C++, Java, Python, SQL), get automatic marks, and download a lab record PDF.
Faculty create semester class links, a class roster, and collect logs in a Google Sheet.

## Folders
| Folder | What it is |
|---|---|
| `lab-server/` | Docker server: serves the app and compiles/runs code (GCC, G++, OpenJDK, Python, SQLite) |
| `apps-script/` | Google Apps Script for the Google Sheet (activity logs, short links) |

## Deploy
- Publish the page: `.github/workflows/pages.yml` (Settings > Pages > Source: **GitHub Actions**).
- Build the server image: `.github/workflows/docker.yml`.
- Run it on a cloud VM with HTTPS: see `docs/DEPLOY-VM.md` and the files in `deploy/`.

## Run the server locally
```bash
cd lab-server
docker compose up -d --build
```
Open `http://<server-ip>:3000`. Settings are in `docker-compose.yml` (`PARALLEL` = simultaneous runs, `RUN_SECONDS` = time limit).

## Google Sheet logging and short links
1. In a Google Sheet: Extensions > Apps Script, paste `apps-script/google_sheet_logger.gs`, set `SECRET`, run `setup` once.
2. Deploy > New deployment > Web app (Execute as: Me, Access: Anyone). After code changes: Deploy > Manage deployments > New version.
3. In the app faculty page, paste the `/exec` URL and the same secret key.

## Publishing notes
- **GitHub Pages hosts only static files.** It cannot run the Docker server. If you host `public/index.html` on Pages, it uses the public Judge0 server unless you set your own HTTPS compiler endpoint in the faculty page.
- **Never commit real secrets.** The secret key and Apps Script URL are typed in the faculty page (kept in the browser), not stored in this repo.
- Student code runs in a container but all runs share one user. Do not treat it as safe for hostile exam conditions; block outbound network access with a firewall if needed.
