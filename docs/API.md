# API · Stackup Studio 0.5

Alle Rechenkerne sind reine JavaScript-Module ohne DOM. Sie laufen im Browser (globales Objekt), im Web Worker und in Node (`require` setzt das Objekt auf `globalThis`).

```js
require('./field-solver.js');
const F = globalThis.SimonlationFieldSolver;
const r = F.calculate({ stackup, signalId: 'c1', kind: 'diff', widthMM: .12, spacingMM: .15 }, { quality: 'normal', fields: false });
// r.zDiff, r.zOdd, r.zEven, r.epsEffOdd, r.delayPsPerMM, r.structure, r.warnings …
```

## `SimonlationFieldSolver` (field-solver.js)

| Funktion | Zweck |
|---|---|
| `crossSection(input)` | baut aus Stackup + Geometrie die Querschnittsbeschreibung `xs` und erkennt die Struktur |
| `solve(xs, opts)` | löst einen beliebigen Querschnitt `xs` |
| `calculate(input, opts)` | `crossSection` + `solve`, flaches Ergebnis |
| `solveTarget(input, targetOhm, {vary, quality})` | Geometrie für eine Zielimpedanz (`vary`: `width`, `spacing`, `groundGap`, `ratio`) |
| `tolerance(input, limits, {nominal})` | Empfindlichkeiten und Grenzfälle |
| `fieldLines(fields, phi, {count})` · `contours(fields, phi, levels)` · `fieldMagnitude(fields, phi)` · `sampler(fields, phi)` | Nachbearbeitung für Bilder |

### Eingabe `input`

```js
{
  stackup,              // com.simonlation.stackup v1, Lagen von oben nach unten
  signalId,             // id der Kupferlage, auf der die Leitung liegt
  kind: 'single'|'diff',
  coplanar: false,      // true: Massefläche auf der Signallage im Abstand G (GCPW), über Vias mit der Referenz verbunden
  widthMM, spacingMM, groundGapMM
}
```

Die Struktur wird erkannt, nicht gewählt: Von der Signallage aus wird nach oben und unten bis zur nächsten Kupferlage mit Funktion `ground` oder `power` gesucht. Kupferlagen dazwischen gelten über/unter der Leitung als freigeätzt (Warnung). Ergebnis: `microstrip`, `embedded-microstrip`, `stripline` (Abstände ≤ 2 % verschieden) oder `asym-stripline`.

Modellannahmen: Lötstoppmaske konform (gleiche Dicke über Substrat und Leiter), Ätzzwischenräume innenliegender Lagen mit dem εr des angrenzenden Prepregs gefüllt, Leiter rechteckig.

### Optionen `opts`

- `quality`: `'fast'` (ein Gitter, ≈ 3–5 % zu niedrig, nur für relative Rechnungen), `'normal'` (zwei Gitter + Richardson-Extrapolation, Standard), `'fine'`; oder ein Objekt `{div, g, hMaxRel, extrapolate}`.
- `fields`: `false` spart Speicher, wenn kein Bild gebraucht wird.

### Ergebnis (Auszug)

```js
{ ok: true, structure: 'microstrip', kind: 'diff',
  zDiff, zOdd, zEven, zCommon, z0,          // Ω; z0 bei Paaren = √(Zodd·Zeven)
  epsEff, epsEffOdd, epsEffEven,            // effektive Permittivität
  delayPsPerMM, delayEvenPsPerMM, modalSkewPsPerMM,
  kb,                                        // Rückwärtskopplung (Zeven−Zodd)/(Zeven+Zodd)
  tanDeltaEff,                               // energiegewichtetes tan δ
  cPerM, lPerM,                              // nur Einzelleitung
  modes: { odd:{z, epsEff, cPerM, cAirPerM, lPerM, …}, even:{…} },
  mesh: { nodes, hFineMM, extrapolated }, meshUncertaintyPct, ms,
  referenceNames, hAboveMM, hBelowMM, referenceHeightMM, copperThicknessMM, maskMM,
  warnings: [ … ], method, modelClass: 'numerical',
  xs,                                        // die gelöste Querschnittsbeschreibung
  fields: { x, y, nx, ny, owner, nets, er, phi: { odd: Float32Array, even: Float32Array } } }
```

Fehler: `{ ok:false, error:'…' }` (englischer Text; die Oberfläche übersetzt).

### Querschnitt `xs` (für eigene Geometrien)

```js
{ units: 'mm',
  domain: { x0, x1, y0, y1 },                 // Rand ist geerdet
  dielectrics: [ { x0, x1, y0, y1, er, tand, name } ],   // spätere überschreiben frühere
  conductors:  [ { id, net: 'P'|'N'|'GND', x0, x1, y0, y1, name } ] }   // y0 = y1 erlaubt (Dicke null)
```

## `SimonlationFieldView` (field-view.js)

`render(canvas, result, {mode, quantity:'E'|'phi', lines, iso, theme, width, lang, layerLabels})` zeichnet maßstäblich (X = Y) und gibt einen Zustand für `probe(view, x, y)` zurück (Wert unter dem Zeiger).

## Worker-Protokoll (field-worker.js)

```js
worker.postMessage({ id: 1, op: 'calculate', input, opts });         // oder 'solveTarget' (+ target), 'tolerance' (+ limits)
worker.onmessage = e => { const { id, ok, result, error } = e.data; };   // Felder als übertragene Float32Arrays
```

## Oberfläche

- `SimonlationStackup.getSnapshot()` – aktuelles Projekt; Ereignis `simonlation:stackup-change` bei jeder Änderung.
- `SimonlationImpedanceUI.set({kind:'diff', widthMM:.12, …})`, `.result()`, `.source()` (`'field'|'quick'`), `.structure()`, `.tolerance()`, `.document()` (Export-JSON), `.whenIdle()` (Promise).
- `SimonlationStudio.registerTab(def)`, `.show(id)`, `.current()`; Ereignis `simonlation:tab`. Ein Link `…/#impedance` öffnet den Tab direkt.

```js
// Beispiel: ein zusätzlicher Tab (z. B. aus einem Pro-Modul)
SimonlationStudio.registerTab({
  id: 'loss', after: 'tolerance', label: { de: 'Verluste', en: 'Loss' },
  render(panel, ctx) { const r = ctx.impedance().result(); panel.textContent = `Zdiff ${r.zDiff.toFixed(1)} Ω`; }
});
```

## Kommandozeile

```bash
node tools/stackup-cli.js calc      --stackup board.stackup.json --layer F.Cu --kind diff --w 0.12 --s 0.15
node tools/stackup-cli.js target    --stackup board.stackup.json --layer F.Cu --kind diff --target 100 --vary spacing
node tools/stackup-cli.js tolerance --stackup board.stackup.json --layer F.Cu --w 0.25 --tol "w=10%,h=10%,t=10%,er=5%"
node tools/stackup-cli.js layers    --stackup board.stackup.json
```

Ohne `--stackup` rechnet die CLI mit dem eingebauten 4-Lagen-Beispiel. Exit-Code 2, wenn die Rechnung `ok:false` liefert.

## `SimonlationImpedance` (impedance-engine.js, Schnellformel)

Unverändert aus 0.4: `calculate({stackup, signalId, mode, widthMM, spacingMM})` mit `mode` `microstrip|diff-microstrip|stripline|diff-stripline`. Dient in 0.5 als Gegenprobe; Abweichungen siehe `docs/IMPEDANCE_MODELS.md`.
