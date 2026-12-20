"""Real Chromium DOM and CSS checks for staged Free components.

Uses only synthetic data and component boundary doubles; no network or user
accounts. This supplements (does not replace) the full cross-service SQL test.
"""
from pathlib import Path
import tempfile
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
ADMIN = ROOT / "admin-free-parity"
SIZES = ((375,812),(390,844),(1280,900))


def extract(text, start, end):
    return text[text.index(start):text.index(end,text.index(start))]


def no_overflow(locator):
    assert locator.evaluate("(el) => el.scrollWidth <= el.clientWidth + 2"), "Horizontal overflow"


def admin_check(page):
    source=(ADMIN/"static/create-plan.js").read_text()
    component=extract(source,'const nutrients=["kcal"', "const foodNutrients=")
    page.set_content("""<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
        <main class="shell"><div id="plan-editor"><div id="test-meal"></div></div></main>""")
    for css in ("create-plan.css","create-plan-editor.css"):
        page.add_style_tag(path=str(ADMIN/"static"/css))
    page.add_script_tag(content=r"""
      const plan={plan_type:"Plano livre",meals:[{}]};
      let active=0, changes=0;
      const query=s=>document.querySelector(s),queryAll=s=>document.querySelectorAll(s);
      const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
      const renderPersistence=()=>{changes++};
      function draw(){query("#test-meal").innerHTML=freeMealFields(plan.meals[0]);bindFreeMealFields();}
    """+component+"\ndraw();")
    # The editor's publication scope is separate from the ability to draft.
    assert page.evaluate("specialPublicationBlocked('a1','Plano geral')")
    assert page.evaluate("specialPublicationBlocked('a1','Plano livre')")
    assert not page.evaluate("specialPublicationBlocked('a2','Plano azul')")
    page.evaluate("specialPlanPilotIds.add('a1');freePublicationEnabled=true")
    assert not page.evaluate("specialPublicationBlocked('a1','Plano geral')")
    assert not page.evaluate("specialPublicationBlocked('a1','Plano livre')")
    assert page.evaluate("specialPublicationBlocked('a2','Plano livre')")
    expect(page.locator("[data-free-mode]")).to_have_value("foods")
    expect(page.locator('[data-free-visibility="show_foods"]')).not_to_be_checked()
    expect(page.locator('[data-free-visibility="show_nutrition"]')).to_be_checked()
    page.locator("[data-free-mode]").select_option("manual")
    kcal=page.locator('[data-free-nutrient="kcal"]')
    kcal.fill("1200")
    kcal.press("Tab")
    expect(kcal).to_have_value("1200")
    protein=page.locator('[data-free-nutrient="protein_g"]')
    expect(protein).to_have_value("")
    page.locator('[data-free-visibility="show_foods"]').check()
    page.locator('[data-free-visibility="show_nutrition"]').uncheck()
    page.locator("[data-free-guidance]").fill("Desfruta da refeição. <b>Texto literal</b>")
    assert page.evaluate("plan.meals[0].free_meal") == {
        "mode":"manual","show_foods":True,"show_nutrition":False,
        "guidance":"Desfruta da refeição. <b>Texto literal</b>",
        "manual_nutrition":{"kcal":1200,"protein_g":None,"carbs_g":None,"fat_g":None}}
    assert page.evaluate("freeHasEstimate(plan.meals[0])")
    page.evaluate("draw()")
    expect(page.locator("[data-free-guidance]")).to_have_value("Desfruta da refeição. <b>Texto literal</b>")
    assert page.locator(".free-meal-settings b").count()==0
    no_overflow(page.locator(".free-meal-settings"))
    no_overflow(page.locator(".free-meal-macros"))
    page.locator("[data-free-mode]").select_option("foods")
    assert page.evaluate("!('manual_nutrition' in plan.meals[0].free_meal)")
    assert page.locator("[data-free-nutrient]").count()==0


def player_check(page):
    source=(ROOT/"static/jogador-v2.js").read_text()
    content=extract(source,"function appendFreeMealContent(","// Preserve the distinction")
    confirm=extract(source,"function appendFreeConfirmation(","function updateOfficialIcons(")
    page.set_content("""<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
        <main class="shell"><section id="overview"><div id="day-details"><details open id="meal" class="daily-meal tone-free"><summary class="daily-meal-head"><strong>Almoço</strong><span class="free-head-tag">Livre</span><span class="meal-registered-badge meal-registered-meal-badge">✓</span><span class="meal-average meal-average-inline"><span class="macro"><span class="kcal">982 kcal</span><span class="protein">65 g</span></span></span></summary></details></div></section></main>""")
    for css in ("jogador-v2.css","player-consumption.css"):
        page.add_style_tag(path=str(ROOT/"static"/css))
    page.add_script_tag(content=r"""
      let requests=[],edits=[],refreshes=0,playerCsrf="synthetic",playerSessionEpoch=1;
      const day="2026-12-01",future="2099-12-01",host=document.getElementById("meal");
      let freeMeals={lunch:{show_foods:false,show_nutrition:false,
        guidance:"<b>Desfruta da refeição.</b>",
        reference_options:[{items:[{name:"PRIVATE FOOD"}]}],
        confirm_enabled:true,edit_enabled:true}};
      let datedSpecialPlans={[day]:{free_meals:freeMeals},[future]:{free_meals:freeMeals}};
      const playerText=(pt,en)=>pt;
      const iso=d=>d.toISOString().slice(0,10);
      function appendPlanMealItems(h,o){for(const i of o.items){const p=document.createElement("p");p.textContent=i.name;h.append(p)}}
      function consumptionActionLabel(el,n,t){el.textContent=t;}
      const api=async(path,init)=>{requests.push({path,body:JSON.parse(init.body)});return {saved:true}};
      const refreshAfterConsumption=async()=>{refreshes++};
      const openConsumptionEditor=(...args)=>{edits.push(args.slice(1))};
      const error=e=>{throw e};
    """+content+confirm+"\nappendFreeMealContent(host,'lunch',day);appendFreeConfirmation(host,day,'lunch',null);")
    meal=page.locator("#meal")
    expect(meal.locator(".free-meal-label")).to_have_count(0)
    expect(meal.locator(".free-head-tag")).not_to_be_visible()
    page.evaluate("host.open=false")
    expect(meal.locator(".free-head-tag")).to_be_visible()
    tag=meal.locator(".free-head-tag")
    kcal=meal.locator(".kcal")
    for prop in ("font-size","font-weight","line-height"):
        assert tag.evaluate("(el,p)=>getComputedStyle(el).getPropertyValue(p)",prop)==kcal.evaluate("(el,p)=>getComputedStyle(el).getPropertyValue(p)",prop),prop
    a,b=tag.bounding_box(),kcal.bounding_box()
    assert abs((a["y"]+a["height"]/2)-(b["y"]+b["height"]/2))<=1.5,(a,b)
    assert a["x"]+a["width"]<=b["x"]+1,(a,b)
    no_overflow(meal)
    page.evaluate("host.open=true")
    page.evaluate("""host.insertAdjacentHTML('beforeend','<div class="menu-line meal-menu-card"><span class="daily-meal-menu-name menu-free-text-value">Jantar de Natal</span></div>')""")
    menu=meal.locator(".meal-menu-card")
    expect(menu).to_have_css("background-color","rgb(230, 230, 233)")
    expect(menu.locator(".daily-meal-menu-name")).to_have_css("color","rgb(37, 38, 43)")
    expect(meal).to_have_css("background-color","rgb(247, 247, 248)")
    expect(menu).to_have_css("border-radius","12px")
    no_overflow(menu)
    menu.evaluate("""el=>{el.classList.add("has-dish-photo");el.insertAdjacentHTML("beforeend",\'<img class="daily-meal-dish-photo" alt="">\')}""")
    expect(menu).to_have_css("display","flex")
    expect(menu.locator(".daily-meal-dish-photo")).to_have_css("border-radius","50%")
    no_overflow(menu)
    menu.evaluate("el=>el.remove()")
    actions=meal.locator(".consumption-quick-actions")
    expect(actions).to_have_css("margin-left","17px")
    expect(actions).to_have_css("margin-right","17px")
    expect(meal.locator(".free-meal-guidance")).to_have_text("<b>Desfruta da refeição.</b>")
    assert meal.locator("b").count()==0
    assert "PRIVATE FOOD" not in meal.inner_text()
    assert meal.locator('input[type="number"]').count()==0
    no_overflow(meal)
    page.get_by_role("button",name="Editar consumo").click()
    assert page.evaluate("edits[0]") == ["2026-12-01","lunch","",None,"free"]
    page.get_by_role("button",name="Cumpri").click()
    assert page.evaluate("requests") == [{"path":"/api/v2/player/consumption-records","body":{
        "free_meal":True,"date":"2026-12-01","meal":"lunch","status":"all"}}]
    assert page.evaluate("refreshes")==1
    page.evaluate("host.replaceChildren();freeMeals.lunch.show_foods=true;appendFreeMealContent(host,'lunch',day);appendFreeConfirmation(host,future,'lunch',null);")
    expect(meal.locator(".free-meal-example-title")).to_have_text("Sugestão alimentar")
    assert "PRIVATE FOOD" in meal.inner_text()
    assert meal.get_by_role("button",name="Cumpri").count()==0
    page.evaluate("host.replaceChildren();appendFreeMealContent(host,'lunch','2026-11-30')")
    # Livre sem plano publicado (20/12/2026): o card fica vazio, sem «Plano ainda não publicado».
    assert meal.locator(".free-meal-content").count()==0
    assert "Plano ainda não publicado" not in meal.inner_text()



def free_editor_save_check(page):
    # Exercise the actual editor and its actual sheet bridge, not just payload helpers.
    source=(ROOT/"static/jogador-v2.js").read_text()
    sheet=extract(source,"let consumptionSheet=null;","function isSkippedMealRecord(")
    editor=extract(source,"function freeFoodLogPayload(","let consumptionPilotAllowed=null;")
    page.set_content("""<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
        <main id="overview"><div id="day-details"><details open id="meal" class="daily-meal tone-free"><summary><strong>Jantar</strong></summary></details></div></main>""")
    for css in ("jogador-v2.css","player-consumption.css"):
        page.add_style_tag(path=str(ROOT/"static"/css))
    page.add_script_tag(content=r"""
      const playerText=(pt,en)=>pt,playerUiLanguage="pt",playerCsrf="synthetic";
      const iso=d=>d.toISOString().slice(0,10),playerMacroAbbreviation=k=>k==="carbs_g"?"HC":"G";
      const freeMeals={dinner:{edit_enabled:true}};
      let requests=[],refreshes=0;
      const api=async(path,init)=>{
        if(path.startsWith("/api/v2/player/consumption-options?"))return {free_meal:true,color:"free",planned_color:"free"};
        if(path.startsWith("/api/v2/player/consumption-records?"))return {records:[{meal_key:"dinner",event_id:"",status:"all",prescription:{origin:"free_estimate_confirmed",color:"free"},consumed_foods:[]}]};
        if(path.startsWith("/api/v2/player/consumption-foods?"))return {foods:[{id:"rice",display_name:"Arroz"}]};
        const body=JSON.parse(init.body);requests.push({path,body});
        if(path.endsWith("consumption-preview"))return {nutrition:{kcal:195,protein_g:4,carbs_g:42,fat_g:1},planned:{kcal:982}};
        if(path.endsWith("consumption-records"))return {saved:true};
        throw Error("Unexpected request "+path);
      };
      const refreshAfterConsumption=async()=>{refreshes++};
      const error=e=>{throw e};
    """+sheet+editor)
    page.evaluate("openConsumptionEditor(document.querySelector('#meal'),'2026-12-01','dinner','',null,'free')")
    header=page.locator(".consumption-sheet-save")
    expect(header).to_be_disabled()
    expect(page.locator(".consumption-sheet")).to_have_css("background-color","rgb(36, 36, 41)")
    expect(page.locator(".consumption-sheet-titles strong")).to_have_css("color","rgb(241, 241, 244)")
    expect(page.locator(".consumption-editor .consumption-actions > .consumption-cancel")).to_have_css("color","rgb(241, 241, 244)")
    page.locator(".consumption-add-trigger").click()
    page.get_by_role("searchbox",name="Pesquisar alimento adicional").fill("arroz")
    page.locator(".consumption-suggestions button").first.click()
    page.get_by_label("Inserir porção em gramas").fill("150")
    page.locator(".consumption-food-sheet-confirm").click()
    expect(page.locator(".consumption-added-food")).to_contain_text("Arroz")
    expect(page.locator(".consumption-added-food input[type=number]")).to_have_css("color","rgb(241, 241, 244)")
    expect(header).to_be_enabled()
    assert page.evaluate("consumptionSheet.dirty")
    header.click()
    page.wait_for_function("refreshes===1")
    assert page.evaluate("requests.filter(x=>x.path.endsWith('consumption-records'))") == [{
        "path":"/api/v2/player/consumption-records","body":{
            "free_meal":True,"date":"2026-12-01","meal":"dinner","status":"partial",
            "consumed_color":"free","additional":[{"id":"rice","grams":150}]}}]
    expect(page.locator(".consumption-sheet")).to_have_count(0)
    assert not page.evaluate("document.body.classList.contains('consumption-sheet-open')")



def free_recorded_actions_check(page):
    source=(ROOT/"static/jogador-v2.js").read_text()
    tags=extract(source,"function makeRecordedConsumptionTags(","function showConsumptionSuccess(")
    page.set_content("""<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
        <main id="overview"><div id="day-details">
        <details open id="free" class="meal daily-meal tone-free"><summary class="daily-meal-head"><strong>Jantar</strong></summary></details>
        <details open id="general" class="meal daily-meal tone-general"><summary class="daily-meal-head"><strong>Jantar</strong></summary><div class="single-meal-option"></div></details>
        </div></main>""")
    for css in ("jogador-v2.css","player-consumption.css"):
        page.add_style_tag(path=str(ROOT/"static"/css))
    page.add_script_tag(content=r"""
      const playerText=(pt,en)=>pt;
      function consumptionActionLabel(el,n,t){
        const icon=document.createElement("span");icon.className="consumption-action-icon";
        icon.innerHTML='<svg viewBox="0 0 24 24"><path d="M3 3L12 12" stroke="currentColor"/></svg>';
        el.append(icon,document.createTextNode(t));
      }
    """+tags+r"""
      for(const host of document.querySelectorAll(".daily-meal")){
        host.append(makeRecordedConsumptionTags({host,date:"2026-12-01",meal:"dinner"}));
        const change=document.createElement("button");
        change.className="consumption-cancel consumption-change-color";change.textContent="Editar refeição";
        host.append(change);
      }
    """)
    free=page.locator("#free")
    general=page.locator("#general")
    actions=free.locator(".consumption-actions--recorded")
    expect(actions).to_have_css("margin-left","17px")
    expect(actions).to_have_css("margin-right","17px")
    expect(actions.locator(".action-pill--registered")).to_have_css("color","rgb(32, 91, 66)")
    for i in range(2):
        button=actions.locator(".action-pill--secondary").nth(i)
        other=general.locator(".action-pill--secondary").nth(i)
        expect(button).to_have_css("color","rgb(37, 38, 43)")
        expect(button.locator(".consumption-action-icon")).to_have_css("color","rgb(37, 38, 43)")
        for prop in ("height","font-size","padding-left","padding-right","border-radius"):
            assert button.evaluate("(el,p)=>getComputedStyle(el).getPropertyValue(p)",prop)==other.evaluate("(el,p)=>getComputedStyle(el).getPropertyValue(p)",prop),prop
    expect(free.locator(".consumption-change-color")).to_have_css("color","rgb(82, 84, 91)")
    expect(free.locator(".consumption-change-color")).to_have_css("margin-right","17px")
    no_overflow(free)


def free_menu_contrast_check(page):
    page.set_content("""<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
      <main class="shell"><section id="menus"><div class="menu-week-list">
      <button id="free-category" class="menu-week-row tone-free"><span class="menu-week-thumb is-icon"></span><span class="menu-week-text"><span class="menu-week-meal">Jantar</span><span class="menu-week-name">Livre</span><span class="menu-week-changed">Alterado por ti</span></span></button>
      <button id="free-dish" class="menu-week-row tone-free"><span class="menu-week-thumb"><img alt=""></span><span class="menu-week-text"><span class="menu-week-meal">Almoço</span><span class="menu-week-name">Frango</span><span class="menu-week-recipe">Receita</span></span></button>
      <button id="free-text" class="menu-week-row tone-free"><span class="menu-week-text"><span class="menu-week-name is-free-text">Jantar de Natal</span></span></button>
      <button id="general" class="menu-week-row tone-general"><span class="menu-week-text"><span class="menu-week-name">Carne branca</span></span></button>
      <button id="unassigned" class="menu-week-row tone-neutral is-unassigned"><span class="menu-week-text"><span class="menu-week-name">Menu por atribuir</span></span></button>
      </div></section></main>""")
    page.add_style_tag(path=str(ROOT/"static"/"jogador-v2.css"))
    for name in ("free-category","free-dish","free-text"):
        row=page.locator("#"+name)
        expect(row).to_have_css("background-color","rgb(247, 247, 248)")
        expect(row.locator(".menu-week-name")).to_have_css("color","rgb(37, 38, 43)")
        no_overflow(row)
    expect(page.locator("#free-category .menu-week-changed")).to_have_css("color","rgb(82, 84, 91)")
    expect(page.locator("#free-dish .menu-week-recipe")).to_have_css("color","rgb(82, 84, 91)")
    expect(page.locator("#general .menu-week-name")).to_have_css("color","rgb(244, 244, 247)")
    expect(page.locator("#unassigned .menu-week-name")).to_have_css("color","rgb(170, 170, 180)")
    expect(page.locator("#free-dish img")).to_have_css("object-fit","contain")


def main():
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True)
        for width,height in SIZES:
            for check in (admin_check,player_check,free_editor_save_check,free_recorded_actions_check,free_menu_contrast_check):
                page=browser.new_page(viewport={"width":width,"height":height})
                errors=[]
                page.on("pageerror",lambda e: errors.append(str(e)))
                try:
                    check(page)
                    assert not errors, errors
                    print(f"{check.__name__}: {width}x{height} passed")
                finally:
                    page.close()
        browser.close()


if __name__=="__main__":
    main()
