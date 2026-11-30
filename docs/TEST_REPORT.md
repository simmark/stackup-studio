# Testbericht · 0.5.0-beta · 30.11.2026

Umgebung: Node 22, Python 3.13, Playwright, Chrome headless (Linux).

| Test | Ergebnis |
|---|---|
| `node tests/field_solver_test.js` | 43 Prüfungen bestanden: exakte Stripline und gekoppelte Stripline (Dicke 0), Hammerstad–Jensen, Wheeler, Cohn dicke Streifen (Gleichtakt), Strukturerkennung, Maske, GCPW, gemischte εr, Embedded, Felder |
| `node tests/impedance_engine_test.js` | bestanden (Schnellformeln, unverändert) |
| `node tests/engineering_regression.js` | bestanden |
| `node tests/stripline_reference_test.js` | bestanden, Sollwerte korrigiert (Wheeler ≤ 1 % zum Feldsolver) |
| `node tests/service_worker_v04.js` | bestanden |
| `node tests/static_check.js` | 27 Invarianten bestanden |
| `python3 tests/browser_v05.py` | bestanden: Editor, Presets, Undo/Redo, Export/Import, KiCad, Feldsolver im Worker = Modul, Paar, Zielsuche W und S, GCPW, Stripline auf 6 Lagen, Feldbild und Messwert, Skizze, Ergebnis-JSON, Toleranzen, Via Fence, Tastatur, Sprache, Thema, Offline-Neustart, 5 Bildschirmbreiten |

Laufzeit Feldsolver „normal“ (Chrome, Worker): Einzelleitung 0,25–0,5 s, Paar 0,3–0,5 s; Zielsuche 1–2,5 s; Toleranzanalyse ≈ 1 s.

## Nicht geprüft

- Echte Geräte und andere Browser (Firefox, Safari).
- Messungen an Leiterplatten; kommerzieller Feldsolver als Vergleich.
