# Stackup Studio · Kriterien für Version 1.0 (Stand 0.5.0-beta)

## Erledigt und automatisch geprüft

- Lageneditor, Projekt-JSON Export/Import (Round-Trip im Browser), KiCad-Import mit Lagenfunktionen.
- 2D-Feldsolver für Microstrip, Embedded, symmetrische/asymmetrische Stripline, GCPW, einzeln und differenziell; geprüft gegen exakte Lösungen und Hammerstad–Jensen/Wheeler/Cohn (`tests/field_solver_test.js`).
- Zielsuche (W, S, G, W+S) mit Prüfung auf dem Normalgitter; Toleranzanalyse mit dem Feldsolver.
- Feldbild, Skizze mit Direktbearbeitung, Via-Fence-Regeln.
- Web Worker mit Rückfall auf den Hauptthread; Service Worker hält alle Dateien offline vor (Browser-Test lädt die App offline neu und rechnet).
- Keine horizontale Scrollleiste bei 390 / 820 / 1280 / 1440 / 1613 px auf allen Tabs; keine JavaScript-Fehler.
- Struktur: Rechenkerne ohne DOM, keine Fremdanfragen, Versionen konsistent (`tests/static_check.js`).

## Fehlt vor 1.0

**Kritisch**
- Vergleich mit **Messungen** an echten Impedanz-Testcoupons (mindestens Microstrip mit Maske und eine differenzielle Stripline) und mit einem kommerziellen Feldsolver an denselben Geometrien.
- Installation, Offline-Neustart und Update auf **echten Geräten** (Windows/Edge, Android/Chrome, iOS/Safari). Bisher nur im headless Chromium geprüft.
- Rechtliche Prüfung von Lizenz, Impressum und Haftungshinweis.

**Wichtig**
- Ätzflanken (Trapez) und getrennte Maskendicke; beide verschieben Z typisch um einige Prozent.
- Verluste über der Frequenz (Leiter, Rauheit, Dielektrikum); siehe `docs/FREE-PRO.md`.
- Werkstoffbibliothek mit belegten Werten.
- Lagenrollen aus echten KiCad-Projekten mit mehr als 4 Lagen gegenprüfen.

Ein 1.0-Label erst, wenn die kritischen Punkte erledigt sind.
