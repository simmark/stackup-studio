# Free und Pro · Vorschlag (Stand 0.5, 30.11.2026)

Ziel: Die Online-Version auf GitHub Pages ist ein vollwertiges Werkzeug für den Alltag (Lagenaufbau, Impedanz, Feldbild). Die Pro-Version läuft lokal in der SIMONLATION Engineering Workbench und geht in die Tiefe: Verluste, Fertigung, Export in die anderen Werkzeuge.

## Free (öffentlich, dieses Repository)

| Bereich | Inhalt |
|---|---|
| Lagenaufbau | Presets 2–8 Lagen, Editor, Zielanpassung, KiCad-Import, JSON/CSV/SVG/PNG-Export |
| Impedanz | 2D-Feldsolver für Microstrip, Embedded, symmetrische und asymmetrische Stripline, GCPW; Einzelleitung und differenzielles Paar; Lötstopp, unterschiedliche εr je Lage |
| Ergebnisse | Z₀ bzw. Zdiff, Zodd/Zeven/Zcommon, εeff je Mode, Laufzeit, C′/L′, tan δ eff, Kopplung kb, Schnellformel zum Vergleich |
| Feldbild | \|E\| und Potential, Äquipotentiale, Feldlinien, Gegen-/Gleichtakt, Messwert unter dem Zeiger, PNG |
| Auslegung | Zielimpedanz über W, S, G oder W+S im Verhältnis |
| Toleranzen | Empfindlichkeit je Größe, Grenzfälle, RSS |
| Via Fence | λg-Pitch-Regeln, Abstände, Draufsicht |
| Offen | Modul-API, Worker-Protokoll, CLI (`tools/stackup-cli.js`) |

Das ist mehr als die meisten kostenlosen Impedanzrechner bieten (die rechnen fast alle mit geschlossenen Formeln). Der Feldsolver ist der Grund, warum die Free-Version „wirklich funktioniert“; ihn in Pro zu verstecken würde die öffentliche Version schwach machen.

## Pro (lokal, Workbench, eigenes privates Repository)

Reihenfolge nach Nutzen für die tägliche Arbeit:

1. **Verluste über der Frequenz.** Leiterverlust mit Skin-Effekt (Wheelers Inkrementalinduktivität aus dem Feldsolver), Rauheit (Hammerstad, Huray), Dielektrikum breitbandig (Djordjevic–Sarkar). Ausgabe: dB/mm und Z(f), Laufzeit über f.
2. **Touchstone- und SPICE-Export einer Leitung.** S2P/S4P (auch Mixed-Mode) für eine Länge, RLGC-Matrix bzw. W-Element. Direkt ladbar im S-Parameter Analyzer und im Simulation Studio. Das verbindet die Werkzeuge.
3. **Fertigungstabelle.** Alle Signallagen × Zielimpedanzen (z. B. 50 Ω, 90 Ω, 100 Ω) auf einen Klick, mit W/S, Toleranzband und Testcoupon-Vorschlag. Export als PDF/CSV für den Leiterplattenhersteller.
4. **Ätzflanke und Maske im Detail.** Trapezquerschnitt (Ätzfaktor), getrennte Maskendicke über Leiter und Substrat, Harzanreicherung, Glasgewebe als effektives εr je Prepreg-Typ.
5. **Materialbibliothek** mit Quellenangabe je Wert (Dk/Df über Frequenz, Prepreg-Pressdicke aus Harzanteil). Nur Werte aufnehmen, die öffentlich belegt sind.
6. **Mehrleiter und Übersprechen.** N gekoppelte Leitungen, C- und L-Matrix, NEXT/FEXT über Länge und Anstiegszeit, Broadside-gekoppelte und Dual-Stripline.
7. **Statistik.** Monte-Carlo-Ausbeute mit korrelierten Toleranzen (z. B. H und Dk desselben Prepregs).
8. **Strombelastbarkeit** nach IPC-2152 und Temperaturanstieg (einfaches, oft gebrauchtes Saturn-Feature).
9. **Bericht und Übergabe:** Projektbericht (PDF), NEXF-Export für die Workbench, Stackup-Vorschlag aus Vorgaben (Lagenzahl, Dicke, Impedanzen), auf Wunsch mit KI-Unterstützung.
10. **3D-Ansicht** des Querschnitts als extrudierter Abschnitt mit Vias, über die CAD-Engine.

## Technische Trennung

- Die Pro-Module liegen **nicht** in diesem öffentlichen Repository. Code im Browser ist immer lesbar; eine Lizenzprüfung im Browser lässt sich umgehen. Die saubere Trennung ist: privates Repository, nur lokal in der Workbench ausgeliefert.
- Pro baut auf den öffentlichen Kernen auf (`field-solver.js`, `field-view.js`, Stackup-Schema) und hängt sich über `SimonlationStudio.registerTab()` in die Oberfläche. Die öffentliche App muss dafür nichts von Pro wissen.
- Stabile Schnittstellen, an die Pro (und KI-Agenten) andocken: `docs/API.md`. Änderungen daran nur mit Versionssprung.
- Verluste, Touchstone und Mehrleiter brauchen eine Erweiterung des Solvers (Mehrleiter-Kapazitätsmatrix, Oberflächenstrom am Leiterrand). Diese Erweiterung kann öffentlich bleiben oder in Pro wandern; das ist eine Geschäftsentscheidung, keine technische.

## Offene Entscheidungen für Simon

- Bleibt der Feldsolver selbst öffentlich (Vorschlag: ja), oder nur die Oberfläche?
- Welche drei Pro-Funktionen zuerst? Vorschlag: 1, 2, 3.
- Lizenz des öffentlichen Repositorys (heute: proprietär, Quelltext sichtbar) juristisch prüfen lassen.
