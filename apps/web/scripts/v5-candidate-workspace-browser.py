"""Non-production V5 desktop/mobile Chromium acceptance with synthetic JSON.
No actual accounts, CVs, official vacancy claims, AI calls or Cloudflare writes.
"""
import json
import os
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE=os.environ.get("HHBA_BROWSER_URL","http://127.0.0.1:4173")
OUT=Path("tmp/v5-candidate-workspace")
OUT.mkdir(parents=True,exist_ok=True)
TASK="11111111-1111-4111-8111-111111111111"
def fake_report(name,slug,score):
    return {
        "company":"示例研究企业","title":name,"location":"济南",
        "source_url":"https://careers.example.cn/jobs/"+slug,
        "source_status":"SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED",
        "reference_jd":"此处为合成的 AI 参考 JD，不代表真实企业要求。"*12,
        "reference_disclaimer":"AI 参考 JD，仅用于合成 UI 验收",
        "resume_quote":"模拟门店运营经历",
        "match_score":score,"evidence_coverage_percent":80,
        "reason":"根据模拟简历，岗位涉及门店运营、渠道协同和数据复盘。此处仅用于演示页面交互。",
        "comparisons":[{"requirement":"门店运营","resume_evidence":"模拟门店运营经历","analysis":"合成的能力匹配说明","status":"MATCH"},
                       {"requirement":"岗位预算","resume_evidence":"","analysis":"尚无此项经历证据","status":"GAP"}],
        "strengths":["门店运营"],"gaps":["岗位预算"],"advice":["补充真实的预算工作证据"]
    }

reports=[fake_report("区域运营督导","a",82),fake_report("门店运营经理","b",75)]
def response_for(path,include_task=True):
    if path.startswith("/api/real-auth/me"):
        return {"ok":True,"phone":"13900000000","role":"candidate","username":"合成测试用户"}
    if path.startswith("/api/match-v5/status"):
        return {"enabled":True,"readiness":{"database":True,"provider":True,
          "encrypted_private_storage":True,"background_driver_ready":True}}
    if path.startswith("/api/match-v5/history"):
        return {"ok":True,"tasks":[{"task_id":TASK,"state":"RUNNING","phase":"REPORT",
            "created_at_ms":1729999000000,"updated_at_ms":1730000000000,"expires_at_ms":1930000000000}]} if include_task else {"ok":True,"tasks":[]}
    if path.startswith("/api/match-v5/archives"):
        return {"ok":True,"archives":[]}
    if path.startswith("/api/match-v5/active"):
        return {"ok":True,"task_id":TASK if include_task else None}
    if path.startswith("/api/match-v5/task"):
        return {"ok":True,"id":TASK,"status":"RUNNING","stage":"REPORT","target":20,
           "candidates_found":7,"jobs_reviewed":4,"qualified_reports":2,"search_rounds":3,
           "public_assets_reused":1,"last_event":{"kind":"REPORT_READY","at":1730000000000},
           "last_success_at_ms":1730000000000,
           "model_usage":{"input_tokens":1500,"output_tokens":1900},
           "reports":reports}
    if path.startswith("/api/resumes"):
        return {"kind":"HHBA_PRIVATE_RESUME_VAULT_V1","items":[]}
    return {"ok":True}

for _ in range(55):
    try:
        with urllib.request.urlopen(BASE+"/candidate/v5-test",timeout=2) as r:
            if r.status==200:
                break
    except Exception:
        time.sleep(.4)
else:
    raise AssertionError("V5 preview did not start")

def no_overflow(page,tag):
    info=page.evaluate("() => ({doc:document.documentElement.scrollWidth,width:window.innerWidth,body:document.body.scrollWidth})")
    assert info["doc"]<=info["width"]+3 and info["body"]<=info["width"]+3, f"{tag}: overflow {info}"

with sync_playwright() as p:
    browser=p.chromium.launch(headless=True)
    for device,viewport in [("desktop",{"width":1440,"height":900}),
                            ("mobile",{"width":390,"height":844})]:
        context=browser.new_context(viewport=viewport,device_scale_factor=1,is_mobile=(device=="mobile"),has_touch=(device=="mobile"))
        page=context.new_page()
        page.add_init_script(f"""
          window.localStorage.setItem('hhba_real_auth_token','synthetic-only-test-token');
          if(!window.sessionStorage.getItem('hhba:synthetic-test-seeded')){{
            window.sessionStorage.setItem('hhba:v5-test-task-id','{TASK}');
            window.sessionStorage.setItem('hhba:synthetic-test-seeded','1');
          }}
        """)
        def mocked(route):
            path=route.request.url.split(BASE)[-1]
            if "/api/match-v5/events" in path:
                route.fulfill(status=503,content_type="application/json",body='{"error":"SYNTHETIC_SSE_FALLBACK"}')
                return
            body=response_for(path)
            route.fulfill(status=200,content_type="application/json; charset=utf-8",
                          body=json.dumps(body,ensure_ascii=False))
        page.route("**/api/**",mocked)
        page.goto(BASE+"/candidate/v5-test",wait_until="domcontentloaded")
        expect(page.locator(".v5-report-summary")).to_be_visible(timeout=30000)
        expect(page.locator(".v5-report-heading h2")).to_have_text("区域运营督导")
        expect(page.get_by_text("已临时保存")).to_be_visible()
        assert page.locator(".v5-report-details").count()==0, "dossier must be collapsed by default"
        assert page.locator(".v5-optimization").count()==0, "Word editor must not preload"
        assert page.locator(".v5-report-summary").count()==1, "one report card at a time"
        # Report arrival automatically selects reports. All three phases remain
        # available; the existing quiet research design lives in exploration.
        expect(page.get_by_role("tab",name="研究报告",exact=False)).to_have_attribute("aria-selected","true")
        expect(page.locator(".v5-intelligence-stage")).to_be_visible()
        expect(page.locator(".hhba-siri-orb")).to_be_visible()
        page.get_by_role("tab",name="机会探索").click()
        expect(page.locator(".v5-classic-research")).to_be_visible()
        expect(page.locator(".v5-classic-research-steps li")).to_have_count(4)
        expect(page.locator(".v5-classic-research-steps .is-active")).to_have_count(1)
        expect(page.locator(".v5-classic-research-now")).to_contain_text("新增一份完整岗位报告")
        expect(page.get_by_role("progressbar",name="完整匹配报告进度")).to_have_attribute("aria-valuenow","2")
        assert page.locator(".v5-progress-head").count()==0, "do not restore the huge zero-first dashboard"
        classic_css=page.locator(".v5-classic-research-step.is-active").evaluate("""el => ({
            background:getComputedStyle(el).backgroundColor,
            color:getComputedStyle(el).color
        })""")
        assert classic_css["background"]=="rgb(238, 245, 255)", f"{device}: original active step treatment lost: {classic_css}"
        grid_columns=page.locator(".v5-classic-research-steps").evaluate("el=>getComputedStyle(el).gridTemplateColumns")
        assert len(grid_columns.split(" "))==(2 if device=="mobile" else 4), f"{device}: original research steps columns wrong: {grid_columns}"
        no_overflow(page,device+"-initial")
        page.screenshot(path=str(OUT/(device+"-summary.png")),full_page=True,animations="disabled")
        page.get_by_role("tab",name="职业画像").click()
        expect(page.locator(".v5-portrait-panel")).to_be_visible()
        page.get_by_role("tab",name="研究报告",exact=False).click()
        expect(page.locator(".v5-report-summary")).to_be_visible()
        page.get_by_label("按岗位、企业或城市筛选").fill("门店运营经理")
        expect(page.locator(".v5-report-heading h2")).to_have_text("门店运营经理")
        page.get_by_label("按岗位、企业或城市筛选").fill("")
        expect(page.locator(".v5-report-heading h2")).to_have_text("区域运营督导")
        page.get_by_role("button",name="下一份岗位报告").click()
        expect(page.locator(".v5-report-heading h2")).to_have_text("门店运营经理")
        page.locator(".v5-report-summary").focus()
        page.keyboard.press("ArrowLeft")
        expect(page.locator(".v5-report-heading h2")).to_have_text("区域运营督导")
        page.get_by_role("button",name="查看完整研究").click()
        expect(page.locator(".v5-report-details")).to_be_visible()
        assert page.get_by_text("逐项经历对照").count()==1
        page.get_by_role("button",name="收起完整研究").click()
        assert page.locator(".v5-report-details").count()==0
        page.get_by_role("button",name="优化我的原 Word").click()
        expect(page.locator(".v5-optimization")).to_be_visible()
        expect(page.get_by_text("尚未找到当前账号保存的 DOCX 简历",exact=False)).to_be_visible()
        page.get_by_role("button",name="关闭工作区").click()
        no_overflow(page,device+"-expanded")
        if device=="mobile":
            # Trigger React touch events in actual mobile Chromium.
            page.locator(".v5-report-summary").evaluate("""el => {
              const a=new Touch({identifier:1,target:el,clientX:335,clientY:250});
              const b=new Touch({identifier:1,target:el,clientX:80,clientY:253});
              el.dispatchEvent(new TouchEvent('touchstart',{touches:[a],bubbles:true}));
              el.dispatchEvent(new TouchEvent('touchend',{changedTouches:[b],bubbles:true}));
            }""")
            expect(page.locator(".v5-report-heading h2")).to_have_text("门店运营经理")
            no_overflow(page,"mobile-after-swipe")
        # Zero valid reports is not a dead UI: original research style remains
        # readable and shows real discovery/research counters without a giant 0.
        def zero_reports(route):
            body=response_for("/api/match-v5/task")
            body["qualified_reports"]=0
            body["reports"]=[]
            body["stage"]="SEARCH"
            body["candidates_found"]=0
            body["jobs_reviewed"]=0
            body["last_event"]={"kind":"PROFILE_READY","at":1730000000000}
            route.fulfill(status=200,content_type="application/json",
                          body=json.dumps(body,ensure_ascii=False))
        page.route("**/api/match-v5/task**",zero_reports)
        page.reload(wait_until="domcontentloaded")
        expect(page.locator(".v5-classic-research-now")).to_be_visible(timeout=30000)
        expect(page.locator(".v5-classic-research-steps .is-active")).to_have_count(1)
        expect(page.get_by_role("progressbar",name="完整匹配报告进度")).to_have_attribute("aria-valuenow","0")
        # The first-report waiting card lives in the Reports tab. The
        # exploration counters remain visible in the Exploration tab.
        page.get_by_role("tab",name="研究报告",exact=False).click()
        expect(page.get_by_text("正在等待第一份完整报告")).to_be_visible()
        page.get_by_role("tab",name="机会探索").click()
        assert page.locator(".v5-classic-research-output-heading strong").is_visible()
        no_overflow(page,device+"-zero-reports")
        page.screenshot(path=str(OUT/(device+"-zero-progress.png")),full_page=True,animations="disabled")
        page.unroute("**/api/match-v5/task**")
        # Existing resume route and primary consent remain on the first-time view.
        page.evaluate("window.sessionStorage.removeItem('hhba:v5-test-task-id')")
        page.unroute("**/api/**")
        def without_task(route):
            path=route.request.url.split(BASE)[-1]
            if "/api/match-v5/events" in path:
                route.fulfill(status=503,body="{}")
            else:
                route.fulfill(status=200,content_type="application/json",
                              body=json.dumps(response_for(path,include_task=False),ensure_ascii=False))
        page.route("**/api/**",without_task)
        page.reload(wait_until="domcontentloaded")
        expect(page.locator(".v5-dropzone")).to_be_visible(timeout=30000)
        expect(page.locator(".v5-hero h1")).to_have_text("上传简历，寻找合适岗位。")
        expect(page.locator(".v5-hero-kicker")).to_contain_text("AI JOB MATCH")
        expect(page.locator(".v5-upload-heading h2")).to_have_text("1. 上传简历")
        expect(page.locator(".v5-section-title").first).to_contain_text("2. 选择工作方向")
        expect(page.locator(".v5-aside-card h2")).to_have_text("只需三步")
        expect(page.locator(".v5-dropzone")).to_contain_text("点击选择文件，或将简历拖到这里")
        css=page.locator(".v5-page").evaluate("""el => ({
          ink:getComputedStyle(el).getPropertyValue('--v5-ink').trim(),
          columns:getComputedStyle(el.querySelector('.v5-onboarding')).gridTemplateColumns,
          paper:getComputedStyle(el.querySelector('.v5-upload-panel')).backgroundColor
        })""")
        assert css["ink"].lower()=="#102a5a", f"{device}: original dark-blue token missing: {css}"
        assert css["paper"]=="rgb(255, 255, 255)", f"{device}: original white card missing"
        if device=="desktop":
            assert page.locator(".v5-aside-card").is_visible()
            assert css["columns"].count("px")==2, f"desktop should have historical 2-column layout: {css}"
        else:
            assert not page.locator(".v5-aside-card").is_visible(), "sidebar must collapse on mobile"
        expect(page.locator('.v5-consent a[href="/privacy"]')).to_be_visible()
        expect(page.get_by_role("button",name="开始智能匹配")).to_be_disabled()
        no_overflow(page,device+"-upload")
        page.screenshot(path=str(OUT/(device+"-upload.png")),full_page=True,animations="disabled")
        # Saved-resume chooser must render in the original order, above the dashed upload area.
        page.route("**/api/resumes",lambda route:route.fulfill(status=200,content_type="application/json",
           body=json.dumps({"kind":"HHBA_PRIVATE_RESUME_VAULT_V1","items":[
             {"id":"22222222-2222-4222-8222-222222222222","name":"示例求职简历.docx","type":"application/vnd.openxmlformats-officedocument.wordprocessingml.document","size":1197,"createdAt":"2026-11-24T00:00:00Z"},
             {"id":"33333333-3333-4333-8333-333333333333","name":"备份简历.pdf","type":"application/pdf","size":2048,"createdAt":"2026-11-23T00:00:00Z"}
           ]},ensure_ascii=False)))
        page.reload(wait_until="domcontentloaded")
        expect(page.locator(".v5-saved-resume")).to_be_visible(timeout=30000)
        expect(page.locator(".v5-saved-summary")).to_contain_text("从「我的简历」中选择")
        assert page.locator(".v5-dropzone").bounding_box()["y"]>page.locator(".v5-saved-resume").bounding_box()["y"],"historical picker comes BEFORE dropzone"
        assert not page.locator(".v5-saved-resume").evaluate("el=>el.open"),"saved picker must default collapsed"
        page.locator(".v5-saved-summary").click()
        expect(page.locator(".v5-saved-item")).to_have_count(2)
        page.screenshot(path=str(OUT/(device+"-saved-picker.png")),full_page=True,animations="disabled")
        page.unroute("**/api/resumes")
        # A provider outage only disables new work; history and archives stay usable.
        def degraded(route):
            path=route.request.url.split(BASE)[-1]
            if path.startswith("/api/match-v5/status"):
                body={"enabled":False,"readiness":{"database":True,"provider":False,
                  "encrypted_private_storage":True,"background_driver_ready":False}}
            elif path.startswith("/api/match-v5/history"):
                body=response_for(path,include_task=True)
            elif path.startswith("/api/match-v5/archives"):
                body={"ok":True,"archives":[{"task_id":TASK,"report_count":2,
                      "archived_at_ms":1730000000000}]}
            elif "/api/match-v5/events" in path:
                route.fulfill(status=503,body="{}")
                return
            else:
                body=response_for(path,include_task=False)
            route.fulfill(status=200,content_type="application/json",
                          body=json.dumps(body,ensure_ascii=False))
        page.route("**/api/**",degraded)
        page.reload(wait_until="domcontentloaded")
        expect(page.get_by_text("岗位智能匹配服务暂未就绪",exact=False)).to_be_visible(timeout=30000)
        expect(page.get_by_text("我的长期匹配报告",exact=False)).to_be_visible(timeout=20000)
        expect(page.get_by_text("最近研究记录",exact=False)).to_be_visible(timeout=20000)
        # When history exists, the page restores it even if AI is unavailable.
        expect(page.locator(".v5-report-summary")).to_be_visible()
        page.get_by_role("tab",name="机会探索").click()
        expect(page.locator(".v5-task-summary")).to_be_visible()
        page.get_by_role("tab",name="研究报告",exact=False).click()
        expect(page.locator(".v5-report-summary")).to_be_visible()
        no_overflow(page,device+"-degraded")
        page.screenshot(path=str(OUT/(device+"-degraded.png")),full_page=True,animations="disabled")
        context.close()
        print(device+": responsive layout, single-card, navigation, dossier, Word isolation, consent OK",flush=True)
    browser.close()
