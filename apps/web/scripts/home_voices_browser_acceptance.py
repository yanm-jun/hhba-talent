"""Real-browser acceptance for HHBA's synchronized career stories and full Offer images."""
import os
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE=os.environ.get('HHBA_BROWSER_URL','http://127.0.0.1:4173').rstrip('/')
OUT=Path(os.environ.get('HHBA_STORY_SCREENSHOTS','tmp/home-voices-screens'))
OUT.mkdir(parents=True,exist_ok=True)

for _ in range(60):
    try:
        with urllib.request.urlopen(BASE+'/',timeout=2) as response:
            if response.status==200: break
    except Exception:
        time.sleep(.5)
else:
    raise AssertionError('Production preview did not start')

original_dimensions=[(942,2048),(1320,1739),(1223,2048),(1320,1844),(1320,1820)]
original_filenames=['offer-1-original-e1747f93.webp','offer-2-original-54e4ba73.webp','offer-3-original-ec75c0ad.webp','offer-4-original-7a8da1a0.webp','offer-5-original-cee5ea82.webp']
with sync_playwright() as playwright:
    browser=playwright.chromium.launch(headless=True)
    for device,w,h in [('desktop',1440,900),('mobile',390,844)]:
        context=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,reduced_motion='reduce')
        page=context.new_page()
        page.goto(BASE+'/',wait_until='domcontentloaded')
        page.locator('[data-winter-close]').click(timeout=20000)
        section=page.locator('.home-voices')
        section.scroll_into_view_if_needed()
        assert section.locator('h2').inner_text().strip()=='每一份认可，都是我们前进的动力'
        assert section.locator('.home-voices-counter').inner_text().strip()=='01 / 05'
        assert section.locator('.home-voices-personal-note').count()==0
        assert section.locator('.home-voices-topic').count()==0
        assert section.locator('.home-voices-message').count()==1
        assert section.locator('.home-voices-stage .home-voices-arrow').count()==2
        assert section.locator('.home-voices-note').count()==0
        assert section.get_by_role('button',name='自动播放').count()==0
        assert section.locator('.home-voices-autoplay').count()==0
        assert section.locator('.home-voices-arrow').count()==2
        assert section.locator('.home-voices-controls .home-voices-arrow').count()==0
        assert section.locator('.home-voices-controls .home-voices-counter').count()==1
        heart_color=section.locator('.home-voices-message > svg').evaluate('(el)=>getComputedStyle(el).color')
        assert heart_color=='rgb(255, 59, 48)',f'{device} heart color: {heart_color}'
        navigation=section.evaluate("""el=>{
            const card=el.querySelector('.home-voices-feature').getBoundingClientRect();
            const prev=el.querySelector('.home-voices-arrow--previous').getBoundingClientRect();
            const next=el.querySelector('.home-voices-arrow--next').getBoundingClientRect();
            return {cardX:card.x,cardRight:card.right,previousX:prev.x,nextRight:next.right,
              previousCenterY:prev.y+prev.height/2,nextCenterY:next.y+next.height/2,
              cardY:card.y,cardHeight:card.height};
        }""")
        assert navigation['previousX'] < navigation['cardX']+16,navigation
        assert navigation['nextRight'] > navigation['cardRight']-16,navigation
        assert abs(navigation['previousCenterY']-navigation['nextCenterY'])<=1,navigation
        assert navigation['cardY'] < navigation['previousCenterY'] < navigation['cardY']+navigation['cardHeight'],navigation
        for i in range(5):
            assert section.locator('.home-voices-person-copy h3').inner_text().strip()=='匿名求职者'
            assert section.locator('.home-voices-person-copy p').inner_text().strip()=='经授权整理的使用感受'
            assert section.locator('.home-voices-story blockquote').inner_text().strip()!=''
            image=section.locator('.home-voices-offer-image img')
            image.wait_for(state='visible')
            assert image.get_attribute('src').endswith(original_filenames[i]),f'{device} Offer {i+1} must use uncached original-file URL'
            image.evaluate('(el)=>el.decode()')
            dimensions=image.evaluate('(el)=>[el.naturalWidth,el.naturalHeight,getComputedStyle(el).objectFit]')
            assert tuple(dimensions[:2])==original_dimensions[i],f'{device} Offer {i+1}: {dimensions}'
            assert dimensions[2]=='contain',f'{device} image must not be cropped: {dimensions}'
            shadow=image.evaluate('(el)=>getComputedStyle(el).boxShadow')
            assert shadow!='none',f'{device} Offer {i+1} should look like a paper document'
            if i<4:
                section.get_by_role('button',name='下一位体验者').click()
        section.get_by_role('button',name='查看这份 Offer').click()
        dialog=page.get_by_role('dialog')
        dialog.wait_for(state='visible')
        assert dialog.locator('img').get_attribute('src').endswith(original_filenames[4])
        dialog.get_by_role('button',name='放大查看').click()
        assert 'is-zoomed' in dialog.locator('.home-voices-image-wrap').get_attribute('class')
        page.keyboard.press('Escape')
        assert dialog.count()==0,f'{device} Escape must dismiss modal'
        assert section.locator('.home-voices-counter').inner_text().strip()=='05 / 05'
        section.get_by_role('button',name='下一位体验者').click()
        assert section.locator('.home-voices-counter').inner_text().strip()=='01 / 05'
        assert section.locator('.home-voices-person-copy h3').inner_text().strip()=='匿名求职者'
        assert section.locator('.home-voices-offer-image img').get_attribute('src').endswith(original_filenames[0])
        section.get_by_role('button',name='上一位体验者').click()
        assert section.locator('.home-voices-counter').inner_text().strip()=='05 / 05'
        assert section.locator('.home-voices-offer-image img').get_attribute('src').endswith(original_filenames[4])
        assert section.locator('.home-voices-observation-image').count()==0
        assert section.locator('.home-voices-observation-note').count()==0
        bounds=section.evaluate("""el=>{
            const media=el.querySelector('.home-voices-media').getBoundingClientRect();
            const story=el.querySelector('.home-voices-story').getBoundingClientRect();
            return {mediaX:media.x,mediaY:media.y,mediaW:media.width,mediaH:media.height,
             storyX:story.x,storyY:story.y};
        }""")
        if device=='mobile':
            assert bounds['storyY']>bounds['mediaY']+bounds['mediaH']-4,bounds
        else:
            assert bounds['storyX']>bounds['mediaX']+bounds['mediaW']-4,bounds
        overflow=page.evaluate('document.documentElement.scrollWidth-document.documentElement.clientWidth')
        assert overflow<=2,f'{device} unexpected horizontal overflow: {overflow}'
        section.screenshot(path=str(OUT/f'{device}-stories.png'),animations='disabled')
        context.close()
        print(f'{device}: full offer images, linked stories, controls, modal and responsive layout OK',flush=True)
    browser.close()
