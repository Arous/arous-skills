#!/usr/bin/env python3
"""Chromium integration test; the fixture is copied, never modified in place."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

from playwright.sync_api import sync_playwright, expect

SKILL = Path(__file__).resolve().parents[1]
DEFAULT_REPORT = Path.home() / '.gemini/antigravity-cli/brain/c4f3ea64-ff91-4f32-93b8-9fb0bbdd727b/narrative-ontology-architecture-report.html'


def inject(path):
    subprocess.run(['node', str(SKILL / 'scripts/inject-feedback-ui.mjs'), str(path)], check=True, capture_output=True, text=True, shell=False)


def main():
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_REPORT
    with tempfile.TemporaryDirectory(prefix='arous-feedback-', dir='/tmp') as temp:
        report = Path(temp) / 'report.html'
        shutil.copyfile(source, report)
        inject(report)
        once = report.read_bytes()
        inject(report)
        assert report.read_bytes() == once, 'Second injection changed bytes'
        assert once.count(b'<!-- arous-viz-arch:feedback-ui -->') == 1
        assert once.count(b'<style data-arous-feedback-style>') == 1
        assert once.count(b'<script data-arous-feedback-script>') == 1
        print('PASS feedback injection is byte-idempotent after two runs')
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
                ('section.panel table tbody tr', 'Table Row'),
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
                storage = page.evaluate('JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith("arous-viz-arch:feedback:"))))')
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
                if kind == 'Table Row':
                    assert 'row 2:' in entry['componentLabel']
                locations.append(entry)
                texts.append(text)
            print('PASS exact locations: SVG node, table row, image coords, edge, step, callout, checklist, list item')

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
            for heading in ['Panel', 'Block', 'Component Type', 'Target / Node / Edge / Row / Coords', 'Excerpt', 'Selector', 'Requested Change / Comment']:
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
            assert errors == [], errors
            print('PASS feedback UI: 0 console errors; 0 page errors')
            browser.close()
    print('PASS feedback UI: temporary files removed')


if __name__ == '__main__':
    main()
