"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {execFileSync}=require("node:child_process");

const currentHtml=fs.readFileSync("static/jogador-v2.html","utf8");
// Spanish pilot (01/01/2027): one hidden ES button, the ES dictionary script and
// version bumps of the scripts that learned Spanish. Everything else stays strict.
const spanishButton='<button type="button" data-language="es" aria-pressed="false" hidden>ES</button>';
const spanishScript='<script src="/player-i18n-es.js?v=1" defer></script>';
const html=currentHtml.includes(spanishScript)
  ?currentHtml.replace(spanishButton,"").replace(spanishScript,"")
    .replace('-plan-for-the-day-v1-es-v1"','-plan-for-the-day-v1"')
    .replace("/player-recipes.js?v=20","/player-recipes.js?v=19")
    .replace("/player-visual-portions.js?v=8","/player-visual-portions.js?v=7")
    .replace("/notification-inbox-v2.js?v=6","/notification-inbox-v2.js?v=5")
    .replace("/notification-activation-v2.js?v=12","/notification-activation-v2.js?v=11")
  :currentHtml;
const css=fs.readFileSync("static/jogador-v2.css","utf8");
const chef=fs.readFileSync("static/chef.css","utf8");
const js=fs.readFileSync("static/jogador-v2.js","utf8");

const inserted='<section id="profile-language-card" class="profile-language-card" aria-label="Idioma" hidden><span id="profile-language-label" class="profile-language-label">Idioma</span><div id="profile-language-selector" class="profile-language-selector" role="group" aria-label="Idioma"><button type="button" data-language="pt" class="active" aria-pressed="true">PT</button><button type="button" data-language="en" aria-pressed="false">EN</button></div><p id="profile-language-feedback" class="profile-language-feedback" role="status" aria-live="polite"></p></section>';

test("the Spanish button is the only addition to the approved card and stays hidden",()=>{
  if(!currentHtml.includes(spanishScript))return;
  assert.equal(currentHtml.split(spanishButton).length-1,1);
  assert.ok(currentHtml.includes(inserted.replace('aria-pressed="false">EN</button>','aria-pressed="false">EN</button>'+spanishButton)));
});

test("exactly one approved Chef-pattern language card follows Notifications",()=>{
  assert.equal(html.split(inserted).length-1,1);
  assert.match(html,/id="profile-notifications-open"[\s\S]*?id="profile-language-card"[\s\S]*?id="profile-password-open"/);
  assert.match(html,/id="profile-language-card"[^>]*hidden/);
  assert.match(html,/id="profile-language-selector"[^>]*role="group"/);
  assert.equal((html.match(/data-language="pt"/g)||[]).length,1);
  assert.equal((html.match(/data-language="en"/g)||[]).length,1);
  assert.match(html,/id="profile-language-feedback"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(chef,/\.chef-profile \.chef-language-selector\{/);
  assert.match(chef,/\.chef-profile \.profile-language-card\{/);
  assert.match(css,/#profile \.profile-language-card\{[^}]*min-height:61px;[^}]*border-radius:13px;background:#242429/s);
  assert.match(css,/#profile \.profile-language-selector button\.active\{background:#55555b\}/);
  for(const part of [
    ".profile-language-card",".profile-language-label",
    ".profile-language-selector",".profile-language-selector button",
    ".profile-language-selector button.active",".profile-language-feedback"
  ])assert.equal(css.split("#profile "+part+"{").length-1,1,part);
});

test("profile selector changes only the authenticated preference and refreshes existing data",()=>{
  assert.match(js,/function syncPlayerLanguageSelector\(preferences\)/);
  assert.match(js,/const ready=preferences\?\.enabled===true/);
  assert.match(js,/card\.hidden=!ready/);
  assert.match(js,/aria-pressed/);
  assert.match(js,/async function updatePlayerLanguageChoice\(code\)/);
  assert.match(js,/await api\("\/api\/v2\/player\/preferences",\{/);
  assert.match(js,/"X-CSRF-Token":playerCsrf/);
  assert.match(js,/body:JSON\.stringify\(\{language:code\}\)/);
  assert.match(js,/await session\(\)/);
  assert.match(js,/overviewReadCache\.clear\(\)/);
  assert.match(js,/for\(const button of document\.querySelectorAll\("#profile-language-selector button\[data-language\]"\)\)/);
  assert.doesNotMatch(js,/updatePlayerLanguageChoice\([\s\S]{0,650}(?:localStorage|sessionStorage)/);
  assert.match(js,/syncPlayerLanguageSelector\(\{enabled:false\}\)/);
});

test("existing Player HTML and CSS are byte-identical except for the authorised card",()=>{
  const upstream=process.env.BASE_SHA;
  if(!upstream)return;
  const ancestor=execFileSync("git",["merge-base","HEAD",upstream],{encoding:"utf8"}).trim();
  const priorCss=execFileSync("git",["show",ancestor+":static/jogador-v2.css"],{encoding:"utf8"});
  const priorHtml=execFileSync("git",["show",ancestor+":static/jogador-v2.html"],{encoding:"utf8"});
  // After the approved card is merged, subsequent translation-only PRs must
  // preserve the entire existing HTML/CSS byte for byte, not insert it again.
  if(priorHtml.includes(inserted)){
    // The independently approved General plan adds scoped neutral rules only.
    // Preserve all existing CSS byte for byte; subsequent PRs remain strict.
    const generalPreview=!priorHtml.includes("-general-preview-v1")&&html.includes("-general-preview-v1");
    const freeVisual=!priorHtml.includes("-free-visual-v1")&&html.includes("-free-visual-v1");
    const freeHeader=priorHtml.includes("jogador-v2.css?v=324-free-visual")&&html.includes("jogador-v2.css?v=325-free-header");
    const freeMenu=priorHtml.includes("jogador-v2.css?v=325-free-header")&&html.includes("jogador-v2.css?v=326-free-menu");
    const freeMenuContrast=priorHtml.includes("jogador-v2.css?v=326-free-menu")&&html.includes("jogador-v2.css?v=327-free-menu-contrast");
    // Livre sem plano: card vazio e suplementação legível (20/12/2026) — só regras .tone-free acrescentadas.
    const freeSupplementInk=priorHtml.includes("jogador-v2.css?v=327-free-menu-contrast")&&html.includes("jogador-v2.css?v=328-free-supplement-ink");
    const freeEmptyCard=priorHtml.includes("jogador-v2.css?v=328-free-supplement-ink")&&html.includes("jogador-v2.css?v=329-free-empty-card");
    if(freeVisual||freeHeader||freeMenu||freeMenuContrast||freeSupplementInk||freeEmptyCard){
      assert.ok(css.startsWith(priorCss),"Free visual changes must append only");
      const added=css.slice(priorCss.length).replace(/\/\*[\s\S]*?\*\//g,"");
      const rules=[...added.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
      assert.ok(rules.length>0);
      for(const [,selectors] of rules)for(const selector of selectors.split(","))assert.match(selector,/\.tone-free\b/,"Free visual rules must be scoped");
    }else if(generalPreview){
      assert.ok(css.startsWith(priorCss),"General must not change existing CSS");
      const added=css.slice(priorCss.length).replace(/\/\*[\s\S]*?\*\//g,"");
      const rules=[...added.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
      assert.ok(rules.length>0);
      for(const [,selectors,declarations] of rules){
        if(selectors.trim()===":root"){
          assert.ok(declarations.split(";").filter(Boolean).every(d=>/^--meal-(general|free)/.test(d.trim())),"Only new General tokens are allowed");
        }else for(const selector of selectors.split(",")){
          assert.match(selector,/\.tone-(general|free)\b|\.general\b/,"General styles must not affect old components");
        }
      }
    }else assert.equal(css,priorCss,"Existing Player CSS changed after language card approval");
    // This separate approved feature adds only one scoped stylesheet and
    // refreshes the two script versions. All existing markup stays identical.
    const link='<link rel="stylesheet" href="/player-plan-recipes.css?v=1">';
    const expected=/href="\/player-plan-recipes\.css\?v=[1234567]"/.test(priorHtml)?priorHtml:priorHtml
      .replace('<link rel="stylesheet" href="/player-recipes.css?v=23">','<link rel="stylesheet" href="/player-recipes.css?v=23">'+link)
      .replace("/player-recipes.js?v=15","/player-recipes.js?v=16")
      .replace('-consulta-v2-pontos-corte-v1"','-consulta-v2-pontos-corte-v1-plan-recipe-links-v2"');
    const refreshed=expected
      .replace("/player-plan-recipes.css?v=1","/player-plan-recipes.css?v=2")
      .replace("/player-recipes.js?v=16","/player-recipes.js?v=17")
      .replace('-plan-recipe-links-v2"','-plan-recipe-links-v3"');
    const photoRefresh=refreshed
      .replace("/player-plan-recipes.css?v=2","/player-plan-recipes.css?v=3")
      .replace("/player-recipes.js?v=17","/player-recipes.js?v=18")
      .replace('-plan-recipe-links-v3"','-plan-recipe-links-v4"');
    const compactPhoto=photoRefresh
      .replace("/player-plan-recipes.css?v=3","/player-plan-recipes.css?v=4")
      .replace('-plan-recipe-links-v4"','-plan-recipe-links-v5"');
    const alignedCard=compactPhoto.replace("/player-plan-recipes.css?v=4","/player-plan-recipes.css?v=5");
    const bottomSheet=alignedCard
      .replace("/player-plan-recipes.css?v=5","/player-plan-recipes.css?v=6")
      .replace("/player-recipes.js?v=18","/player-recipes.js?v=19")
      .replace('-plan-recipe-links-v5"','-plan-recipe-links-v6"');
    const shortRecipeLabel=bottomSheet.replace('-plan-recipe-links-v6"','-plan-recipe-links-v7"');
    const singleOptionTitle=shortRecipeLabel
      .replace("/player-plan-recipes.css?v=6","/player-plan-recipes.css?v=7")
      .replace('-plan-recipe-links-v7"','-plan-recipe-links-v7-single-option-title-v1"');
    const expectedHtml=generalPreview?singleOptionTitle.replace("jogador-v2.css?v=321-consulta-home",html.includes("-free-preview-v1")?"jogador-v2.css?v=323-general-free-preview":"jogador-v2.css?v=322-general-preview").replace('-single-option-title-v1"',html.includes("-free-preview-v1")?'-single-option-title-v1-general-preview-v1-free-preview-v1"':'-single-option-title-v1-general-preview-v1"'):singleOptionTitle;
    // The isolated Free save fix refreshes only the Player JS cache key.
    // Keep the entire HTML and CSS comparison strict, including all other asset versions.
    const freeSaveRefresh=priorHtml.includes('-free-preview-v1"')&&html.includes('-free-preview-v1-free-save-v2"');
    const expectedWithFreeSave=freeSaveRefresh?expectedHtml.replace('-free-preview-v1"','-free-preview-v1-free-save-v2"'):expectedHtml;
    const expectedWithFreeVisual=freeVisual?expectedWithFreeSave.replace("jogador-v2.css?v=323-general-free-preview","jogador-v2.css?v=324-free-visual").replace('-free-save-v2"','-free-save-v2-free-visual-v1"'):expectedWithFreeSave;
    const expectedWithFreeHeader=freeHeader?expectedWithFreeVisual.replace("jogador-v2.css?v=324-free-visual","jogador-v2.css?v=325-free-header"):expectedWithFreeVisual;
    const expectedWithFreeMenu=freeMenu?expectedWithFreeHeader.replace("jogador-v2.css?v=325-free-header","jogador-v2.css?v=326-free-menu"):expectedWithFreeHeader;
    const expectedWithFreeMenuContrast=freeMenuContrast?expectedWithFreeMenu.replace("jogador-v2.css?v=326-free-menu","jogador-v2.css?v=327-free-menu-contrast"):expectedWithFreeMenu;
    const expectedWithFreeSupplementInk=freeSupplementInk?expectedWithFreeMenuContrast.replace("jogador-v2.css?v=327-free-menu-contrast","jogador-v2.css?v=328-free-supplement-ink").replace('-free-visual-v1"','-free-visual-v1-free-empty-v1"'):expectedWithFreeMenuContrast;
    const expectedWithFreeEmptyCard=freeEmptyCard?expectedWithFreeSupplementInk.replace("jogador-v2.css?v=328-free-supplement-ink","jogador-v2.css?v=329-free-empty-card").replace('-free-empty-v1"','-free-empty-v2"'):expectedWithFreeSupplementInk;
    // Read-only Backoffice preview (24/12/2026): adds only the shared preview script and bumps the player script version.
    // Once on main, later PRs may only bump the preview script's version.
    const htmlWithoutAdminPreview=priorHtml.includes("/tm-admin-preview.js")
      ?html.replace(/\/tm-admin-preview\.js\?v=\d+/,(priorHtml.match(/\/tm-admin-preview\.js\?v=\d+/)||[""])[0])
      :html
        .replace(/<script src="\/tm-admin-preview\.js\?v=\d+" defer><\/script>/,'')
        .replace('-free-empty-v2-admin-preview-v1"','-free-empty-v2"');
    // 28/12/2026: «Plan for the day» (só o texto inglês do título) acrescenta apenas um sufixo à versão do script.
    // Once «Plan for the day» is on main, later PRs keep its suffix unchanged.
    const htmlWithoutPlanForTheDay=priorHtml.includes('-plan-for-the-day-v1"')
      ?htmlWithoutAdminPreview:htmlWithoutAdminPreview.replace('-plan-for-the-day-v1"','"');
    assert.equal(htmlWithoutPlanForTheDay,expectedWithFreeEmptyCard,"Existing Player HTML changed outside approved scoped feature asset versions");
    return;
  }
  assert.ok(css.startsWith(priorCss),
    "Existing Player CSS must not be changed or rearranged; only append the new card");
  assert.doesNotMatch(css.slice(priorCss.length),/#overview|#menus|#plans|#tabs|#login/);
  const anchor='<span class="profile-action-chevron" aria-hidden="true">›</span></button><div class="profile-actions-card">';
  let expected=priorHtml.replace(anchor,
    '<span class="profile-action-chevron" aria-hidden="true">›</span></button>'+inserted+'<div class="profile-actions-card">');
  assert.notEqual(expected,priorHtml,"Baseline must contain the original Profile action card");
  expected=expected.replace("/jogador-v2.css?v=272","/jogador-v2.css?v=273");
  expected=expected.replace("-week-skeleton-v1-day-skeleton-v1\"","-week-skeleton-v1-day-skeleton-v1-locale-profile-v1\"");
  assert.equal(html,expected,
    "No existing Player HTML element may be modified or moved");
});
