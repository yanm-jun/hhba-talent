"""Real browser acceptance for HHBA's editorial homepage resources.
Checks desktop/mobile visual structure, link destinations and existing brand geometry.
Does not call private endpoints or depend on user accounts.
"""
import os
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE=os.environ.get("HHBA_BROWSER_URL","http://127.0.0.1:4173").rstrip("/")
OUT=Path(os.environ.get("HHBA_SCREENSHOT_DIR","tmp/home-resources-screens"))
OUT.mkdir(parents=True,exist_ok=True)

for _ in range(60):
    try:
        with urllib.request.urlopen(BASE+"/",timeout=2) as response:
            if response.status==200:
                break
    except Exception:
        time.sleep(.5)
else:
    raise AssertionError("Local Vite production preview is not responding")

with sync_playwright() as playwright:
    browser=playwright.chromium.launch(headless=True)
    for name,width,height in [("desktop",1440,900),("desktop-windows",1536,768),("desktop-wide",1920,1080),("mobile",390,844)]:
        context=browser.new_context(viewport={"width":width,"height":height},device_scale_factor=1,reduced_motion="reduce")
        page=context.new_page()
        page.goto(BASE+"/",wait_until="domcontentloaded")
        # The homepage intentionally displays a winter-internship modal on each visit.
        # Dismiss it only in the visual test, so the screenshot shows the requested section.
        page.locator("[data-winter-close]").click(timeout=15000)
        assert page.locator("[data-hhba-winter-modal]").count()==0, f"{name}: modal obscures visual acceptance"
        heading=page.locator(".hhba-public-hero h1")
        assert heading.inner_text().strip()=="你的未来，不止于此", f"{name}: approved hero headline missing"
        assert "发现真实的职业机会，了解劳动权益" in page.locator(".hhba-home-description").inner_text()
        # Assert actual computed layout; a CSS string alone can be overridden by
        # an older homepage stylesheet with identical selector specificity.
        proportions=page.evaluate("""() => {
            const headline=document.querySelector('.hhba-public-hero h1');
            const group=document.querySelector('.hhba-home-entry-grid');
            const cards=[...group.querySelectorAll('a.hhba-entry-card')];
            const textRange=document.createRange();
            textRange.selectNodeContents(headline);
            const title=textRange.getBoundingClientRect();
            const box=group.getBoundingClientRect();
            return {
                headlineSpacing:getComputedStyle(headline).letterSpacing,
                headlineWeight:getComputedStyle(headline).fontWeight,
                titleWidth:title.width,
                titleMiddle:title.x+title.width/2,
                groupWidth:box.width,
                groupMiddle:box.x+box.width/2,
                cardWidths:cards.map(card=>card.getBoundingClientRect().width),
                cardX:cards.map(card=>card.getBoundingClientRect().x)
            };
        }""")
        assert abs(proportions["titleMiddle"]-proportions["groupMiddle"])<=4, f"{name}: title/cards are not centered together: {proportions}"
        assert abs(proportions["cardWidths"][0]-proportions["cardWidths"][1])<=1, f"{name}: cards are not equal width: {proportions}"
        if name.startswith("desktop"):
            assert 845<=proportions["groupWidth"]<=855, f"{name}: card group should be approximately 850px: {proportions}"
            assert proportions["cardX"][1]>proportions["cardX"][0]+proportions["cardWidths"][0], f"{name}: cards should not overlap"
        else:
            assert proportions["groupWidth"]<=width, f"{name}: card group overflows screen"
        assert float(proportions["headlineSpacing"].replace('px',''))>0, f"{name}: headline still has negative tracking"

        # Capture first-fold layout at desktop/Windows/mobile sizes for visual QA.
        page.screenshot(path=str(OUT/f"{name}-hero.png"),animations="disabled")
        # Simulate the gutter used by Windows scrollbars during real desktop browsing.
        page.evaluate("document.documentElement.style.scrollbarGutter='stable'")
        section=page.locator(".hhba-home-workplace")
        section.wait_for(timeout=30000)
        assert section.locator("h2").inner_text().strip()=="让职业选择更有依据。"
        cards=section.locator("a.hhba-home-resource-card")
        assert cards.count()==2, f"{name}: expected two clearly separated resource cards"
        assert cards.nth(0).get_attribute("href")=="/rights/knowledge"
        assert cards.nth(1).get_attribute("href")=="/rights/guide"
        assert "20 个专题" in cards.nth(0).inner_text()
        assert "200 条原创建议" in cards.nth(1).inner_text()
        assert section.locator(".hhba-home-price-block").count()==0
        assert section.locator(".hhba-home-distribution-values").count()==0
        assert section.locator(".hhba-home-phase-grid").count()==0
        pledge=section.locator(".hhba-home-pledge")
        assert pledge.get_by_role("heading",name="每一份职业选择，都值得被认真守护。").count()==1
        assert pledge.locator('a[href="/commitment"]').count()==1
        assert "资金" not in pledge.inner_text()
        rects=[cards.nth(i).bounding_box() for i in range(2)]
        assert all(rects),f"{name}: missing card geometry"
        first,second=rects
        if name.startswith("desktop"):
            assert second["x"]>first["x"]+first["width"]-.5,f"{name}: cards should be side-by-side: {rects}"
        else:
            assert second["y"]>first["y"]+first["height"]-.5,f"{name}: cards should stack: {rects}"
        overflow=page.evaluate("""() => ({
          viewport: innerWidth, content: document.documentElement.clientWidth,
          html: document.documentElement.scrollWidth, body: document.body.scrollWidth
        })""")
        assert overflow["html"]<=overflow["content"]+2 and overflow["body"]<=overflow["content"]+2, f"{name}: horizontal overflow {overflow}"
        page.evaluate("window.scrollTo(10000,0)")
        assert page.evaluate("window.scrollX")<=1, f"{name}: page scrolls sideways"
        section.screenshot(path=str(OUT/f"{name}-home-resources.png"),animations="disabled")
        # Route integrity independent from any homepage popup or overlay.
        page.goto(BASE+"/rights/knowledge",wait_until="domcontentloaded")
        page.locator(".hhba-knowledge-search input").wait_for(timeout=20000)
        page.goto(BASE+"/rights/guide",wait_until="domcontentloaded")
        page.locator(".hhba-edition-cover").wait_for(timeout=20000)
        page.goto(BASE+"/commitment",wait_until="domcontentloaded")
        page.locator(".hhba-commitment-wall h1").wait_for(timeout=20000)
        assert page.locator(".hhba-commitment-photo").count()==3
        assert "40%" not in page.locator(".hhba-commitment-wall").inner_text()
        overflow_wall=page.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+2")
        assert overflow_wall,f"{name}: commitment wall has horizontal overflow"
        page.screenshot(path=str(OUT/f"{name}-commitment-wall.png"),full_page=True,animations="disabled")
        context.close()
        print(f"{name}: two real resource cards, brand pledge, commitment wall, public routes and responsive layout OK",flush=True)
    browser.close()
