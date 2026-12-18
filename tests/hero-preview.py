from pathlib import Path
import json,sys
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

url=sys.argv[1]
out=Path(sys.argv[2])
out.mkdir(parents=True,exist_ok=True)
expected=["Chronic Health","Struggles Shouldn't","Define Your","Family's Future"]
rows=[]
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome')
    for mobile,widths in [(False,[1440,841,900,1024,1100,1101,1200,1280,1366,1536,1680,1920,2560]),(True,[390,320,360,375,414,430,431,480,768,840])]:
        height=844 if mobile else 900
        page=browser.new_page(viewport=dict(width=widths[0],height=height),is_mobile=mobile,has_touch=mobile)
        response=page.goto(url,wait_until='domcontentloaded',timeout=60000)
        print(response.status,page.url)
        assert response.ok and urlsplit(page.url).netloc==urlsplit(url).netloc
        page.wait_for_selector('#hero54-title',timeout=10000)
        page.wait_for_function("() => Array.from(document.styleSheets).some(s => s.href?.includes('header-glass.css'))",timeout=15000)
        page.evaluate('''async () => {
            await document.fonts.ready;
            await Promise.all([...document.querySelectorAll('#about img, .brand img')].map(i=>i.decode()));
        }''')
        for w in widths:
            page.set_viewport_size(dict(width=w,height=height))
            result=page.locator('#hero54-title').evaluate(r'''h=>{
                const walker=document.createTreeWalker(h,NodeFilter.SHOW_TEXT);
                let lines={}, overflow=false, box=h.getBoundingClientRect();
                while (walker.nextNode()){
                    const n=walker.currentNode;
                    for (const m of n.data.matchAll(/\S+/g)){
                        const range=document.createRange();
                        range.setStart(n,m.index);range.setEnd(n,m.index+m[0].length);
                        const r=range.getBoundingClientRect();
                        if (!lines[Math.round(r.top)] && Math.abs(r.left-box.left)>1) overflow=true;
                        (lines[Math.round(r.top)]??=[]).push(m[0]);
                        if(r.left<box.left-1||r.right>box.right+1||r.right>innerWidth||range.getClientRects().length!==1)overflow=true;
                    }
                }
                return {width:document.documentElement.clientWidth,innerWidth,raw:h.textContent,rendered:h.innerText.replace(/\s+/g,' ').trim(),lines:Object.values(lines).map(l=>l.join(' ')),overflow,size:getComputedStyle(h).fontSize,bottom:Math.ceil(box.bottom),url:location.href};
            }''')
            result['pass']=(result['raw']==result['rendered']==' '.join(expected) and result['lines']==expected and not result['overflow'] and result['width']==w)
            print(w,result['size'],result['pass'],result['lines'],result['bottom'])
            rows.append(result)
            if w==widths[0]:
                page.screenshot(path=out/('mobile.png' if mobile else 'desktop.png'))
        page.close()
    browser.close()
(out/'results.json').write_text(json.dumps(rows,indent=2))
sys.exit(int(any(not row['pass'] for row in rows)))
