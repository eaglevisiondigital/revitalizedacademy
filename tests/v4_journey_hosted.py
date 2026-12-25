"""Run only against this isolated Journey preview with its synthetic access keys.

python3 -B tests/v4_journey_hosted.py PREVIEW_ORIGIN OUTPUT_DIRECTORY
node tests/v4-journey-local.mjs [OUTPUT_DIRECTORY] starts the loopback-only fixture.
Playwright records actual browser responses. It never fulfills a request.
"""
import argparse
import hashlib
import json
import os
import re
import shutil
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PROJECTION = ROOT / 'scripts/staging/v4-journey/lead.json'
PIN = '9529cd50e82cb532e41d555c94222858bd142acacfa24f2860c6cd556572cd6f'
ENDPOINT = '/.netlify/functions/journey-link'
ROUTE = '/journey/'
JS = '/journey/journey107.js'
CSS = '/journey/journey107.css'
LOGO = '/assets/images/revitalized-logo-dark-approved-v69.png'
LANDSCAPE = '/journey/panorama.svg'
RUNTIME = '/runtime-config.js'
ASSETS = {JS, CSS, LOGO, LANDSCAPE}
TOOLBAR = '/.netlify/scripts/cdp'
CARDS = '#cj-report-section #drivers > article.driver'
SPOOF = '&role=member&includePlan=true'
FORBIDDEN = re.compile(rb'rva_private_|private_plan|40[- ]day|day\s+\d{1,2}:|signed_url|storage_path|'
                       rb'client_message|source answers|build the base|daily tracker|founder-only review notes|'
                       rb'your\s+answers|which\s+device\s+habits\s+commonly\s+apply|whole\s+person\s+snapshot|'
                       rb'founder review only|device_habits|related answers used in this review|'
                       rb'"(?:plan|body|approved_snapshot|founder_approvals|lead_preview)"\s*:', re.I)


def require(value, message):
    if not value:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def clean(raw, where):
    require(not FORBIDDEN.search(raw), 'Unexpected private content in ' + where)


def inspect_body(path, raw):
    if path in ASSETS:
        require(raw == (ROOT / path[1:]).read_bytes(), 'Asset differs from the checkout ' + path)
    if path == JS:
        # Three literal labels occur once in the browser's validation expression.
        # Account for them only in this byte-matched script, never in a data response.
        labels = b'build the base|continue and review|daily tracker|revitalization plan|founder.only review notes|source answers'
        require(raw.count(labels) == 1, 'Unexpected validation text')
        raw = raw.replace(labels, b'', 1)
    clean(raw, path)


def check_api(raw, status, headers, expected, case):
    clean(raw, 'Journey response')
    clean(json.dumps(headers).encode(), 'Journey headers')
    require('no-store' in headers.get('cache-control', '').lower(), 'Cacheable Journey response')
    require('application/json' in headers.get('content-type', ''), 'Expected JSON')
    data = json.loads(raw)
    # Recheck values after decoding escaped strings.
    clean(json.dumps(data, ensure_ascii=False).encode(), 'decoded Journey')
    if case == 'invalid':
        require(status == 404 and 'error' in data and set(data) <= {'error', 'ok'},
                'Invalid key received Journey data')
    else:
        require(status == 200 and data.get('ok') is True and 'report' in data, 'Journey unavailable')
        require(data['report'] == expected, 'Incorrect report or extra field for ' + case)
    return {'status': status, 'sha256': sha(raw), 'bytes': len(raw),
            'report': 'exact names and steps' if expected else ('absent' if case == 'invalid' else 'null'),
            'cache_control': headers['cache-control'], 'private_matches': 0}


def inspect_view(page):
    clean(page.content().encode(), 'page')
    storage = page.evaluate("""async () => ({
        local: Object.entries(localStorage), session: Object.entries(sessionStorage),
        caches: 'caches' in window ? await caches.keys() : [],
        databases: indexedDB.databases ? await indexedDB.databases() : []
    })""")
    clean(json.dumps(storage, ensure_ascii=False).encode(), 'browser storage')
    require(not any(storage.values()), 'Unexpected stored data')
    require(page.locator('#cj-report-section a, [download], iframe, object, embed').count() == 0,
            'Document or link rendered')


def exercise(page, rows, out, label, proof):
    cards = page.locator(CARDS)
    counts = {}
    expect(cards).to_have_count(12)
    for i, row in enumerate(rows):
        card = cards.nth(i)
        button = card.locator('h3 button')
        expect(button).to_have_attribute('aria-expanded', 'true')
        expect(button.locator('.driver-name')).to_have_text(row['driver'])
        items = card.locator('ol > li')
        require(items.all_text_contents() == row['steps'], 'Changed recommendations')
        for item in items.all():
            expect(item).to_be_visible()
            require(item.evaluate('el => el.scrollWidth <= el.clientWidth + 1'), 'Clipped step')
        counts[row['driver']] = len(row['steps'])
    require(len(counts) == 12 and sum(counts.values()) == 24 and set(counts.values()) == {1, 2, 3},
            'Wrong Driver or step count')
    require(page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Overflow')
    expect(page.locator('#print')).to_be_visible()
    image = out / (label + '.png') if out else None
    if image:
        proof['screenshot'] = image.name
    proof['screenshot_sha256'] = sha(page.screenshot(path=image, full_page=True, animations='disabled'))
    toggle = page.locator('#toggle-all')
    visible = page.locator(CARDS + ' ol > li:visible')
    toggle.click()
    expect(visible).to_have_count(0)
    inspect_view(page)
    page.emulate_media(media='print')
    expect(visible).to_have_count(24)
    inspect_view(page)
    page.emulate_media(media='screen')
    expect(visible).to_have_count(0)
    toggle.click()
    expect(visible).to_have_count(24)
    for card in cards.all():
        button = card.locator('h3 button')
        button.press('Enter')
        expect(button).to_have_attribute('aria-expanded', 'false')
        expect(card.locator('ol')).to_be_hidden()
        button.press('Space')
        expect(button).to_have_attribute('aria-expanded', 'true')
        expect(card.locator('ol')).to_be_visible()
    inspect_view(page)
    proof.update(steps_by_driver=counts, expanded_steps=24, print_steps=24, keyboard_toggles=12)


def run(browser, base, lead, label, key, out, proof):
    mobile = label == 'mobile'
    size = {'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 1000}
    ctx = browser.new_context(viewport=size, is_mobile=mobile, has_touch=mobile,
                              service_workers='block', accept_downloads=False, reduced_motion='reduce')
    token = '?token=' + key * 64
    url = base + ROUTE + token + (SPOOF if label == 'spoof' else '')
    api = base + ENDPOINT + token
    expected = lead if key == 'a' else None
    requests, responses, errors = [], [], []
    allowed = {url, api, base + RUNTIME, base + LOGO, base + LANDSCAPE,
               base + CSS + '?v=113', base + JS + '?v=113'}

    def gate(route):
        req = route.request
        requests.append(req.url)
        if req.method != 'GET' or req.url not in allowed or req.post_data is not None:
            errors.append('unexpected request ' + urlsplit(req.url).path[:80])
            return route.abort()
        return route.continue_()

    def failed(req):
        if req.url == base + TOOLBAR and req.failure == 'csp' and req.url not in requests:
            proof['toolbar_blocked_before_network'] = True
        else:
            errors.append('request failure ' + urlsplit(req.url).path[:80])

    ctx.route('**/*', gate)
    ctx.route_web_socket('**/*', lambda socket: (errors.append('websocket'), socket.close()))
    ctx.on('response', lambda response: responses.append(response))
    ctx.on('requestfailed', failed)
    page = ctx.new_page()
    page.set_default_timeout(10000)
    page.on('pageerror', lambda _: errors.append('script failure'))
    page.on('download', lambda _: errors.append('download'))
    page.on('popup', lambda _: errors.append('unexpected window'))
    page.goto(url, wait_until='networkidle', timeout=45000)
    require(not errors, ', '.join(errors))
    require(page.url == url and len(page.frames) == 1, 'Unexpected navigation')
    expect(page.locator('#cj-error' if label == 'invalid' else '#cj-content')).to_be_visible()
    inspect_view(page)
    initial = len(requests)
    if label in ('desktop', 'mobile'):
        exercise(page, lead['drivers'], out, label, proof)
    elif expected:
        expect(page.locator(CARDS)).to_have_count(12)
    else:
        expect(page.locator('#cj-report-section')).to_be_hidden()
        expect(page.locator(CARDS)).to_have_count(0)
    page.wait_for_timeout(250)
    require(len(requests) == initial, 'Interactions triggered another request')
    require(not errors and len(ctx.pages) == 1 and not ctx.service_workers, ', '.join(errors))
    require(sorted(requests) == sorted(r.url for r in responses) and requests.count(api) == 1,
            'Unaccounted browser response or repeated API request')
    manifest = []
    for res in responses:
        path = urlsplit(res.url).path
        require(res.url in allowed and not res.from_service_worker, 'Unexpected response')
        raw = res.body()
        headers = res.all_headers()
        inspect_body(path, raw)
        clean(json.dumps(headers).encode(), 'response headers')
        if path == ENDPOINT:
            proof['api'] = check_api(raw, res.status, headers, expected, label)
        else:
            require(res.status == 200, 'Asset request failed ' + path)
            if base.startswith('http://127.0.0.1:'):
                file = 'journey/index.html' if path == ROUTE else path[1:]
                require(raw == (ROOT / 'journey-preview-dist' / file).read_bytes(),
                        'Served bytes differ from the isolated build ' + path)
                require('no-store' in headers.get('cache-control', '') and
                        "connect-src 'self'" in headers.get('content-security-policy', ''),
                        'Missing isolated build headers ' + path)
        if path == ROUTE:
            commit = re.search(rb'<meta name="preview-commit" content="(local|[0-9a-f]{40})">', raw)
            if commit:
                proof['commit'] = commit[1].decode('ascii')
            deploy = re.search(rb'data-netlify-deploy-id="([0-9a-f]{24})"', raw)
            if deploy:
                proof['deployment'] = deploy[1].decode('ascii')
        manifest.append(dict(method='GET', path=path, status=res.status, bytes=len(raw), sha256=sha(raw),
                             headers_sha256=sha(json.dumps(headers, sort_keys=True).encode())))
    required = {ROUTE, JS, CSS, RUNTIME, LOGO, ENDPOINT}
    if expected:
        required.add(LANDSCAPE)
    require(required <= {x['path'] for x in manifest}, 'Browser missed an asset')
    proof.update(status='PASS', viewport=size, responses=manifest, external_requests=0,
                 requests_on_interaction=0, storage_entries=0, response_private_matches=0, dom_private_matches=0)
    ctx.close()


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--local', action='store_true', help='Only accept the loopback test server')
    parser.add_argument('origin')
    parser.add_argument('out', type=Path, nargs='?')
    args = parser.parse_args()
    base = args.origin.rstrip('/')
    if args.local:
        require(re.fullmatch(r'http://127\.0\.0\.1:[1-9][0-9]{0,4}', base) and urlsplit(base).port,
                'Expected a loopback fixture port')
    else:
        require(re.fullmatch(r'https://deploy-preview-[0-9]+--revitalizedacademy\.netlify\.app', base),
                'Expected isolated test origin')
        require(args.out, 'Hosted checks require an output directory')
    require(sha(PROJECTION.read_bytes()) == PIN, 'Unexpected synthetic projection')
    lead = {'available': True, **json.loads(PROJECTION.read_bytes())}
    if args.out:
        args.out.mkdir(mode=0o700, parents=True, exist_ok=True)
    proof = dict(status='FAIL', origin=base, hosted=not args.local,
                 utc=datetime.now(timezone.utc).isoformat(), synthetic_projection_sha256=PIN,
                 verifier_sha256=sha(Path(__file__).read_bytes()))
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which('google-chrome') or shutil.which('chromium'),
                                         headless=True, args=['--disable-background-networking'])
            proof['chromium'] = browser.version
            cases = {'desktop': 'a', 'mobile': 'a', 'held': 'b', 'unrelated': 'c', 'invalid': '0', 'spoof': 'a'}
            for label, key in cases.items():
                proof[label] = {'status': 'FAIL'}
                run(browser, base, lead, label, key, args.out, proof[label])
            require(len({proof[key].get('deployment') for key in cases}) == 1, 'Mixed deploys')
            if args.local:
                commits = {proof[key].get('commit') for key in cases}
                require(len(commits) == 1 and None not in commits, 'Missing or mixed local builds')
                require(not any('deployment' in proof[key] for key in cases), 'Unexpected hosted build')
                proof['commit'] = commits.pop()
            # Also address the server directly. UI query stripping is insufficient evidence.
            direct = browser.new_context(service_workers='block')
            reply = direct.request.get(base + ENDPOINT + '?token=' + 'a' * 64 + SPOOF, max_redirects=0)
            proof['direct_spoof'] = check_api(reply.body(), reply.status, reply.headers, lead, 'direct spoof')
            proof['other_links'] = {}
            for label, key in [('expired', 'd'), ('revoked', 'e'), ('legacy_pdf', 'f')]:
                res = direct.request.get(base + ENDPOINT + '?token=' + key * 64, max_redirects=0)
                case = 'invalid' if label != 'legacy_pdf' else label
                proof['other_links'][label] = check_api(res.body(), res.status, res.headers, None, case)
            require(proof['direct_spoof']['sha256'] == proof['desktop']['api']['sha256'] ==
                    proof['mobile']['api']['sha256'], 'Unexpected change to the response')
            # Only save this synthetic response after all scope and field checks pass.
            if args.out:
                (args.out / 'journey-response.json').write_bytes(reply.body())
            proof['private_paths'] = {}
            for path in ['/journey/plan.json', '/journey/held.json', '/scripts/staging/v4-journey/lead.json',
                         '/scripts/staging/v4-journey/store.mjs']:
                check = direct.request.get(base + path, max_redirects=0)
                require(check.status == 404, 'Unexpected response for ' + path)
                clean(check.body(), 'withheld file response')
                clean(json.dumps(check.headers).encode(), 'withheld file headers')
                proof['private_paths'][path] = check.status
            direct.close()
            browser.close()
            proof['status'] = 'PASS'
    finally:
        if args.out:
            (args.out / 'browser-proof.json').write_text(json.dumps(proof, indent=2) + '\n')
    if args.local:
        print('Loopback build', proof['commit'], 'Journey response SHA-256', proof['desktop']['api']['sha256'])
    print('PASS', base + ROUTE, 'desktop and mobile, 12 Drivers, 24 steps, no plan, held and unrelated hidden, invalid 404, spoof unchanged.')


if __name__ == '__main__':
    main()
