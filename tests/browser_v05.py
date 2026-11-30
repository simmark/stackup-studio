"""End-to-end browser test for Stackup Studio 0.5 (real HTTP, Web Worker, service worker, offline).
Run: python3 tests/browser_v05.py [--shots DIR]
Needs: playwright for Python and a Chromium/Chrome binary (auto-detected).
"""
import contextlib, http.server, json, os, shutil, sys, tempfile, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SHOTS = Path(sys.argv[sys.argv.index('--shots') + 1]) if '--shots' in sys.argv else None
BIN = next((b for b in ['/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/chromium-browser'] if Path(b).exists()), None)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def serve():
    # Serve the repository under /stackup-studio/ like GitHub Pages.
    tmp = Path(tempfile.mkdtemp())
    (tmp / 'stackup-studio').symlink_to(ROOT, target_is_directory=True)
    handler = lambda *a, **k: Quiet(*a, directory=str(tmp), **k)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f'http://127.0.0.1:{srv.server_address[1]}/stackup-studio/', tmp

KICAD = '''(kicad_pcb (version 20240108) (generator "pcbnew")
(setup (stackup
(layer "F.Mask" (type "soldermask") (thickness 0.01) (epsilon_r 3.3))
(layer "F.Cu" (type "copper") (thickness 0.035))
(layer "dielectric 1" (type "core") (thickness 1.53) (material "FR4") (epsilon_r 4.5) (loss_tangent 0.017))
(layer "B.Cu" (type "copper") (thickness 0.035))
(layer "B.Mask" (type "soldermask") (thickness 0.01)))))'''

def idle(page):
    page.wait_for_timeout(120)
    page.evaluate('SimonlationImpedanceUI.whenIdle()')

def main():
    srv, url, tmp = serve()
    checks = 0
    def ok(cond, msg):
        nonlocal checks
        assert cond, msg
        checks += 1
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, executable_path=BIN, args=['--no-sandbox', '--disable-dev-shm-usage'])
            ctx = b.new_context(viewport={'width': 1500, 'height': 1000}, accept_downloads=True, service_workers='allow')
            page = ctx.new_page(); errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
            page.on('dialog', lambda d: d.accept())
            page.goto(url + '#stackup', wait_until='networkidle')
            page.wait_for_function('!!window.SimonlationImpedanceUI && !!window.SimonlationStackup && !!window.SimonlationStudio')

            # --- stackup editor (carried over from 0.4 smoke test) ---
            ok(page.locator('#layerTable tr').count() == 9, 'default 4-layer table')
            ok(abs(page.evaluate('__stackupDebug.bodyThickness()') - 1.6) < 1e-9, 'body 1.6 mm')
            for n in [2, 6, 8, 4]:
                page.locator(f'[data-preset="{n}"]').click()
                ok(page.locator('#copperMetric').inner_text() == str(n), f'preset {n}')
            page.locator('#targetThickness').fill('1.8'); page.locator('#targetThickness').dispatch_event('change')
            page.locator('#fitTargetBtn').click()
            ok(abs(page.evaluate('__stackupDebug.bodyThickness()') - 1.8) < 1e-9, 'fit to 1.8')
            page.locator('#undoBtn').click(); ok(abs(page.evaluate('__stackupDebug.bodyThickness()') - 1.6) < 1e-9, 'undo')
            page.locator('#redoBtn').click(); ok(abs(page.evaluate('__stackupDebug.bodyThickness()') - 1.8) < 1e-9, 'redo')
            page.locator('#undoBtn').click()
            # project round trip
            before = page.evaluate('SimonlationStackup.getSnapshot()')
            with page.expect_download() as d: page.locator('#saveBtn').click()
            target = tmp / 'rt.stackup.json'; d.value.save_as(target)
            ok(d.value.suggested_filename.endswith('.stackup.json'), 'project export name')
            ok(json.loads(target.read_text()) == before, 'exported JSON equals state')
            page.locator('#projectName').fill('Modified'); page.locator('#projectName').dispatch_event('change')
            page.locator('#fileInput').set_input_files(str(target)); page.wait_for_timeout(150)
            ok(page.evaluate('SimonlationStackup.getSnapshot()') == before, 'import restores project')
            for kind, ext in [('svg', '.svg'), ('png', '.png'), ('csv', '.csv')]:
                page.locator('#exportBtn').click()
                with page.expect_download() as d: page.locator(f'[data-export="{kind}"]').click()
                ok(d.value.suggested_filename.endswith(ext), f'export {kind}')

            # --- impedance: field solver result equals the module result ---
            page.locator('#tab-impedance').click(); idle(page)
            ok(page.evaluate('SimonlationImpedanceUI.source()') == 'field', 'field solver result shown')
            same = page.evaluate('''() => { const s = SimonlationImpedanceUI.snapshot();
              const r = SimonlationFieldSolver.calculate({stackup: SimonlationStackup.getSnapshot(), signalId: s.signalId, kind: s.kind, coplanar: s.coplanar,
                 widthMM: s.widthMM, spacingMM: s.spacingMM, groundGapMM: s.groundGapMM}, {quality: s.quality, fields: false});
              return [r.z0, SimonlationImpedanceUI.result().z0]; }''')
            ok(abs(same[0] - same[1]) < 1e-9, f'worker result equals module {same}')
            ok(page.evaluate('SimonlationImpedanceUI.structure().structure') == 'microstrip', 'structure detected')
            z_single = same[1]
            # field view drawn
            px = page.evaluate('''() => { const c = document.getElementById('fieldCanvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
              const set = new Set(); for (let i = 0; i < d.length; i += 4 * 97) set.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); return [c.width, c.height, set.size]; }''')
            ok(px[0] > 200 and px[1] > 150 and px[2] > 50, f'field canvas has content {px}')
            ok('V/mm' in page.locator('#fieldLegend').inner_text(), 'legend shows |E| range')
            box = page.locator('#fieldCanvas').bounding_box()
            page.mouse.move(box['x'] + box['width'] * .5, box['y'] + box['height'] * .25)
            ok(page.locator('#fieldProbe').is_visible() and 'V/mm' in page.locator('#fieldProbe').inner_text(), 'probe tooltip')
            # differential pair, target search
            page.locator('[data-kind="diff"]').click(); idle(page)
            r = page.evaluate('SimonlationImpedanceUI.result()')
            ok(abs(r['zDiff'] - 2 * r['zOdd']) < 1e-9 and r['zEven'] > r['zOdd'], 'odd/even consistent')
            ok(page.locator('#impMainLabel').text_content() == 'Zdiff', 'headline label Zdiff')
            page.locator('#impTarget').fill('100'); page.locator('#impTarget').dispatch_event('change')
            page.locator('#impSolveBtn').click(); page.wait_for_timeout(200); idle(page)
            ok(abs(page.evaluate('SimonlationImpedanceUI.result().zDiff') - 100) < .1, 'solve W for 100 Ω')
            page.select_option('#impVary', 'spacing'); page.locator('#impTarget').fill('90'); page.locator('#impTarget').dispatch_event('change')
            page.locator('#impSolveBtn').click(); page.wait_for_timeout(200); idle(page)
            ok(abs(page.evaluate('SimonlationImpedanceUI.result().zDiff') - 90) < .1, 'solve S for 90 Ω')
            page.locator('[data-field-mode="even"]').click(); page.locator('[data-field-qty="phi"]').click(); page.wait_for_timeout(100)
            ok('V' in page.locator('#fieldLegend').inner_text(), 'potential legend')
            # coplanar ground lowers Z
            page.locator('[data-kind="single"]').click(); idle(page)
            z_single = page.evaluate('SimonlationImpedanceUI.result().z0')
            page.locator('#impCoplanar').check(); idle(page)
            ok(page.locator('#impGroundField').is_visible(), 'G input visible')
            ok(page.evaluate('SimonlationImpedanceUI.result().z0') < z_single, 'GCPW below microstrip')
            ok('keine geschlossene Formel' in page.locator('#impCompare').inner_text(), 'no quick formula for GCPW')
            page.locator('#impCoplanar').uncheck(); idle(page)
            # sketch with click-to-edit
            page.locator('[data-imp-view="schematic"]').click(); page.wait_for_timeout(100)
            page.locator('#impSvg [data-edit=impWidth].imp-label-action').click()
            page.locator('#impFloatingEditor input').fill('0.19'); page.locator('#impFloatingEditor button').click(); idle(page)
            ok(abs(page.evaluate('SimonlationImpedanceUI.snapshot().widthMM') - .19) < 1e-9, 'sketch edit W')
            page.locator('[data-imp-view="field"]').click()
            with page.expect_download() as d: page.locator('#impExportBtn').click()
            doc = json.loads(Path(d.value.path()).read_text())
            ok(doc['schema'] == 'com.simonlation.impedance-result' and doc['source'] == 'field' and 'fields' not in doc['result'], 'result JSON')
            # stripline on a 6-layer board
            page.locator('#tab-stackup').click(); page.locator('[data-preset="6"]').click()
            page.locator('#tab-impedance').click()
            inner = page.evaluate("SimonlationStackup.getSnapshot().layers.filter(l=>l.type==='copper')[2].id")
            page.select_option('#impSignal', inner); idle(page)
            st = page.evaluate('SimonlationImpedanceUI.structure()')
            ok(st['structure'] in ('stripline', 'asym-stripline') and page.evaluate('SimonlationImpedanceUI.result().ok'), f'inner layer stripline {st["structure"]}')
            ok(any('etched away' in w for w in st['warnings']), 'skipped signal layer reported')

            # --- tolerances ---
            page.locator('#tab-tolerance').click(); page.wait_for_timeout(600); idle(page)
            t = page.evaluate('SimonlationImpedanceUI.tolerance()')
            ok(t['ok'] and t['min'] < t['nominal'] < t['max'], 'tolerance range')
            ok(page.locator('#impSensitivity .sensitivity-row').count() >= 4, 'sensitivity rows')

            # --- via fence ---
            page.locator('#tab-via').click(); page.wait_for_timeout(100)
            ok(page.locator('#viaSvg circle').count() > 0 and page.locator('#viaResults div').count() == 6, 'via fence')

            # --- keyboard, language, theme ---
            page.locator('#tab-via').focus(); page.keyboard.press('ArrowLeft')
            ok(page.evaluate('SimonlationStudio.current()') == 'tolerance', 'arrow-key tabs')
            page.locator('#langBtn').click(); page.locator('#tab-stackup').click()
            ok(page.locator('#panel-stackup h1').inner_text() == 'Layer stackup', 'English UI')
            page.locator('#langBtn').click(); page.locator('#themeBtn').click()
            ok(page.evaluate('document.documentElement.dataset.theme') == 'light', 'light theme')
            page.locator('#themeBtn').click()

            # --- KiCad import ---
            page.locator('#fileInput').set_input_files(files=[{'name': 'board.kicad_pcb', 'mimeType': 'text/plain', 'buffer': KICAD.encode()}])
            page.wait_for_timeout(150)
            ok(page.locator('#copperMetric').inner_text() == '2', 'KiCad import 2 layers')
            ok(page.evaluate("SimonlationStackup.getSnapshot().layers.filter(l=>l.type==='copper').map(l=>l.role)") == ['signal', 'ground'], 'KiCad roles estimated')
            ok('GND' in page.locator('#toast').inner_text(), 'estimated roles are reported')
            page.locator('#tab-impedance').click(); idle(page)
            ok(page.evaluate('SimonlationImpedanceUI.source()') == 'field', 'impedance works right after KiCad import')

            # --- offline: service worker caches solver and worker ---
            page.wait_for_function('navigator.serviceWorker && navigator.serviceWorker.controller !== null', timeout=20000)
            cached = page.evaluate('caches.open("simonlation-stackup-v0.5.0").then(c=>c.keys().then(a=>a.map(x=>new URL(x.url).pathname)))')
            for f in ['field-solver.js', 'field-worker.js', 'field-view.js', 'studio-shell.js', 'studio.css']:
                ok(any(x.endswith('/' + f) for x in cached), f'cached {f}')
            ctx.set_offline(True)
            page.reload(wait_until='domcontentloaded')
            page.wait_for_function('!!window.SimonlationImpedanceUI'); page.locator('#tab-impedance').click(); idle(page)
            ok(page.evaluate('SimonlationImpedanceUI.source()') == 'field', 'field solver offline')
            ctx.set_offline(False)
            ok(not errors, errors)
            ctx.close()

            # --- responsive: no horizontal overflow on any tab ---
            for w, h in [(1613, 1000), (1440, 900), (1280, 900), (820, 1024), (390, 844)]:
                c = b.new_context(viewport={'width': w, 'height': h}, service_workers='block')
                pg = c.new_page(); errs = []
                pg.on('pageerror', lambda e: errs.append(str(e)))
                pg.goto(url + '#impedance', wait_until='networkidle'); pg.wait_for_function('!!window.SimonlationImpedanceUI'); idle(pg)
                for tab in ['impedance', 'tolerance', 'via', 'stackup']:
                    pg.locator(f'#tab-{tab}').click(); pg.wait_for_timeout(120)
                    sw = pg.evaluate('document.documentElement.scrollWidth')
                    ok(sw <= w + 1, f'{w}px {tab}: horizontal overflow {sw}')
                    if SHOTS:
                        SHOTS.mkdir(parents=True, exist_ok=True); pg.screenshot(path=str(SHOTS / f'{w}-{tab}.png'), full_page=w < 900)
                ok(not errs, (w, errs))
                c.close()
            b.close()
    finally:
        srv.shutdown(); shutil.rmtree(tmp, ignore_errors=True)
    print(f'PASS browser 0.5: {checks} checks (editor, import/export, field solver in worker, diff/GCPW/stripline, target search, '
          'field view, sketch edit, tolerances, via fence, i18n/theme, offline service worker, 5 widths)')

if __name__ == '__main__':
    main()
