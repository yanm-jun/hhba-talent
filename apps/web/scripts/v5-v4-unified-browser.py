"""V5 engine with genuine V4 consumer UI; synthetic-only Chromium validation."""
import json,os,time,urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
BASE=os.environ.get("HHBA_BROWSER_URL","http://127.0.0.1:4173")
TASK="11111111-1111-4111-8111-111111111111"
OUT=Path("tmp/v5-v4-unified");OUT.mkdir(parents=True,exist_ok=True)
def mock(path,active=True):
    if "/api/real-auth/me" in path:
        return {"ok":True,"phone":"13900000000","role":"candidate","username":"合成测试用户"}
    if "/api/match-v5/status" in path:
        return {"enabled":True,"readiness":{"database":True,"provider":True,"encrypted_private_storage":True,"background_driver_ready":True}}
    if "/api/match-v5/history" in path:
        return {"ok":True,"tasks":[{"task_id":TASK,"state":"RUNNING","phase":"REPORT","created_at_ms":1730000000000,"updated_at_ms":1730000000000,"expires_at_ms":1930000000000}]} if active else {"ok":True,"tasks":[]}
    if "/api/match-v5/archives" in path:
        return {"ok":True,"archives":[]}
    if "/api/match-v5/active" in path:
        return {"ok":True,"task_id":TASK if active else None}
    if "/api/match-v5/task" in path:
        return {"ok":True,"id":TASK,"status":"RUNNING","stage":"REPORT","target":20,
          "candidates_found":8,"jobs_reviewed":5,"qualified_reports":2,"search_rounds":3,
          "career_profile":{"career_summary":"合成的门店运营经历","skills":["门店运营"],"role_directions":["区域督导"]},
          "last_event":{"kind":"REPORT_READY","at":1730000000000},
          "reports":[{"company":"示例企业","title":"区域运营督导","location":"济南",
            "source_url":"https://careers.example.cn/job/a","reference_jd_kind":"AI_GENERATED_REFERENCE",
            "reference_disclaimer":"合成参考研究，不是官方 JD","reference_jd":"合成岗位参考职责：门店督导和数据复盘",
            "match_score":82,"reason":"拥有门店运营相关经历",
            "comparisons":[{"requirement":"门店运营","resume_evidence":"区域督导",
             "analysis":"有经历证据","status":"MATCH"}],"strengths":["门店运营"],"gaps":[],"advice":["突出成果"]},
            {"company":"示例企业","title":"门店运营经理","location":"青岛",
             "source_url":"https://careers.example.cn/job/b","reference_jd_kind":"AI_GENERATED_REFERENCE",
             "reference_disclaimer":"合成参考研究，不是官方 JD","reference_jd":"合成岗位参考职责：运营管理",
             "match_score":72,"reason":"有区域运营经历",
             "comparisons":[{"requirement":"运营管理","resume_evidence":"区域督导",
              "analysis":"部分适配","status":"PARTIAL"}],"strengths":[],"gaps":["团队预算"],"advice":[]}]}
    if "/api/resumes" in path:return {"kind":"HHBA_PRIVATE_RESUME_VAULT_V1","items":[]}
    return {"ok":True}
for i in range(60):
    try:
        with urllib.request.urlopen(BASE+"/candidate/match",timeout=2) as response:
            if response.status==200:break
    except Exception:time.sleep(.4)
else:raise AssertionError("UI preview not running")
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True)
    for name,viewport in [("desktop",{"width":1440,"height":900}),("mobile",{"width":390,"height":844})]:
        context=browser.new_context(viewport=viewport,is_mobile=name=="mobile",has_touch=name=="mobile")
        page=context.new_page()
        browser_errors=[]
        page.on("pageerror",lambda e:browser_errors.append(str(e)))
        page.on("console",lambda m:browser_errors.append("console: "+m.text) if m.type=="error" else None)
        page.add_init_script(f"""window.localStorage.setItem('hhba_real_auth_token','synthetic-test-only');
           window.sessionStorage.setItem('hhba:v5-test-task-id','{TASK}');""")
        def intercept(route):
            url=route.request.url
            if "/api/match-v5/events" in url:
                route.fulfill(status=503,content_type="application/json",body='{"error":"SIMULATED_SSE_FALLBACK"}');return
            route.fulfill(status=200,content_type="application/json",body=json.dumps(mock(url),ensure_ascii=False))
        page.route("**/api/**",intercept)
        page.goto(BASE+"/candidate/match",wait_until="domcontentloaded")
        modal=page.locator(".hhba-match-modal")
        try:
            expect(modal).to_be_visible(timeout=25000)
        except Exception:
            print("DEBUG MAIN BODY:",page.locator("body").inner_text()[:1800])
            print("DEBUG LOCATION:",page.url)
            print("DEBUG CONSOLE:",browser_errors[:15])
            page.screenshot(path=str(OUT/(name+"-debug.png")),full_page=True)
            raise
        expect(page.locator(".hhba-report-first")).to_be_visible()
        expect(page.get_by_role("tab",name="研究报告")).to_be_visible()
        page.get_by_role("tab",name="研究报告").click()
        expect(page.locator(".hhba-rf-report")).to_have_count(1)
        expect(page.locator(".hhba-rf-report h2")).to_contain_text("区域运营督导")
        expect(page.locator(".hhba-rf-source-tag")).to_contain_text("AI 参考")
        expect(page.locator(".hhba-rf-optimize-button")).to_be_visible()
        expect(page.get_by_role("button",name="上一份报告")).to_be_disabled()
        page.get_by_role("button",name="下一份报告").click()
        expect(page.locator(".hhba-rf-report h2")).to_contain_text("门店运营经理")
        assert page.locator(".hhba-rf-report").count()==1
        page.get_by_role("button",name="最小化研究窗口").click()
        expect(page.locator(".hhba-match-task-dock")).to_be_visible()
        expect(page.locator(".hhba-v5-classic-status")).to_be_visible()
        page.locator(".hhba-match-task-dock").click()
        expect(modal).to_be_visible()
        page.screenshot(path=str(OUT/(name+"-v4-report.png")),animations="disabled")
        box=page.evaluate("()=>({doc:document.documentElement.scrollWidth,width:window.innerWidth})")
        assert box["doc"]<=box["width"]+4, (name,box)
        # The V5 diagnostic route keeps its pre-existing independent skin.
        page.goto(BASE+"/candidate/v5-test",wait_until="domcontentloaded")
        expect(page.locator(".v5-report-summary")).to_be_visible(timeout=25000)
        assert page.locator(".hhba-v5-classic-status").count()==0
        # No active task: public V5 upload must inherit the original V4 form
        # layout, without losing the V5 endpoint or explicit privacy consent.
        fresh=context.new_page()
        fresh.add_init_script("window.localStorage.setItem('hhba_real_auth_token','synthetic-test-only');")
        def fresh_api(route):
            url=route.request.url
            if "/api/match-v5/events" in url:
                route.fulfill(status=503,content_type="application/json",body='{"error":"SYNTHETIC"}')
            else:
                route.fulfill(status=200,content_type="application/json",body=json.dumps(mock(url,False),ensure_ascii=False))
        fresh.route("**/api/**",fresh_api)
        fresh.goto(BASE+"/candidate/match",wait_until="domcontentloaded")
        expect(fresh.locator(".v5-page.hhba-v5-v4-surface")).to_be_visible(timeout=25000)
        expect(fresh.locator(".hhba-ai-upload")).to_be_visible()
        expect(fresh.locator(".hhba-ai-drop")).to_be_visible()
        expect(fresh.get_by_role("button",name="开始智能匹配")).to_be_disabled()
        computed=fresh.locator(".hhba-ai-upload").evaluate("el=>({background:getComputedStyle(el).backgroundColor,radius:getComputedStyle(el).borderRadius})")
        assert computed["background"]=="rgb(255, 255, 255)",(name,computed)
        assert float(computed["radius"].split("px")[0])>=20,(name,computed)
        if name=="mobile":
            assert not fresh.locator(".hhba-ai-aside").is_visible()
        else:
            expect(fresh.locator(".hhba-ai-aside")).to_be_visible()
        fresh.screenshot(path=str(OUT/(name+"-v4-upload.png")),animations="disabled",full_page=True)
        box=fresh.evaluate("()=>({doc:document.documentElement.scrollWidth,width:window.innerWidth})")
        assert box["doc"]<=box["width"]+4,(name,box)
        context.close()
    browser.close()
