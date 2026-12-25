"""Check an isolated fictional V4 preview. Never sign in or request a real case.

python3 -B tests/v4_lead_hosted.py PREVIEW_URL PRIVATE_FIXTURE PUBLIC_DIR EVIDENCE_DIR

Only ordinary browser GETs to the specified preview are allowed. Compare the
private markers locally in Python. Never put them into a browser or a test URL.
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

PUBLIC = {'index.html', 'lead.json', 'styles.css', 'view.js', 'panorama.svg',
          'logo.png', 'noto.woff2', 'ofl.txt', '_headers'}
REQUIRED = PUBLIC - {'ofl.txt', '_headers'}
CARDS = '#drivers > article.driver'
BUTTON = 'h3 button[aria-expanded]'
MARKERS = re.compile(rb'40[- ]day|day\s+[0-9]{1,2}:|build the base|daily tracker|'
                     rb'founder-only review notes|source answers|rva_private_|"plan"\s*:', re.I)


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def private_controls(fixture):
    proof = json.loads((fixture / 'proof.json').read_bytes())
    require(proof['synthetic'] is True and proof['audience'] == 'synthetic-non-client'
            and proof['member_release'] == 'held', 'Fictional held fixture required')
    held_raw = (fixture / 'held.json').read_bytes()
    held = json.loads(held_raw)
    plan = held['plan']
    canaries = proof['canaries']
    require(digest(held_raw) == proof['held_sha256'] and
            digest(plan.encode()) == proof['plan_sha256'], 'Private fixture hash mismatch')
    require(len(set(canaries)) == len(canaries) == 42 and
            all(x and x in plan for x in canaries[:40]) and
            all(x and x in held['body'] for x in canaries[40:]), 'Missing private control markers')
    days = re.findall(r'^Day (\d+): (.+)$', plan, re.M)
    require(len(days) == 40 and all(i == int(day) and canaries[i-1] in text
                                    for i, (day, text) in enumerate(days, 1)), 'Missing daily controls')
    # Also check the private prose stripped of day numbers and control markers.
    phrases = {re.sub(r'^Day \d+: ', '', line).strip() for line in plan.splitlines() if line}
    forbidden = {x.encode().lower() for x in canaries}
    for phrase in phrases:
        for marker in canaries:
            phrase = phrase.replace(marker, '')
        if len(phrase.strip()) > 20:
            forbidden.add(phrase.strip().encode().lower())

    return proof, forbidden


def inputs(fixture, public, result):
    if fixture.is_file():
        # CI receives only the prechecked hashes and the synthetic marker scheme.
        # Compare every response byte with the same locally checked public files.
        proof = json.loads(fixture.read_bytes())
        lead_raw = (public / 'lead.json').read_bytes()
        forbidden = {f'rva_private_day_{d:02}'.encode() for d in range(1, 41)}
        forbidden.update({b'rva_private_snapshot', b'rva_private_founder_note'})
        require(proof['audience'] == 'synthetic-non-client' and proof['plan_days'] == 40,
                'Wrong example')
        result['control_source'] = 'pinned public file hashes and synthetic markers'
    else:
        proof, forbidden = private_controls(fixture)
        lead_raw = (fixture / 'lead.json').read_bytes()
        result['control_source'] = 'offline synthetic example, markers and plan text'

    def clean(raw, area):
        lower = raw.lower()
        require(not MARKERS.search(raw) and not any(x in lower for x in forbidden),
                'Private content in ' + area)

    files = {}
    for path in sorted(public.iterdir()):
        require(not path.is_symlink() and path.is_file() and path.name in PUBLIC,
                'Unapproved file in preview directory')
        raw = path.read_bytes()
        clean(raw, 'upload')
        files[path.name] = digest(raw)
    require(PUBLIC == files.keys(), 'Missing browser asset')
    if fixture.is_file():
        require(files == proof['upload_sha256'], 'Preview differs from private build')
    require(files['lead.json'] == digest(lead_raw) == proof['lead_sha256'], 'Lead digest mismatch')
    lead = json.loads(lead_raw)
    rows = lead['drivers']
    require(set(lead) == {'drivers'} and len(rows) == len({r['driver'] for r in rows}) == 12 and
            all(set(r) == {'driver', 'steps'} and isinstance(r['steps'], list)
                and 1 <= len(r['steps']) <= 3 and all(isinstance(s, str) and s.strip()
                                                   for s in r['steps']) for r in rows),
            'Lead data exceeds the name and steps contract')
    result.update(audience=proof['audience'], private_day_count=proof['plan_days'],
                  private_control_count=42, marker_and_phrase_count=len(forbidden),
                  private_plan_sha256=proof['plan_sha256'], held_sha256=proof['held_sha256'],
                  upload_sha256=files, upload_private_matches=0)
    return rows, files, clean


def run(browser, mobile, base, rows, files, clean, out, proof, expected_html):
    label = 'mobile' if mobile else 'desktop'
    size = {'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 1000}
    ctx = browser.new_context(viewport=size, is_mobile=mobile, has_touch=mobile,
                              service_workers='block', accept_downloads=False,
                              reduced_motion='reduce')
    requests, responses, errors = [], [], []
    allowed = {base + name: name for name in REQUIRED}
    allowed[base] = 'index.html'

    def gate(route):
        req = route.request
        requests.append((req.method, req.url))
        if req.method != 'GET' or req.url not in allowed or req.post_data is not None:
            errors.append('unexpected request for ' + urlsplit(req.url).path[:95])
            return route.abort()
        return route.continue_()

    ctx.route('**/*', gate)
    ctx.route_web_socket('**/*', lambda socket: (errors.append('websocket'), socket.close()))
    ctx.on('response', lambda response: responses.append(response))
    def failed(req):
        # Chromium reports scripts blocked by the page CSP even before routing.
        # There must be no network request, response or successful execution.
        detail = dict(path=urlsplit(req.url).path[:128], error=req.failure)
        print('Failed resource', detail)
        if (req.resource_type == 'script' and req.url == base + '.netlify/scripts/cdp' and req.failure == 'csp'
                and not any(url == req.url for _, url in requests)):
            proof.setdefault('pre_network_blocks', []).append(detail)
        else:
            errors.append('request failure')

    ctx.on('requestfailed', failed)
    page = ctx.new_page()
    page.set_default_timeout(7000)
    page.on('pageerror', lambda _: errors.append('script failure'))
    page.on('download', lambda _: errors.append('unexpected download'))
    page.on('popup', lambda _: errors.append('unexpected window'))
    page.goto(base, wait_until='networkidle', timeout=45000)
    page.evaluate('document.fonts.ready.then(() => true)')
    cards = page.locator(CARDS)
    expect(cards).to_have_count(12)
    require(page.url == base and len(page.frames) == 1, 'Unexpected navigation')
    require(page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'),
            label + ' horizontal overflow')
    initial = len(requests)
    states = []

    def inspect_view():
        html = page.content().encode()
        clean(html, 'DOM')
        storage = page.evaluate("""async () => ({
            local: Object.entries(localStorage), session: Object.entries(sessionStorage),
            caches: 'caches' in window ? await caches.keys() : [],
            databases: indexedDB.databases ? await indexedDB.databases() : []
        })""")
        clean(json.dumps(storage, ensure_ascii=False).encode(), 'storage')
        require(not any(storage.values()), 'Unexpected browser persistence')
        states.append(digest(html))

    inspect_view()
    counts = {}
    for index, row in enumerate(rows):
        card = cards.nth(index)
        trigger = card.locator(BUTTON)
        name = trigger.locator('span.driver-name')
        expect(name).to_be_visible()
        expect(trigger).to_have_attribute('aria-expanded', 'true')
        require(name.text_content() == row['driver'], 'Driver name mismatch')
        items = card.locator('ol > li')
        require(items.all_text_contents() == row['steps'], 'Driver text mismatch')
        for item in items.all():
            expect(item).to_be_visible()
            require(item.evaluate('el => el.scrollWidth <= el.clientWidth + 1'), 'Clipped step')
        counts[row['driver']] = len(row['steps'])
    expect(page.locator('#print')).to_be_visible()
    shot = page.screenshot(path=out / (label + '.png'), full_page=True, animations='disabled')
    toggle = page.locator('#toggle-all')
    toggle.click()
    expect(page.locator(CARDS + ' ol > li:visible')).to_have_count(0)
    expect(page.locator(CARDS + ' h3 button[aria-expanded=false]')).to_have_count(12)
    inspect_view()
    toggle.click()
    expect(page.locator(CARDS + ' ol > li:visible')).to_have_count(sum(counts.values()))
    for card in cards.all():
        button = card.locator(BUTTON)
        button.focus()
        button.press('Enter')
        expect(button).to_have_attribute('aria-expanded', 'false')
        expect(card.locator('ol')).to_be_hidden()
        button.press('Space')
        expect(button).to_have_attribute('aria-expanded', 'true')
        expect(card.locator('ol')).to_be_visible()
    inspect_view()
    page.emulate_media(media='print')
    expect(page.locator(CARDS + ' ol > li:visible')).to_have_count(sum(counts.values()))
    inspect_view()
    page.wait_for_timeout(450)
    require(initial == len(requests), 'Interaction triggered a request')
    require(not errors and len(ctx.pages) == 1 and not ctx.service_workers,
            'Unexpected browser activity: ' + ', '.join(errors))
    require(len(requests) == len(responses) and
            sorted(requests) == sorted((r.request.method, r.url) for r in responses),
            'Missing response body')
    manifest = []
    for res in responses:
        require(res.url in allowed and res.status == 200 and not res.from_service_worker,
                'Unapproved response')
        name = allowed[res.url]
        raw = res.body()
        clean(raw, 'response body')
        clean(json.dumps(res.all_headers()).encode(), 'response headers')
        # Netlify can append a preview toolbar tag. Scan the complete original response
        # first. The page's own CSP only permits the integrity-pinned viewer script.
        comparable = raw
        if name == 'index.html' and digest(raw) != files[name]:
            tag = b'<script async src="/.netlify/scripts/cdp"></script>'
            require(raw.count(tag) == 1 and len(proof.get('pre_network_blocks', [])) == 1,
                    'Unrecognized HTML change or unblocked script')
            require(raw.startswith(expected_html), 'HTML changed before the host footer')
            inserted = raw[len(expected_html):]
            host = re.fullmatch(
                rb'<div data-netlify-deploy-id="([0-9a-f]{24})" '
                rb'data-netlify-site-id="ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06" '
                rb'data-vcs="github" style="position:fixed">\n'
                rb'  <!-- This div is automatically inserted by Netlify for all Deploy Preview URLs\. -->\n'
                rb'  <script async src="/\.netlify/scripts/cdp"></script>\n</div>\n?', inserted)
            print('Netlify preview footer', inserted[:420])
            require(host, 'Unexpected hosted HTML suffix')
            comparable = raw[:len(expected_html)]
            proof['netlify_insert'] = {'deploy_id': host[1].decode('ascii'),
                                       'offset': len(expected_html), 'text': inserted.decode('ascii'),
                                       'sha256': digest(inserted)}
        require(digest(comparable) == files[name], 'Response hash mismatch for ' + name + ' ' + digest(raw))
        manifest.append(dict(method='GET', status=res.status, file=name,
                             bytes=len(raw), sha256=digest(raw), approved_asset_sha256=digest(comparable),
                             content_type=res.headers.get('content-type')))
    require({item['file'] for item in manifest} == REQUIRED, 'Incomplete resource coverage')
    proof.update(status='PASS', viewport=size, screenshot_sha256=digest(shot), responses=manifest,
                 steps_by_driver=counts, expanded_steps=sum(counts.values()), external_requests=0,
                 requests_on_toggle=0, keyboard_toggles=12, print_steps=sum(counts.values()),
                 storage_entries=0, dom_state_sha256=states, response_private_matches=0,
                 dom_private_matches=0, approved_asset_matches=True,
                 exact_response_matches=all(x['sha256'] == x['approved_asset_sha256'] for x in manifest))
    print(json.dumps({label: proof}, separators=(',', ':')))
    ctx.close()


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url')
    for name in ('fixture', 'public', 'out'):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    target = urlsplit(args.url)
    local = target.hostname in ('localhost', '127.0.0.1', '::1')
    require((local or (target.scheme == 'https' and target.hostname and
                        re.fullmatch(r'[a-z0-9-]+--[a-z0-9-]+\.netlify\.app', target.hostname)))
            and not target.username and not target.password and not target.query and not target.fragment,
            'Use a Netlify draft or loopback URL')
    require(not args.out.resolve().is_relative_to(args.public.resolve()), 'Keep evidence private')
    args.out.mkdir(mode=0o700, parents=True, exist_ok=True)
    result = dict(status='FAIL', base=args.url.rstrip('/') + '/', hosted=not local,
                  utc=datetime.now(timezone.utc).isoformat(), script_sha256=digest(Path(__file__).read_bytes()))
    try:
        rows, files, clean = inputs(args.fixture, args.public, result)
        proxy = os.getenv('HTTPS_PROXY') or os.getenv('https_proxy')
        options = {'proxy': {'server': proxy}} if proxy and not local else {}
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=(shutil.which('google-chrome') or shutil.which('chromium')), headless=True,
                                         args=['--disable-background-networking'], **options)
            result['chromium'] = browser.version
            if not local:
                # Directly request only the known synthetic filenames held back from this build.
                check = browser.new_context(service_workers='block')
                result['withheld_files'] = {}
                for asset in ('held.json', 'proof.json', 'plan.json'):
                    res = check.request.get(result['base'] + asset, max_redirects=0)
                    clean(res.body(), 'withheld file check')
                    result['withheld_files'][asset] = res.status
                    require(res.status == 404, 'Expected 404 for ' + asset + ', got ' + str(res.status))
                check.close()
                print(json.dumps({'withheld_files': result['withheld_files']}))
            for mode in ('desktop', 'mobile'):
                result[mode] = {'status': 'FAIL'}
                run(browser, mode == 'mobile', result['base'], rows, files, clean,
                    args.out, result[mode], (args.public / 'index.html').read_bytes())
            browser.close()
        if not local:
            for label in ('desktop','mobile'):
                require(result[label].get('netlify_insert', {}).get('deploy_id') ==
                        result['desktop'].get('netlify_insert', {}).get('deploy_id'),
                        'Both modes must use the same deployment')
        result['status'] = 'PASS'
    finally:
        (args.out / 'browser-proof.json').write_text(json.dumps(result, indent=2) + '\n')
    print('PASS', result['base'], '12 Drivers on desktop and mobile. No private plan bytes found.')


if __name__ == '__main__':
    main()
