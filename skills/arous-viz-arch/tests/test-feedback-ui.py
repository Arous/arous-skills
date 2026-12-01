#!/usr/bin/env python3
"""Chromium integration test; the fixture is copied, never modified in place."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

from playwright.sync_api import sync_playwright, expect

SKILL = Path(__file__).resolve().parents[1]
MARKER = '<!-- arous-viz-arch:feedback-ui -->'
END_MARKER = '<!-- /arous-viz-arch:feedback-ui -->'


def synthetic_report():
    return r'''<!doctype html>
<html data-artifact="synthetic-report"><head><meta charset="utf-8">
<title>Portable report </body> context</title>
<style>
html{--panel:#fff;--ink:#202128;--rule-strong:#aaa;--accent:#3866cf;color-scheme:light}
html[data-theme=dark]{--panel:#181818;--ink:#eee;color-scheme:dark}
body{margin:0;padding:24px;background:var(--panel);color:var(--ink);font:14px system-ui}
header,.tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
section.panel{margin:24px 0;padding:16px;border:1px solid #888}
.tool-menu{position:relative}.menu-options{padding:8px;border:1px solid #888}
[hidden]{display:none!important}table{width:100%;border-spacing:12px}
td,th{padding:14px;text-align:left;border:1px solid #aaa}
#row-fallback{display:block;padding:20px}#row-fallback td{display:inline-block}
.steps li,.checklist li,.reasons li{padding:12px}.callout{padding:20px}
figure{margin:0}img{display:block;width:400px;max-width:100%;height:160px}
.sentinel::after{content:"</body> <!-- arous-viz-arch:feedback-ui -->";display:none}
</style></head><body>
<!-- </body> -->
<header><h1>Portable architecture report</h1><div class="tools">
<button data-theme-choice="dark">Dark</button><button data-theme-choice="light">Light</button>
<div class="tool-menu"><button data-style-toggle aria-expanded="false">Style</button>
<div class="menu-options" hidden><button data-style-choice="editorial">Editorial</button></div></div>
<div class="tool-menu export-menu"><button data-export-toggle aria-expanded="false">Export</button>
<div class="menu-options" hidden><button>HTML</button></div></div></div></header>
<main data-body="quoted > </body>" data-start="<!-- arous-viz-arch:feedback-ui -->" data-end='<!-- /arous-viz-arch:feedback-ui -->'>
<section id="answer" class="panel answer-panel"><header class="panel-head"><h2>Answer</h2></header>
<ul class="reasons"><li>Keep boundaries explicit.</li></ul></section>
<section id="diagram-panel" class="panel"><header class="panel-head"><h2>Architecture</h2></header>
<div id="diagram-block" data-block-type="diagram"><button class="explore-button">Explore</button>
<div class="diagram-preview"><svg width="400" height="160" viewBox="0 0 400 160">
<g id="root-node" data-node-id="root" data-node-label="Core">
<rect x="20" y="20" width="100" height="60" fill="#ccd8fa"/><text x="35" y="55">Core</text></g>
<path data-edge-id="root-to-store" data-edge-label="Write" data-edge-from="root" data-edge-to="store" d="M 140 50 H 280" stroke="#3866cf" stroke-width="6"/>
</svg></div></div><dialog>Diagram detail</dialog></section>
<section id="table-panel" class="panel"><header class="panel-head"><h2>Comparison</h2></header>
<div id="table-block" data-block-type="table"><table>
<thead><tr><th colspan="3">Group</th></tr><tr><th colspan="2">Name</th><th id="header-score">Score</th></tr></thead>
<tbody><tr id="data-row"><td id="cell-a" colspan="2">Alpha</td><td id="cell-b">Beta</td></tr>
<tr id="row-fallback"><td>Row-only target</td></tr></tbody></table></div></section>
<section id="image-panel" class="panel"><header class="panel-head"><h2>Chart</h2></header>
<div id="image-block" data-block-type="image"><figure><img alt="Embedded chart" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="><figcaption>Chart caption</figcaption></figure></div></section>
<section id="process-panel" class="panel"><header class="panel-head"><h2>Process</h2></header>
<div id="steps-block" data-block-type="steps"><ol class="steps"><li>Inspect input.</li></ol>
<table class="steps"><tbody><tr><td id="step-cell">Table step</td></tr></tbody></table></div>
<aside class="callout">Important boundary.</aside><ul class="checklist"><li><label><input type="checkbox"><span>Verify output.</span></label></li></ul></section>
</main>
<textarea hidden>literal </body> <!-- arous-viz-arch:feedback-ui --> <!-- /arous-viz-arch:feedback-ui --></textarea>
<xmp hidden>literal </body> <!-- arous-viz-arch:feedback-ui --> <!-- /arous-viz-arch:feedback-ui --></xmp>
<ScRiPt data-example='quoted "> </body>'>
window.template = "</body>";
window.boundary = "</scripture> </body>";
window.startMarker = "<!-- arous-viz-arch:feedback-ui -->";
window.endMarker = "<!-- /arous-viz-arch:feedback-ui -->";
document.querySelectorAll('[data-theme-choice]').forEach(button => button.onclick = () => { document.documentElement.dataset.theme = button.dataset.themeChoice; });
document.querySelectorAll('[data-export-toggle], [data-style-toggle]').forEach(button => button.onclick = () => {
  const expanded = button.getAttribute('aria-expanded') !== 'true';
  button.setAttribute('aria-expanded', String(expanded)); button.nextElementSibling.hidden = !expanded;
});
document.querySelector('[data-style-choice]').onclick = () => { document.documentElement.dataset.style = 'editorial'; document.querySelector('[data-style-toggle]').nextElementSibling.hidden = true; };
document.querySelector('.explore-button').onclick = () => document.querySelector('dialog').showModal();
</ScRiPt>
<script>
// <!--
window.doubleEscaped = "<script> literal </body> literal </script>";
// -->
window.scriptEscaped = true;
</script>
</body><!-- document tail: </body> -->
</html>'''


def inject_twice(path):
    original = path.read_bytes()
    inject(path)
    once = path.read_bytes()
    inject(path)
    assert path.read_bytes() == once, 'Second injection changed bytes'
    start = once.index((MARKER + '<style data-arous-feedback-style>').encode())
    end = once.index(END_MARKER.encode(), start) + len(END_MARKER)
    assert once[:start] + once[end:] == original, 'Original report bytes changed'
    assert once.count(b'<style data-arous-feedback-style>') == 1
    assert once.count(b'<script data-arous-feedback-script>') == 1


def saved_comments(page):
    return page.evaluate('JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith(\"arous-viz-arch:feedback:\" + location.pathname + \":\"))))')


def context_and_cell_regressions(page, temp):
    fixture = Path(temp) / 'contexts-and-cells.html'
    original = synthetic_report()
    fixture.write_text(original, encoding='utf-8')
    inject_twice(fixture)
    injected = fixture.read_text(encoding='utf-8')
    assert injected.index(MARKER + '<style data-arous-feedback-style>') < injected.index('</body><!-- document tail')
    assert injected.endswith('</body><!-- document tail: </body> -->\n</html>')
    page.goto(fixture.as_uri())
    assert page.evaluate('window.template') == '</body>'
    assert page.evaluate('window.boundary') == '</scripture> </body>'
    assert page.evaluate('window.startMarker') == MARKER
    assert page.evaluate('window.endMarker') == END_MARKER
    assert page.evaluate('window.scriptEscaped') is True
    assert page.locator('main').get_attribute('data-body') == 'quoted > </body>'
    assert page.locator('main').get_attribute('data-start') == MARKER
    assert page.locator('main').get_attribute('data-end') == END_MARKER
    expect(page.locator('[data-arous-copy-feedback]')).to_have_count(1)
    print('PASS HTML contexts: comment/script body literals, raw text, quoted attributes, literal markers, script escaping, original bytes, reinjection')

    editor = page.get_by_role('dialog', name='Component comment')
    labels = ['row 3, col 1 (Name): Alpha', 'row 3, col 3 (Score): Beta']
    for selector, label, text in zip(['#cell-a', '#cell-b'], labels, ['change Alpha cell', 'change Beta cell']):
        page.locator(selector).click(button='right', position={'x': 30, 'y': 20})
        expect(editor.get_by_role('textbox')).to_have_value('')
        expect(editor.locator('.arous-location')).to_contain_text(label)
        editor.get_by_role('textbox').fill(text)
        editor.get_by_role('button', name='Save', exact=True).click()
    comments = saved_comments(page)
    assert [entry['cssPath'] for entry in comments] == ['#cell-a', '#cell-b']
    assert [entry['componentLabel'] for entry in comments] == labels
    assert [entry['componentKind'] for entry in comments] == ['Table Cell', 'Table Cell']
    expect(page.locator('.arous-feedback-pin')).to_have_count(2)
    expect(page.get_by_role('button', name='Edit comment 1:', exact=False)).to_have_text('#1')
    expect(page.get_by_role('button', name='Edit comment 2:', exact=False)).to_have_text('#2')
    page.locator('[data-arous-copy-feedback]').click()
    expect(page.locator('.arous-toast')).to_contain_text('Copied Agent Feedback Prompt')
    prompt = page.evaluate('navigator.clipboard.readText()')
    for value in labels + ['#cell-a', '#cell-b', 'change Alpha cell', 'change Beta cell']:
        assert value in prompt, value
    page.locator('#header-score').click(button='right', position={'x': 30, 'y': 20})
    expect(editor.locator('.arous-location')).to_contain_text('Table Header Cell')
    expect(editor.locator('.arous-location')).to_contain_text('row 2, col 3: Score')
    editor.get_by_role('textbox').press('Escape')
    row = page.locator('#row-fallback')
    row.click(button='right', position={'x': 4, 'y': 4})
    expect(editor.locator('.arous-location')).to_contain_text('Table Row')
    editor.get_by_role('textbox').fill('change whole row')
    editor.get_by_role('button', name='Save', exact=True).click()
    assert saved_comments(page)[-1]['cssPath'] == '#row-fallback'
    page.locator('#step-cell').click(button='right', position={'x': 30, 'y': 20})
    expect(editor.locator('.arous-location')).to_contain_text('Step')
    editor.get_by_role('textbox').press('Escape')
    print('PASS distinct same-row cells, colspan-aware headers, empty second editor, separate pins/copied comments, header cell, direct row fallback, step priority')

    last_body = Path(temp) / 'last-body.html'
    prefix = '<html><body><p>One</p></body><p>Two</p>'
    suffix = '</BoDy  ><!-- trailing </body> -->'
    last_body.write_text(prefix + suffix, encoding='utf-8')
    inject_twice(last_body)
    assert last_body.read_text(encoding='utf-8').startswith(prefix + MARKER)
    assert last_body.read_text(encoding='utf-8').endswith(suffix)
    for index, raw in enumerate([
        '<!-- </body> -->',
        '<div title="</body>">No body</div>',
        '<script>window.template="</body>";</script>',
        '<style>p::after{content:"</body>"}</style>',
        '<textarea></body></textarea><title></body></title><xmp></body></xmp>',
    ]):
        missing = Path(temp) / f'missing-body-{index}.html'
        missing.write_text(raw, encoding='utf-8')
        try:
            inject(missing)
            raise AssertionError('Accepted a document without a genuine closing body')
        except subprocess.CalledProcessError as error:
            assert 'Expected a complete HTML report with a closing body tag.' in error.stderr
        assert missing.read_text(encoding='utf-8') == raw
    print('PASS last genuine closing body selected; fake-only body tags rejected without modifying input')


def script_and_encoding_regressions(page, temp):
    for index, (opener, inside_script) in enumerate([
        ('<!-->', True), ('<!--->', True), ('<!-->', False), ('<!--->', False),
    ]):
        prefix = '<!doctype html><html><body>'
        script = 'window.nested = "<script>"; window.ran = true;'
        source = prefix + ('<script>// ' + opener + '\n' + script if inside_script else opener + '<script>' + script)
        source += '\n</script><p id="after">After script</p></body></html>'
        fixture = Path(temp) / f'abrupt-comment-{index}.html'
        fixture.write_text(source, encoding='utf-8')
        inject_twice(fixture)
        page.goto(fixture.as_uri())
        assert page.evaluate('window.ran') is True
        assert page.evaluate('window.nested') == '<script>'
        expect(page.locator('#after')).to_have_text('After script')
        expect(page.locator('[data-arous-copy-feedback]')).to_have_count(1)
    print('PASS abrupt <!--> and <!---> in script/body: script executes, following paragraph survives, one Copy, byte-idempotent reinjection')

    invalid = Path(temp) / 'windows-1252.html'
    original = b'<!doctype html><html><head><meta charset="windows-1252"></head><body><p id="word">caf\xe9</p></body></html>'
    invalid.write_bytes(original)
    try:
        inject(invalid)
        raise AssertionError('Accepted invalid UTF-8')
    except subprocess.CalledProcessError as error:
        assert error.returncode == 1
        assert 'Unsupported character encoding: report HTML must be valid UTF-8.' in error.stderr
    assert invalid.read_bytes() == original

    bom_report = Path(temp) / 'utf8-bom.html'
    original = b'\xef\xbb\xbf' + '<!doctype html>\r\n<html><head><meta charset="utf-8"></head><body><p id="word">한글 café</p></body></html>\r\n'.encode('utf-8')
    bom_report.write_bytes(original)
    inject_twice(bom_report)
    assert bom_report.read_bytes().startswith(b'\xef\xbb\xbf')
    page.goto(bom_report.as_uri())
    expect(page.locator('#word')).to_have_text('한글 café')
    expect(page.locator('[data-arous-copy-feedback]')).to_have_count(1)
    print('PASS strict UTF-8: Windows-1252 rejected with exit 1 and unchanged bytes; BOM, Korean/accented text, CRLF and all original bytes preserved')


def inject(path):
    subprocess.run(['node', str(SKILL / 'scripts/inject-feedback-ui.mjs'), str(path)], check=True, capture_output=True, text=True, shell=False)


def main():
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    with tempfile.TemporaryDirectory(prefix='arous-feedback-', dir='/tmp') as temp:
        report = Path(temp) / 'report.html'
        if source:
            shutil.copyfile(source, report)
        else:
            report.write_text(synthetic_report(), encoding='utf-8')
        inject_twice(report)
        print('PASS feedback injection is byte-idempotent after two runs and preserves original bytes')
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            context = browser.new_context(viewport={'width': 1440, 'height': 1000}, device_scale_factor=2)
            context.grant_permissions(['clipboard-read', 'clipboard-write'])
            page = context.new_page()
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('console', lambda message: errors.append(message.text) if message.type == 'error' else None)
            page.goto(report.as_uri())
            page.evaluate('document.fonts.ready')
            copy = page.locator('[data-arous-copy-feedback]')
            expect(copy).to_have_count(1)
            assert copy.evaluate('el => el.nextElementSibling.matches(".tool-menu.export-menu")')
            copy.click()
            expect(page.locator('.arous-toast')).to_contain_text('No comments yet')
            print('PASS Copy is beside Export and explains zero-comment state')

            selectors = [
                ('.diagram-preview [data-node-id]', 'Node'),
                ('section.panel table tbody tr td', 'Table Cell'),
                ('figure img', 'Image / Figure'),
                ('.diagram-preview [data-edge-id]', 'Edge'),
                ('.steps > li', 'Step'),
                ('.callout', 'Callout'),
                ('.checklist li', 'Checklist Item'),
                ('.answer-panel .reasons li', 'List Item'),
            ]
            texts = []
            locations = []
            for index, (selector, kind) in enumerate(selectors):
                target = page.locator(selector).first
                target.scroll_into_view_if_needed()
                text = f'정확한 변경 {index + 1}: {kind} </textarea><script>throw 1</script>'
                if kind == 'Edge':
                    # A thin SVG path may not have a clickable bounding-box center.
                    point = target.evaluate('el => { const p = el.getPointAtLength(el.getTotalLength()/2); const q = new DOMPoint(p.x,p.y).matrixTransform(el.getScreenCTM()); return {x:q.x,y:q.y}; }')
                    page.mouse.click(point['x'], point['y'], button='right')
                else:
                    target.click(button='right', position={'x': 60 if kind == 'Checklist Item' else 12, 'y': 12})
                editor = page.get_by_role('dialog', name='Component comment')
                expect(editor).to_be_visible()
                expect(editor.locator('.arous-location')).to_contain_text(kind)
                editor.get_by_role('textbox').fill(text)
                if index == 0:
                    editor.get_by_role('textbox').press('Control+Enter')
                else:
                    editor.get_by_role('button', name='Save', exact=True).click()
                storage = saved_comments(page)
                entry = storage[-1]
                assert entry['componentKind'] == kind
                assert len(entry['excerpt']) <= 120
                assert target.evaluate('(el, selector) => el === document.querySelector(selector)', entry['cssPath'])
                panel = target.evaluate('el => { const p=el.closest("section.panel[id], .answer-panel"); return {id:p?.id, title:p?.querySelector(".panel-head h2, h2, h3")?.textContent.trim()}; }')
                assert entry['panelId'] == panel['id']
                assert entry['panelTitle'] == panel['title']
                if kind == 'Node':
                    assert target.get_attribute('data-node-id') in entry['componentLabel']
                    assert target.get_attribute('data-node-label') in entry['componentLabel']
                if kind == 'Image / Figure':
                    assert target.get_attribute('alt') in entry['componentLabel']
                    assert 'coords (' in entry['componentLabel'] and '%)' in entry['componentLabel']
                if kind == 'Edge':
                    assert target.get_attribute('data-edge-id') in entry['componentLabel']
                    assert target.get_attribute('data-edge-label') in entry['componentLabel']
                if kind == 'Table Cell':
                    assert 'row ' in entry['componentLabel'] and ', col ' in entry['componentLabel']
                locations.append(entry)
                texts.append(text)
            print('PASS exact locations: SVG node, table cell, image coords, edge, step, callout, checklist, list item')

            page.reload()
            expect(copy).to_have_text(f'Copy ({len(texts)})')
            expect(page.locator('.arous-feedback-pin')).to_have_count(len(texts))
            copy.click()
            expect(page.locator('.arous-toast')).to_contain_text('Copied Agent Feedback Prompt')
            prompt = page.evaluate('navigator.clipboard.readText()')
            assert prompt.startswith('# Agent Feedback Prompt')
            for entry, text in zip(locations, texts):
                for field in ['panelId', 'panelTitle', 'blockId', 'blockType', 'componentKind', 'componentLabel', 'excerpt', 'cssPath']:
                    assert entry[field] in prompt, (field, entry[field])
                assert text in prompt
            for heading in ['Panel', 'Block', 'Component Type', 'Target / Node / Edge / Cell / Row / Coords', 'Excerpt', 'Selector', 'Requested Change / Comment']:
                assert f'**{heading}**' in prompt
            print('PASS reload persistence and actual clipboard prompt preserve all comment texts and locations')

            page.evaluate('window.scrollTo(0,0)')
            page.locator('[data-theme-choice="dark"]').click()
            expect(page.locator('html')).to_have_attribute('data-theme', 'dark')
            page.screenshot(path=str(Path(temp) / 'dark.png'))
            page.locator('[data-theme-choice="light"]').click()
            expect(page.locator('html')).to_have_attribute('data-theme', 'light')
            page.locator('[data-export-toggle]').click()
            expect(page.locator('[data-export-toggle]')).to_have_attribute('aria-expanded', 'true')
            expect(page.locator('.export-menu .menu-options')).to_be_visible()
            page.locator('[data-export-toggle]').click()
            page.locator('[data-style-toggle]').click()
            expect(page.locator('[data-style-toggle]')).to_have_attribute('aria-expanded', 'true')
            page.locator('[data-style-choice="editorial"]').click()
            expect(page.locator('html')).to_have_attribute('data-style', 'editorial')
            page.locator('.explore-button').first.click()
            expect(page.locator('dialog[open]')).to_be_visible()
            page.keyboard.press('Escape')
            expect(page.locator('dialog[open]')).to_have_count(0)
            print('PASS native Export, Style, Theme, and diagram modal controls remain usable')

            node = page.locator(selectors[0][0]).first
            node.scroll_into_view_if_needed()
            node.click(button='right', modifiers=['Shift'], position={'x': 20, 'y': 20})
            expect(page.locator('.arous-feedback-popover')).to_be_hidden()
            # Dismiss the browser menu, then edit and delete through a real badge.
            page.keyboard.press('Escape')
            badge = page.get_by_role('button', name='Edit comment 1:', exact=False)
            badge.click()
            editor = page.get_by_role('dialog', name='Component comment')
            editor.get_by_role('textbox').fill('수정된 노드 의견')
            editor.get_by_role('button', name='Save', exact=True).click()
            badge.click()
            editor.get_by_role('button', name='Delete', exact=True).click()
            expect(copy).to_have_text(f'Copy ({len(texts) - 1})')
            print('PASS Shift+right-click stays native; badge editing and deletion renumber comments')

            # Force clipboard API rejection, but let the real browser execCommand copy.
            page.evaluate('Object.defineProperty(navigator.clipboard, "writeText", {configurable:true, value:() => Promise.reject(new Error("clipboard denied for fallback test"))})')
            copy.click()
            expect(page.locator('.arous-toast')).to_contain_text('Copied Agent Feedback Prompt')
            assert '수정된 노드 의견' not in page.evaluate('navigator.clipboard.readText()')
            assert texts[1] in page.evaluate('navigator.clipboard.readText()')
            print('PASS denied clipboard API uses working execCommand fallback')

            page.set_viewport_size({'width': 390, 'height': 844})
            row = page.locator('section.panel table tbody tr').first
            row.scroll_into_view_if_needed()
            row.click(button='right', position={'x': 20, 'y': 20})
            expect(editor).to_be_visible()
            rect = editor.bounding_box()
            assert 0 <= rect['x'] and rect['x'] + rect['width'] <= 390
            assert 0 <= rect['y'] and rect['y'] + rect['height'] <= 844
            page.screenshot(path=str(Path(temp) / 'mobile.png'))
            editor.get_by_role('textbox').press('Escape')
            expect(editor).to_be_hidden()
            visible_cannot_fit = page.locator('.diagram-fit-status').evaluate_all('els => els.filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden" && /cannot.fit|无法|不能|맞지|수 없/i.test(el.textContent)).map(el => el.textContent.trim())')
            assert visible_cannot_fit == [], visible_cannot_fit
            print('PASS narrow popover clamping, Esc cancellation, visible_cannot_fit=[]')

            generic = Path(temp) / 'generic.html'
            generic.write_text('<!doctype html><html><head><title>Generic report</title><style>html{color-scheme:dark}main{margin:80px 12px}</style></head><body><main><p>Standalone paragraph target</p></main></body></html>', encoding='utf-8')
            inject(generic)
            inject(generic)
            page.goto(generic.as_uri())
            expect(copy).to_have_text('Copy')
            assert copy.evaluate('el => getComputedStyle(el).position') == 'fixed'
            page.locator('main p').click(button='right')
            expect(editor).to_be_visible()
            expect(editor.locator('.arous-location')).to_contain_text('Paragraph')
            colors = editor.evaluate('el => ({text:getComputedStyle(el).color, background:getComputedStyle(el).backgroundColor})')
            assert colors['text'] != colors['background'], colors
            editor.get_by_role('textbox').fill('Generic paragraph change')
            editor.get_by_role('button', name='Save', exact=True).click()
            copy.click()
            expect(page.locator('.arous-toast')).to_contain_text('Copied Agent Feedback Prompt')
            generic_prompt = page.evaluate('navigator.clipboard.readText()')
            assert 'Generic paragraph change' in generic_prompt and 'Paragraph' in generic_prompt
            assert 'Standalone paragraph target' in generic_prompt
            print('PASS non-Archify fixed Copy fallback, paragraph targeting, path isolation, and dark system colors')
            context_and_cell_regressions(page, temp)
            script_and_encoding_regressions(page, temp)
            assert errors == [], errors
            print('PASS feedback UI: 0 console errors; 0 page errors')
            browser.close()
    print('PASS feedback UI: temporary files removed')


if __name__ == '__main__':
    main()
