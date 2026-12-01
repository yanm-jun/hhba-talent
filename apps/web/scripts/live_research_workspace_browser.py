"""Chromium acceptance of the real HHBA three-view workspace component.
Only the test fixture supplies fake data. No real AI work or user account needed.
"""
import os
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE=os.environ.get("HHBA_BROWSER_URL","http://127.0.0.1:4173").rstrip("/")
OUT=Path(os.environ.get("HHBA_SCREENSHOT_DIR","tmp/live-research-workspace-screens"))
OUT.mkdir(parents=True,exist_ok=True)
for _ in range(60):
    try:
        with urllib.request.urlopen(BASE+"/scripts/qa-live-research-workspace.html",timeout=2) as r:
            if r.status==200:break
    except Exception:time.sleep(.4)
else:raise AssertionError("HHBA real component fixture did not start")
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True)
    for name,width,height in [("desktop",1536,768),("mobile",390,844)]:
        ctx=browser.new_context(viewport={"width":width,"height":height},device_scale_factor=1,reduced_motion="reduce")
        page=ctx.new_page()
        page.goto(BASE+"/scripts/qa-live-research-workspace.html",wait_until="domcontentloaded")
        expect(page.locator('[data-hhba-orb-present="true"]')).to_have_count(1)
        expect(page.get_by_role("tab",name="职业画像")).to_have_attribute("aria-selected","true")
        expect(page.get_by_text("核心能力与原始依据")).to_be_visible()
        page.locator(".hhba-rf-expand-item").first.locator("summary").click()
        expect(page.get_by_text("简历原文：完成多家门店经营复盘。")).to_be_visible()
        assert page.evaluate("() => {window.__researchOrb=document.querySelector('[data-hhba-orb-present]'); return !!window.__researchOrb}")        
        page.screenshot(path=str(OUT/f"{name}-profile.png"),animations="disabled")
        page.get_by_role("tab",name="机会探索").click()
        assert page.evaluate("() => window.__researchOrb===document.querySelector('[data-hhba-orb-present]')"),f"{name}: orb remounted"
        expect(page.get_by_text("机会探索 · 实时研究档案")).to_be_visible()
        expect(page.get_by_text("QA汽车研究企业")).to_be_visible()
        company=page.locator(".hhba-rf-company-trigger").filter(has_text="QA汽车研究企业")
        company.click()
        page.locator(".hhba-rf-company-jobs .hhba-rf-job-item summary").first.click()
        # The JD is intentionally hidden behind a second evidence disclosure.
        page.locator(".hhba-rf-company-jobs .hhba-rf-job-evidence .hhba-rf-expand-item summary").first.click()
        expect(page.get_by_text("QA 岗位职责：执行区域业务运营管理，分析经营指标。")).to_be_visible()
        # Click a stage, inspect actual rounds, reopen it without re-requesting AI.
        page.locator(".hhba-rf-stage-trigger").filter(has_text="招聘来源与企业研究").click()
        expect(page.locator(".hhba-rf-company-trigger")).to_have_count(0)
        page.locator(".hhba-rf-stage-trigger").filter(has_text="招聘来源与企业研究").click()
        expect(page.locator(".hhba-rf-company-trigger")).to_have_count(1)
        page.locator("[data-test-next]").click()
        expect(page.locator("[data-test-step]")).to_have_text("1")
        expect(page.locator(".hhba-rf-company-trigger")).to_have_count(2)
        expect(page.get_by_text("QA零售研究企业")).to_be_visible()
        page.screenshot(path=str(OUT/f"{name}-explore.png"),animations="disabled")
        page.get_by_role("tab",name="研究报告").click()
        assert page.evaluate("() => window.__researchOrb===document.querySelector('[data-hhba-orb-present]')"),f"{name}: orb remounted in report tab"
        expect(page.locator('.hhba-rf-body[data-hhba-report-phase="waiting"]')).to_be_visible()
        page.locator("[data-test-next]").click()
        expect(page.locator(".hhba-rf-report")).to_have_count(1)
        expect(page.get_by_text("区域运营专员").first).to_be_visible()
        cta=page.locator('.hhba-rf-report [data-hhba-report-optimize="true"]')
        expect(cta).to_be_visible()
        expect(cta.get_by_role("button",name="针对区域运营专员优化简历")).to_be_enabled()
        cta.get_by_role("button",name="针对区域运营专员优化简历").click()
        expect(page.locator("[data-test-optimizer]")).to_contain_text("research-1|")
        page.locator(".hhba-rf-next").click()
        expect(page.get_by_text("门店运营主管").first).to_be_visible()
        expect(cta).to_contain_text("AI 参考 JD")
        cta.get_by_role("button",name="针对门店运营主管优化简历").click()
        expect(page.locator("[data-test-optimizer]")).to_contain_text("research-2|AI_GENERATED_REFERENCE")
        expect(page.locator('.hhba-rf-report')).to_have_count(1)
        page.screenshot(path=str(OUT/f"{name}-report.png"),animations="disabled")
        page.get_by_role("tab",name="机会探索").click()
        page.locator(".hhba-rf-stage-trigger").filter(has_text="匹配报告交付").click()
        page.locator(".hhba-rf-completed-reports button").first.click()
        expect(page.get_by_role("tab",name="研究报告")).to_have_attribute("aria-selected","true")
        assert page.evaluate("() => window.__researchOrb===document.querySelector('[data-hhba-orb-present]')"),f"{name}: orb was not persistent after drilldown"
        overflow=page.evaluate("() => ({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth})")
        assert overflow["scroll"]<=overflow["client"]+2,f"{name}: horizontal overflow {overflow}"
        ctx.close()
        print(f"{name}: original multicolor orb persistent, profile evidence, interactive company/JD research, rounds, report delivery and no overflow OK",flush=True)
    browser.close()
