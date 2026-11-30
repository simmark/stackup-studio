# AGENTS.md · Stackup Studio

Hinweise für KI-Agenten und Menschen, die an diesem Repository arbeiten. Kurz: Rechenkerne sind reine Funktionen ohne DOM, die Oberfläche ist dünn, jede Zahl braucht eine Quelle oder einen Test.

## Befehle

```bash
npm test                      # alle Node-Tests (≈ 15 s): Feldsolver, Analytik, Regression, Service Worker, Struktur
python3 tests/browser_v05.py  # End-to-End im Browser (≈ 2 min): Worker, Offline, Exporte, 5 Breiten
node tools/stackup-cli.js calc --kind diff --w 0.12 --s 0.15      # rechnen ohne Browser, JSON auf stdout
python3 -m http.server 8080   # App lokal: http://localhost:8080/
```

## Aufbau (Schichten, von unten nach oben)

| Datei | Rolle | darf benutzen |
|---|---|---|
| `field-solver.js` | 2D-Feldsolver, Querschnitt aus Stackup, Zielsuche, Toleranzen, Feld-Nachbearbeitung | nichts (rein, Browser + Worker + Node) |
| `impedance-engine.js` | geschlossene Formeln (Schnellformel, Gegenprobe) | nichts |
| `via-fence-engine.js` | Via-Zaun-Regeln (λg, Abstände) | nichts |
| `field-view.js` | zeichnet ein Solver-Ergebnis auf ein `<canvas>` | `field-solver.js` |
| `field-worker.js` | Web Worker um `field-solver.js` | `field-solver.js` |
| `app.js` | Lageneditor, Projekt, Import/Export, Inspektor | DOM |
| `studio-shell.js` | Tabs, Erweiterungspunkt `registerTab` | DOM |
| `impedance-ui.js` | Impedanz-, Toleranz- und Via-Ansicht | alles oben |

`node tests/static_check.js` prüft, dass die Rechenkerne kein DOM, keinen Speicher und kein Netz benutzen.

## Invarianten

- **Keine erfundenen Zahlen.** Wenn ein Modell nicht passt, gibt die Funktion `{ok:false, error}` zurück. Nie mitteln, nie still ersetzen.
- **Einheiten:** Längen in mm, Impedanz in Ω, Kapazitäts-/Induktivitätsbelag in F/m bzw. H/m, Laufzeit in ps/mm.
- **Lagen von oben nach unten**, Schema `com.simonlation.stackup` v1 (siehe `docs/INTEGRATION.md`). Schemaänderung = neue Version + Migration.
- **Offline:** Jede neue Datei, die `index.html` lädt, gehört in `FILES` in `sw.js`; Cache-Name bei jeder Änderung erhöhen.
- **Keine Fremdanfragen**, keine CDNs. Schriften liegen in `assets/sl/fonts/`.
- **Stil:** nur `--sl-*`-Tokens aus `assets/sl/tokens.css`. Neue Ansichten nutzen `sl-panel`, `sl-result`, `sl-note`.
- **Texte:** Deutsch zuerst, Englisch vollständig. Nichts versprechen, was kein Test zeigt.

## Erweitern

- **Neue Leitungsgeometrie:** in `crossSection()` (field-solver.js) Leiter/Dielektrika ergänzen, Test in `tests/field_solver_test.js` mit Referenzwert und Quelle.
- **Neue Ansicht/Tab:** `SimonlationStudio.registerTab({id, label:{de,en}, icon, after, render(panel, ctx)})`. Beispiel in `docs/API.md`.
- **Neues Ergebnis im Export:** `resultDocument()` in `impedance-ui.js`, Schema-Version erhöhen.

## Definition „fertig“

1. `npm test` grün, `python3 tests/browser_v05.py` grün.
2. Physik-Änderungen: Vergleich gegen exakte Lösung oder veröffentlichte Formel im Test, mit Quelle im Kommentar.
3. Screenshot hell/dunkel geprüft (390 / 820 / 1440 px), keine horizontale Scrollleiste.
4. `CHANGELOG.md` ergänzt, Version und Service-Worker-Cache erhöht.
