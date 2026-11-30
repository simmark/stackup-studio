# Impedanzmodelle · Stackup Studio 0.5

Diese Datei beschreibt, was gerechnet wird und wie gut es geprüft ist. Sie ist kein Fertigungs- oder Messnachweis.

## 1 · 2D-Feldsolver (Hauptrechnung, `field-solver.js`)

**Methode.** Quasistatische TEM-Näherung: Laplace-Gleichung ∇·(ε∇φ) = 0 im Leitungsquerschnitt. Diskretisierung mit Finiten Volumen auf einem gradierten Rechteckgitter; an Dielektrikumsgrenzen ist der Fluss exakt bilanziert. Leiter sind Dirichlet-Knoten, der Gebietsrand ist geerdet und weit entfernt (≥ 14 × Abstand zur Referenz bzw. ≥ 4 × Leitungsbreite). Lösung mit konjugierten Gradienten und unvollständiger Cholesky-Vorkonditionierung.

**Kenngrößen.** Ladung je Leiter aus dem diskreten Gaußschen Satz → Kapazitätsbelag C. Dieselbe Geometrie in Luft → C₀. Dann Z = 1/(c·√(C·C₀)), εeff = C/C₀, L′ = 1/(c²·C₀). Beim Paar werden Gegentakt (+1 V/−1 V) und Gleichtakt (+1 V/+1 V) direkt gelöst: Zdiff = 2·Zodd, Zcommon = Zeven/2. tan δ eff ist energiegewichtet über die Dielektrika.

**Gitter.** Feinste Zelle an Leiterkanten = kleinste Leitergröße (W, S, G, T, Abstand zur Referenz) / 16; Wachstum 12 % je Zelle. „Normal“ rechnet zusätzlich auf halber Auflösung und extrapoliert C und C₀ (Richardson, erste Ordnung: die Kantensingularität bestimmt den Fehler). Die Differenz beider Gitter wird als „Gitterabhängigkeit“ angezeigt.

**Struktur aus dem Stackup.** Von der Signallage wird nach oben und unten bis zur nächsten Kupferlage mit Funktion GND oder Versorgung gesucht. Annahmen:
- Kupferlagen dazwischen sind über/unter der Leitung freigeätzt (Warnung in der Oberfläche).
- Ätzzwischenräume innenliegender Lagen sind mit dem εr des angrenzenden Prepregs gefüllt.
- Lötstoppmaske auf Außenlagen konform: gleiche Dicke über Substrat, Leiteroberseite und -flanken.
- Koplanare Masse (GCPW) liegt auf GND-Potential, also über Vias mit der Referenz verbunden.
- Leiter rechteckig (kein Ätztrapez), Kupfer ideal leitend, εr frequenzunabhängig.

### Prüfung gegen exakte Lösungen und Formeln (`tests/field_solver_test.js`, Qualität „normal“)

| Fall | Referenz | Abweichung Feldsolver |
|---|---|---|
| Symmetrische Stripline, Dicke 0, W/b = 0,25 / 0,5 / 1 | exakt (konforme Abbildung, Cohn) | −0,39 / −0,54 / −0,36 % |
| Gekoppelte Stripline, Dicke 0, drei Geometrien | exakt (Cohn), Gegentakt / Gleichtakt | −0,12 … −0,27 % / −0,20 … −0,28 % |
| Microstrip, Dicke 0, W/H = 0,56 … 5 | Hammerstad–Jensen (Z_Luft 0,01 %, εeff 0,2 %) | −0,46 … −0,65 % (εeff −0,1 … −0,3 %) |
| Stripline T = 18 / 35 µm | Wheeler mit Dickenkorrektur | −0,1 % |
| Microstrip T = 35 µm | Hammerstad–Jensen mit Dickenkorrektur | −0,3 % |
| Dicke gekoppelte Stripline, Gleichtakt | Cohn (dicke Streifen, W/b ≥ 0,35) | +0,5 % |

Leiter der Dicke null sind der schwierigste Fall für jedes Gitterverfahren; bei realen Kupferdicken ändert sich das Ergebnis zwischen „normal“ und „fein“ um weniger als 0,1 %.

## 2 · Schnellformeln (Gegenprobe, `impedance-engine.js`)

Unverändert aus 0.4.2: Hammerstad–Jensen (Microstrip), Wheeler (symmetrische Stripline), Cohn mit Wheeler-Dickenskalierung (gekoppelte Stripline), IPC-2141A-Kopplungsfaktor 0,48·e^(−0,96·S/H) (gekoppelte Microstrip). Die Oberfläche zeigt sie neben dem Feldsolver, wo sie anwendbar sind.

**Gemessene Abweichung der Schnellformeln vom Feldsolver** (FR-4, εr 4,2, T = 35 µm, H = 0,18 mm wenn nicht anders angegeben):

| Fall | Schnellformel − Feldsolver |
|---|---|
| Microstrip ohne Maske | +0,3 % |
| Microstrip mit 10 µm / 25 µm Maske (εr 3,3 / 3,5) | +2,4 % / +4,7 % (Maske fehlt in der Formel) |
| Diff. Microstrip, S/H 0,8 … 2,8 | −0,3 … +2,1 % |
| Diff. Microstrip, eng (S/H 0,44) | +5,2 % |
| Diff. Microstrip mit 25 µm Maske | +10,1 % |
| Symmetrische Stripline | +0,1 % |
| Diff. Stripline T = 18 µm, S = 0,15 mm | +4,8 % |
| Diff. Stripline T = 35 µm, S = 0,10 mm | +12,2 % |

**Korrektur gegenüber 0.4.2:** Dort stand für die differenzielle Stripline „+0,4 … +3,4 % gegen 2D-FD“. Die Skalierung beider Moden mit dem Dickenfaktor der Einzelleitung erfasst die Kopplung über die Leiterflanken nicht; bei 35 µm Kupfer und engem Abstand liegt Zodd dadurch 4–12 % zu hoch. Bestätigt mit Cohns Formel für dicke Streifen (Gleichtakt stimmt auf < 1 %, Gegentakt weicht ab). Der Referenzwert 53,42 Ω im alten Stripline-Test war ebenfalls ≈ 2 % zu hoch (richtig ≈ 52,2 Ω).

## 3 · Toleranzen

`tolerance()` variiert W, S, G, H (alle Dielektrika bis zur Referenz), T (Signalkupfer) und Dk einzeln um ± ihre Toleranz (Prozent oder µm) auf dem schnellen Gitter, skaliert mit dem Verhältnis normal/schnell der Nennlage, und rechnet danach die zwei ungünstigsten Eckfälle explizit. Annahmen: Schwankungen unabhängig, Impedanz monoton in jeder Größe. RSS = √Σ((Z₊ − Z₋)/2)². Keine statistische Ausbeute.

## 4 · Was nicht gerechnet wird

- Dispersion, Leiter- und Dielektrikumsverluste über der Frequenz, Rauheit (Pro-Plan, siehe `docs/FREE-PRO.md`).
- Ätzflanken, Harzanreicherung, Glasgewebe-Effekt.
- Stoßstellen, Vias, Übergänge, reale Flächenabdeckung aus dem Layout.
- Werkstoffwerte sind Eingaben. Für eine Fertigungsvorgabe die Werte mit dem Leiterplattenhersteller abstimmen.

## Quellen

- E. Hammerstad, Ø. Jensen: „Accurate Models for Microstrip Computer-Aided Design“, IEEE MTT-S 1980; Umsetzung nach [Qucs Technical Papers](https://qucs.github.io/tech/node75.html).
- S. B. Cohn: „Characteristic Impedance of the Shielded-Strip Transmission Line“, IRE Trans. MTT 1954; „Shielded Coupled-Strip Transmission Line“, IRE Trans. MTT 1955.
- B. C. Wadell: *Transmission Line Design Handbook*, Artech House 1991, §3.5–3.6 (Wheeler-Stripline, Cohn dicke Streifen).
- IPC-2141A: *Design Guide for High-Speed Controlled Impedance Circuit Boards* (Kopplungsfaktor diff. Microstrip).
