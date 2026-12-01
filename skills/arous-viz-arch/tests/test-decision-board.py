#!/usr/bin/env python3
"""Offline decision-board E2E and renderer input-boundary checks."""
import copy
import json
from pathlib import Path
import subprocess
import tempfile

from playwright.sync_api import sync_playwright, expect

SKILL = Path(__file__).resolve().parents[1]
FIXTURE = {
    'title': '설계 결정 <script>throw new Error("unsafe title")</script>',
    'subtitle': '확정과 미확정 · 사용자 조건은 데이터입니다.',
    'decisions': [
        {
            'id': 'storage', 'version': '1', 'category': '데이터', 'status': 'settled',
            'title': '주 저장소', 'summary': '현재 PostgreSQL 사용',
            'rationale': '트랜잭션 경계를 유지합니다.', 'invariant': '테넌트 경계 유지',
            'currentOptionId': 'postgres',
            'options': [
                {'id': 'postgres', 'label': 'PostgreSQL', 'summary': '관계형 저장', 'recommended': True},
                {'id': 'sqlite', 'label': 'SQLite', 'summary': '단일 파일 저장', 'tradeOff': '동시 쓰기 제한'},
            ],
            'customPlaceholder': '스토리지 추가 조건',
        },
        {
            'id': 'deployment', 'version': '1', 'category': '운영', 'status': 'open',
            'title': '배포 방식', 'summary': '배포 대상을 선택하세요.',
            'rationale': '운영 부담과 격리를 비교합니다.', 'invariant': '비밀은 HTML에 포함하지 않기',
            'options': [
                {'id': 'local', 'label': '로컬 실행', 'summary': '운영 의존성 최소화', 'recommended': True, 'tradeOff': '원격 협업 제한'},
                {'id': 'cloud', 'label': '클라우드', 'summary': '원격 접근', 'tradeOff': '운영 비용'},
            ],
        },
    ],
}


def render(input_path, output_path, data, success=True):
    input_path.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
    result = subprocess.run(['node', str(SKILL / 'scripts/render-decision-board.mjs'), str(input_path), str(output_path)], capture_output=True, text=True, shell=False)
    assert (result.returncode == 0) == success, result.stderr
    return result


def main():
    with tempfile.TemporaryDirectory(prefix='arous-decisions-', dir='/tmp') as temp:
        input_path = Path(temp) / 'decisions.json'
        output_path = Path(temp) / 'board.html'
        render(input_path, output_path, FIXTURE)
        html = output_path.read_text(encoding='utf-8')
        assert len(html.encode('utf-8')) < 512 * 1024
        assert ':root' not in html and '100vh' not in html
        for token in ['background', 'foreground', 'card', 'card-foreground', 'muted', 'muted-foreground', 'primary', 'primary-foreground', 'secondary', 'secondary-foreground', 'accent', 'accent-foreground', 'border', 'input', 'ring', 'radius', 'font-sans', 'font-mono']:
            assert f'var(--{token},' in html, token
        print('PASS decision board: <512 KB, no :root token overrides, no 100vh, Orca token fallbacks')
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            context = browser.new_context(viewport={'width': 1040, 'height': 900}, device_scale_factor=2)
            context.grant_permissions(['clipboard-read', 'clipboard-write'])
            page = context.new_page()
            errors, network = [], []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('console', lambda message: errors.append(message.text) if message.type == 'error' else None)
            page.on('request', lambda request: network.append(request.url) if request.url.startswith(('http:', 'https:')) else None)
            page.goto(output_path.as_uri())
            expect(page.locator('h1')).to_have_text(FIXTURE['title'])
            expect(page.locator('#counters')).to_have_text('확정 1 · 변경 0 · 미확정 선택 0/1')
            page.get_by_role('button', name='변경·확정 프롬프트 복사', exact=True).click()
            expect(page.get_by_role('status')).to_contain_text('없습니다')
            settled = page.locator('[data-decision-id="storage"]')
            opened = page.locator('[data-decision-id="deployment"]')
            assert settled.locator('details').get_attribute('open') is None
            assert opened.locator('details').get_attribute('open') is not None
            expect(opened.get_by_text('추천', exact=True)).to_be_visible()
            expect(settled.get_by_text('확정', exact=True)).to_be_visible()
            settled.locator('summary').click()
            expect(settled.get_by_text('현재 확정', exact=True)).to_be_visible()
            settled.get_by_role('radio', name='SQLite', exact=True).check()
            settled_custom = '오프라인 우선; 매일 암호화 백업 <img src=x onerror="throw 1">'
            settled.get_by_role('textbox').fill(settled_custom)
            expect(settled.locator('.status-badge')).to_have_text('변경됨')
            expect(settled.get_by_role('button', name='주 저장소 초기화')).to_be_visible()
            opened.get_by_role('radio', name='로컬 실행', exact=True).check()
            expect(opened.locator('.status-badge')).to_have_text('선택됨')
            open_custom = '연구팀만 접근 허용\n월 비용 0원 유지'
            opened.get_by_role('textbox').fill(open_custom)
            expect(opened.locator('.status-badge')).to_have_text('커스텀')
            expect(page.locator('#counters')).to_have_text('확정 0 · 변경 1 · 미확정 선택 1/1')
            page.get_by_role('button', name='변경·확정 프롬프트 복사', exact=True).click()
            expect(page.get_by_role('status')).to_contain_text('복사했습니다')
            prompt = page.evaluate('navigator.clipboard.readText()')
            for text in ['# Decision & Customization Prompt', 'storage', 'deployment', 'Settled override', 'Open decision resolution', 'sqlite: SQLite — 단일 파일 저장', 'local: 로컬 실행 — 운영 의존성 최소화', settled_custom, '테넌트 경계 유지', '비밀은 HTML에 포함하지 않기']:
                assert text in prompt, text
            for line in open_custom.splitlines():
                assert f'> {line}' in prompt
            print('PASS settled alternative + custom conditions and open proposal + custom input reach actual clipboard exactly')

            page.reload()
            settled.locator('summary').click()
            expect(settled.get_by_role('textbox')).to_have_value(settled_custom)
            expect(opened.get_by_role('textbox')).to_have_value(open_custom)
            expect(settled.get_by_role('radio', name='SQLite', exact=True)).to_be_checked()
            expect(opened.get_by_role('radio', name='로컬 실행', exact=True)).to_be_checked()
            page.get_by_role('button', name='미확정 · 제안', exact=True).click()
            expect(settled).to_be_hidden()
            expect(opened).to_be_visible()
            page.get_by_role('button', name='데이터', exact=True).click()
            expect(settled).to_be_visible()
            expect(opened).to_be_hidden()
            page.get_by_role('button', name='변경됨만', exact=True).click()
            expect(settled).to_be_visible()
            expect(opened).to_be_visible()
            page.get_by_role('searchbox').fill('배포 방식')
            expect(settled).to_be_hidden()
            expect(opened).to_be_visible()
            page.get_by_role('searchbox').fill('존재하지 않는 항목')
            expect(page.locator('#empty')).to_be_visible()
            page.get_by_role('searchbox').fill('')
            page.get_by_role('button', name='전체', exact=True).click()
            page.get_by_role('button', name='모두 펼치기', exact=True).click()
            assert settled.locator('details').get_attribute('open') is not None
            page.get_by_role('button', name='모두 접기', exact=True).click()
            assert opened.locator('details').get_attribute('open') is None
            page.get_by_role('button', name='모두 펼치기', exact=True).click()
            print('PASS persistence, category/open/changed filters, keyword search, expand/collapse')

            settled.get_by_role('button', name='주 저장소 초기화').click()
            expect(settled.locator('.status-badge')).to_have_text('확정')
            expect(settled.get_by_role('textbox')).to_have_value('')
            expect(settled.get_by_role('radio', name='PostgreSQL', exact=True)).to_be_checked()
            opened.get_by_role('button', name='배포 방식 초기화').click()
            opened.get_by_role('textbox').fill('직접 선택만: LAN에서 실행')
            expect(opened.locator('.status-badge')).to_have_text('커스텀')
            page.get_by_role('button', name='변경·확정 프롬프트 복사', exact=True).click()
            prompt = page.evaluate('navigator.clipboard.readText()')
            assert '(custom only)' in prompt and '직접 선택만: LAN에서 실행' in prompt
            assert '## storage' not in prompt
            page.once('dialog', lambda dialog: dialog.accept())
            page.get_by_role('button', name='전체 초기화', exact=True).click()
            expect(opened.locator('.status-badge')).to_have_text('미확정')
            expect(page.locator('#counters')).to_have_text('확정 1 · 변경 0 · 미확정 선택 0/1')
            print('PASS per-card reset, custom-only open resolution, global reset, unchanged decisions excluded')

            # Persistence is versioned; old selections must not apply to revised decisions.
            settled.get_by_role('textbox').fill('old revision condition')
            revised = copy.deepcopy(FIXTURE)
            revised['decisions'][0]['version'] = '2'
            render(input_path, output_path, revised)
            page.reload()
            settled.locator('summary').click()
            expect(settled.get_by_role('textbox')).to_have_value('')
            expect(settled.locator('.status-badge')).to_have_text('확정')
            print('PASS decision version changes invalidate stale overrides')

            page.set_viewport_size({'width': 360, 'height': 780})
            page.get_by_role('button', name='모두 펼치기', exact=True).click()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            page.screenshot(path=str(Path(temp) / 'board-mobile.png'), full_page=True)
            assert network == [], network
            assert errors == [], errors
            print('PASS decision board: 360px no horizontal overflow; 0 external connections; 0 console errors; 0 page errors')
            browser.close()

        invalid = copy.deepcopy(FIXTURE)
        invalid['decisions'][0]['currentOptionId'] = 'missing'
        assert 'currentOptionId' in render(input_path, output_path, invalid, success=False).stderr
        invalid = copy.deepcopy(FIXTURE)
        invalid['decisions'][1]['id'] = 'storage'
        assert 'Duplicate decision ID' in render(input_path, output_path, invalid, success=False).stderr
        oversized = copy.deepcopy(FIXTURE)
        oversized['subtitle'] = '가' * (512 * 1024)
        assert 'smaller than 512 KB' in render(input_path, output_path, oversized, success=False).stderr
        empty = {'title': 'Empty', 'subtitle': '', 'decisions': []}
        render(input_path, output_path, empty)
        print('PASS renderer rejects unknown settled options, duplicate IDs, and oversized output; accepts empty boards')
    print('PASS decision board: temporary files removed')


if __name__ == '__main__':
    main()
