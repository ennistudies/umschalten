# Umschalten

Gewohnheits-Tauscher: alte Verhaltensweisen gegen neue tauschen, jeden Tag ein Tipp pro Gewohnheit, Punkte, Wochenvergleich, Empfehlungen und eine Diamant-Gewohnheit mit doppelten Punkten.

Die App ist eine einzige HTML-Seite (`public/index.html`) und ein kleiner Node-Server ohne Abhängigkeiten (`server.js`). Der Server:

- schützt die App mit einem Passwort (Cookie, 1 Jahr gültig),
- speichert alle Daten in `/data/state.json` auf einem Fly-Volume,
- bietet unter **Plan → Daten sichern** einen JSON-Export als Backup.

## Projektaufbau

```
umschalten/
├── public/
│   ├── index.html            # die komplette App
│   ├── manifest.webmanifest  # „Zum Startbildschirm hinzufügen“
│   └── icon.svg, icon-192.png, icon-512.png
├── server.js                 # Server, Login, API, Speicherung
├── package.json
├── Dockerfile
├── fly.toml                  # fly.io-Konfiguration
└── .github/workflows/fly-deploy.yml   # optional: Auto-Deploy bei Push
```

## Lokal starten

Voraussetzung: Node.js 20 oder neuer.

```bash
APP_PASSWORD=test node server.js
```

Dann <http://localhost:8080> öffnen und mit `test` anmelden. Die Daten landen lokal in `./data/state.json`.

## 1. Repository auf GitHub anlegen

Variante A, mit der GitHub-CLI (`gh`):

```bash
cd umschalten
```

```bash
git init -b main
```

```bash
git add .
```

```bash
git commit -m "Umschalten: erste Version"
```

```bash
gh repo create umschalten --private --source=. --push
```

Variante B, über die Website: Auf github.com ein neues, **privates** Repository `umschalten` anlegen (ohne README), dann:

```bash
git remote add origin https://github.com/DEIN-NAME/umschalten.git
```

```bash
git push -u origin main
```

## 2. Auf fly.io deployen

1. flyctl installieren (macOS/Linux):

   ```bash
   curl -L https://fly.io/install.sh | sh
   ```

   Windows (PowerShell): `iwr https://fly.io/install.ps1 -useb | iex`

2. Anmelden:

   ```bash
   fly auth login
   ```

3. In `fly.toml` den App-Namen anpassen, er muss weltweit eindeutig sein, z. B. `app = "umschalten-ennistudies"`. Dann die App anlegen, ohne gleich zu deployen:

   ```bash
   fly apps create umschalten-ennistudies
   ```

4. Ein Volume für die Daten anlegen (1 GB reicht für Jahrzehnte):

   ```bash
   fly volumes create umschalten_data --region fra --size 1
   ```

5. Passwort festlegen (wird verschlüsselt bei fly.io gespeichert, nie im Repository):

   ```bash
   fly secrets set APP_PASSWORD='ein-langes-passwort'
   ```

   Optional ein eigener Sitzungsschlüssel. Ändert man ihn, werden alle Geräte abgemeldet:

   ```bash
   fly secrets set SESSION_SECRET="$(openssl rand -hex 32)"
   ```

6. Deployen. `--ha=false` sorgt für genau eine Maschine, denn ein Volume gehört immer zu einer Maschine:

   ```bash
   fly deploy --ha=false
   ```

7. Öffnen:

   ```bash
   fly apps open
   ```

   Die App läuft unter `https://umschalten-ennistudies.fly.dev`. Auf dem Handy im Browser öffnen und **„Zum Startbildschirm hinzufügen“** wählen, dann startet sie wie eine App.

Kosten: Die Maschine stoppt automatisch, wenn niemand die App nutzt, und startet beim nächsten Aufruf in etwa einer Sekunde. Bei dieser Nutzung bleibt es meist bei wenigen Cent bis rund 1 € im Monat; das Volume kostet etwa 0,15 € pro GB und Monat. Aktuelle Preise: <https://fly.io/docs/about/pricing/>.

## 3. Optional: automatisch deployen bei jedem Push

1. Token erzeugen:

   ```bash
   fly tokens create deploy -x 999999h
   ```

2. Im GitHub-Repository unter **Settings → Secrets and variables → Actions → New repository secret** ein Secret `FLY_API_TOKEN` mit diesem Token anlegen.

3. Ab jetzt deployt jeder Push auf `main` automatisch (siehe `.github/workflows/fly-deploy.yml`).

## Änderungen machen

App anpassen in `public/index.html`, dann:

```bash
git commit -am "Beschreibung der Änderung"
```

```bash
git push
```

Ohne Auto-Deploy zusätzlich `fly deploy --ha=false` ausführen.

## Backup und Wiederherstellung

- **Backup:** In der App unter **Plan → Daten sichern (JSON)**, oder Snapshots des Volumes nutzen (fly.io macht täglich einen, 5 Tage Aufbewahrung): `fly volumes snapshots list <volume-id>`.
- **Wiederherstellen** einer Backup-Datei:

  ```bash
  fly ssh sftp shell
  ```

  Dort `put umschalten-backup.json /data/state.json` eingeben, dann mit `fly apps restart` neu starten.

## Nützliche Befehle

| Zweck | Befehl |
|---|---|
| Logs ansehen | `fly logs` |
| Status | `fly status` |
| Passwort ändern | `fly secrets set APP_PASSWORD='neu'` |
| Shell auf dem Server | `fly ssh console` |

## API (für Neugierige)

Alle Routen außer `/login`, `/healthz` und den Icons brauchen die Anmeldung.

| Methode | Pfad | Inhalt |
|---|---|---|
| GET | `/api/state` | `{cfg, days}` |
| PUT | `/api/config` | `{pairs, cats, fx, diamond}` |
| PUT | `/api/day/JJJJ-MM-TT` | `{s: {gewohnheitId: 0/1/2}}` |
| GET | `/api/export` | Backup als Datei |
