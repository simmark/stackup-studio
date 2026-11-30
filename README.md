# SIMONLATION Stackup Studio · 0.5.0 Beta

Lagenaufbau und Leitungsimpedanz für Leiterplatten, direkt im Browser. Die Impedanz rechnet ein eigener **2D-Feldsolver**; das Feldbild zeigt, wie sich das elektrische Feld zwischen Leitern und Referenzflächen verteilt. Keine Anmeldung, kein Upload, offline nutzbar.

**App:** https://simmark.github.io/stackup-studio/ · © Simon Mark · SIMONLATION

## Was die App kann

- **Lagenaufbau:** Presets mit 2–8 Lagen, Dicken, Materialien, εr, tan δ und Funktion je Lage bearbeiten; Zieldicke anpassen; KiCad-Import (`.kicad_pcb` mit Stackup, Lagenfunktionen aus der Layer-Liste); Export als JSON, CSV, SVG, PNG.
- **Impedanz & Feld:** Signallage wählen, Einzelleitung oder differenzielles Paar, optional koplanare Masse. Die Struktur erkennt die App aus dem Stackup: Microstrip, Embedded Microstrip, symmetrische oder asymmetrische Stripline, jeweils auch als GCPW. Unterschiedliche εr je Lage und Lötstoppmaske gehen in die Rechnung ein.
  - Ergebnisse: Z₀ bzw. Zdiff, Zodd, Zeven, Zcommon, εeff je Mode, Laufzeit, C′ und L′, tan δ effektiv, Kopplung.
  - Feldbild: |E| oder Potential, Äquipotential- und Feldlinien, Gegen- und Gleichtakt, Messwert unter dem Zeiger, PNG-Export.
  - Zielimpedanz: rechnet W, S, G oder W und S im Verhältnis auf den Zielwert.
  - Zum Vergleich steht die klassische Formel daneben (Hammerstad–Jensen, Wheeler, Cohn, IPC-2141A), wo es eine gibt.
- **Toleranzen:** Empfindlichkeit je Größe (W, S, G, H, T, Dk), Grenzfälle und RSS, gerechnet mit dem Feldsolver.
- **Via Fence:** Pitch-Richtwerte aus λg/10 und λg/20, Abstands- und Restringprüfung, maßstäbliche Draufsicht.

## Wie genau

Der Feldsolver ist gegen exakte Lösungen und etablierte Formeln geprüft (`tests/field_solver_test.js`):

| Prüffall | Abweichung |
|---|---|
| Stripline und gekoppelte Stripline, exakte Lösung (Cohn) | −0,1 … −0,5 % |
| Microstrip gegen Hammerstad–Jensen | −0,3 … −0,7 % |
| Stripline mit 18/35 µm Kupfer gegen Wheeler | −0,1 % |

Details, Annahmen und die gemessene Abweichung der klassischen Formeln: [docs/IMPEDANCE_MODELS.md](docs/IMPEDANCE_MODELS.md).

**Nicht enthalten:** Verluste und Dispersion über der Frequenz, Rauheit, Ätzflanken (Leiter rechteckig), Vias und Übergänge. Werkstoffwerte sind Eingaben, keine geprüften Herstellerdaten. Für eine Fertigungsvorgabe die Werte mit dem Leiterplattenhersteller abstimmen.

## Für Entwickler und KI-Agenten

- Rechenkerne ohne DOM: `field-solver.js`, `impedance-engine.js`, `via-fence-engine.js`. Laufen im Browser, im Web Worker und in Node.
- Kommandozeile: `node tools/stackup-cli.js calc --kind diff --w 0.12 --s 0.15` (JSON auf stdout).
- Erweiterungspunkt für weitere Ansichten: `SimonlationStudio.registerTab(…)`.
- Schnittstellen: [docs/API.md](docs/API.md) · Arbeitsregeln: [AGENTS.md](AGENTS.md) · Free/Pro-Plan: [docs/FREE-PRO.md](docs/FREE-PRO.md) · Datenformat: [docs/INTEGRATION.md](docs/INTEGRATION.md)

```bash
npm test                       # Node-Tests (Feldsolver, Formeln, Regression, Service Worker, Struktur)
python3 tests/browser_v05.py   # Browser-Ende-zu-Ende (Playwright, Chromium)
python3 -m http.server 8080    # lokal öffnen: http://localhost:8080/
```

## Datenschutz und Offline

Alle Dateien liegen lokal im Repository, es gibt keine CDN-, Tracking- oder Serveranfragen. Ein Service Worker hält die App nach dem ersten Besuch offline bereit. Projektdaten bleiben im Browser, bis du sie exportierst. Der Quelltext einer Web-App ist für Nutzer immer lesbar.

## Status

0.5.0 ist eine **Beta**. Vor 1.0 fehlen: Vergleich mit Messungen an echten Testcoupons, Installations- und Offline-Test auf Windows, Android und iOS, rechtliche Prüfung der Lizenz. Siehe [docs/V1_READINESS.md](docs/V1_READINESS.md).
