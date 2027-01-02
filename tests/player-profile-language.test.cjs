"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {execFileSync}=require("node:child_process");

const currentHtml=fs.readFileSync("static/jogador-v2.html","utf8");
const css=fs.readFileSync("static/jogador-v2.css","utf8");
const chef=fs.readFileSync("static/chef.css","utf8");
const js=fs.readFileSync("static/jogador-v2.js","utf8");
const sheetCss=fs.readFileSync("static/player-language-sheet.css","utf8");

const inserted='<section id="profile-language-card" class="profile-language-card" aria-label="Idioma" hidden><span id="profile-language-label" class="profile-language-label">Idioma</span><div id="profile-language-selector" class="profile-language-selector" role="group" aria-label="Idioma"><button type="button" data-language="pt" class="active" aria-pressed="true">PT</button><button type="button" data-language="en" aria-pressed="false">EN</button></div><p id="profile-language-feedback" class="profile-language-feedback" role="status" aria-live="polite"></p></section>';
// Later approved changes to this card, mapped back to the original card so the
// byte-for-byte comparison below keeps guarding everything else.
// 1) Spanish pilot (01/01/2027): hidden ES button, ES dictionary, script versions.
const spanishButton='<button type="button" data-language="es" aria-pressed="false" hidden>ES</button>';
const spanishScript=/<script src="\/player-i18n-es\.js\?v=\d+" defer><\/script>/;
// 2) Language row + bottom sheet (01/01/2027): the row replaces the pill selector.
const languageRow=/<button id="profile-language-card" type="button" class="profile-notifications-card profile-language-open"[\s\S]*?<p id="profile-language-feedback"[^>]*><\/p>/;
const sheetLink='<link rel="stylesheet" href="/player-language-sheet.css?v=1">';
// 3) Equivalentes de hidratos (02/01/2027, canvas aprovado): folha e botão próprios, em ficheiros novos.
const equivalentsAssets=[/<link rel="stylesheet" href="\/player-equivalents\.css\?v=\d+">/,/<script src="\/player-equivalents\.js\?v=\d+" defer><\/script>/];
function toOriginalCard(source){
  let out=source;
  for(const asset of equivalentsAssets)out=out.replace(asset,"");
  out=out.replace(/-equivalents-v\d+"/,'"');
  if(languageRow.test(out)){
    out=out.replace(languageRow,inserted.replace('aria-pressed="false">EN</button>','aria-pressed="false">EN</button>'+spanishButton))
      .replace(sheetLink,"").replace(/-language-sheet-v\d+"/,'"');
  }
  if(spanishScript.test(out)){
    out=out.replace(spanishButton,"").replace(spanishScript,"")
      .replace('-plan-for-the-day-v1-es-v1"','-plan-for-the-day-v1"')
      .replace("/player-recipes.js?v=20","/player-recipes.js?v=19")
      .replace("/player-visual-portions.js?v=8","/player-visual-portions.js?v=7")
      .replace("/notification-inbox-v2.js?v=6","/notification-inbox-v2.js?v=5")
      .replace("/notification-activation-v2.js?v=12","/notification-activation-v2.js?v=11");
  }
  return out;
}
const html=toOriginalCard(currentHtml);

test("language row follows Notifications, shows the current language and stays hidden until enabled",()=>{
  const row=currentHtml.match(languageRow);
  assert.ok(row,"language row present");
  assert.equal(currentHtml.split('id="profile-language-card"').length-1,1);
  assert.match(currentHtml,/id="profile-notifications-open"[\s\S]*?id="profile-language-card"[\s\S]*?id="profile-password-open"/);
  assert.match(row[0],/class="profile-notifications-card profile-language-open" aria-haspopup="dialog" hidden>/);
  assert.match(row[0],/id="profile-language-label" class="profile-notification-label">Idioma</);
  assert.match(row[0],/id="profile-language-current" class="profile-language-current">Português</);
  assert.match(row[0],/class="profile-action-chevron" aria-hidden="true">›</);
  assert.match(row[0],/id="profile-language-feedback"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.doesNotMatch(currentHtml,/data-language=/,"options are built only inside the sheet");
  assert.ok(currentHtml.includes(sheetLink));
  assert.match(sheetCss,/#profile button\.profile-language-open\[hidden\]\{display:none!important\}/);
  assert.match(fs.readFileSync("app.py","utf8"),/'\/player-language-sheet\.css': 'player-language-sheet\.css'/);
  // 02/01/2027: os seletores antigos (botões PT/EN) foram removidos do CSS do jogador e do chef.
  assert.doesNotMatch(chef,/\.chef-profile \.(chef-language-selector|profile-language-card)\{/);
  assert.doesNotMatch(css,/#profile \.(profile-language-card|profile-language-selector)\{/);
});

test("the sheet reuses the Menus sheet and changes only the authenticated preference",()=>{
  assert.match(js,/function syncPlayerLanguageSelector\(preferences\)/);
  assert.match(js,/const ready=preferences\?\.enabled===true/);
  assert.match(js,/card\.hidden=!ready/);
  assert.match(js,/\$\("profile-language-current"\)\.textContent=PLAYER_LANGUAGE_NAMES\[playerUiLanguage\]/);
  assert.match(js,/const PLAYER_LANGUAGE_NAMES=\{pt:"Português",en:"English",es:"Español"\}/);
  assert.match(js,/\$\("profile-language-card"\)\.onclick=openPlayerLanguageSheet/);
  assert.match(js,/sheet\.className="consumption-sheet menu-change-sheet player-language-sheet"/);
  assert.match(js,/list\.setAttribute\("role","radiogroup"\)/);
  assert.match(js,/for\(const code of playerLanguagesAvailable\)/);
  assert.match(js,/option\.setAttribute\("aria-checked",String\(on\)\)/);
  assert.doesNotMatch(js.slice(js.indexOf("function openPlayerLanguageSheet"),js.indexOf("function openPlayerLanguageSheet")+4000),/consumption-sheet-(save|cancel)/,"tap applies; no Save/Cancel");
  assert.match(js,/option\.onclick=async\(\)=>\{/);
  assert.match(js,/const done=await updatePlayerLanguageChoice\(code,error\)/);
  assert.match(js,/if\(done\)\{closePlayerLanguageSheet\(\);return;\}/);
  assert.match(js,/async function updatePlayerLanguageChoice\(code,feedback=\$\("profile-language-feedback"\)\)/);
  assert.match(js,/await api\("\/api\/v2\/player\/preferences",\{/);
  assert.match(js,/"X-CSRF-Token":playerCsrf/);
  assert.match(js,/body:JSON\.stringify\(\{language:code\}\)/);
  assert.match(js,/await session\(\)/);
  assert.match(js,/overviewReadCache\.clear\(\)/);
  assert.doesNotMatch(js,/updatePlayerLanguageChoice\([\s\S]{0,650}(?:localStorage|sessionStorage)/);
  assert.match(js,/syncPlayerLanguageSelector\(\{enabled:false\}\)/);
  assert.match(js,/if\(!ready\)\{\$\("profile-language-feedback"\)\.textContent="";closePlayerLanguageSheet\(\);\}/);
});

test("existing Player HTML and CSS are byte-identical except for the authorised card",()=>{
  const upstream=process.env.BASE_SHA;
  if(!upstream)return;
  const ancestor=execFileSync("git",["merge-base","HEAD",upstream],{encoding:"utf8"}).trim();
  const priorCss=execFileSync("git",["show",ancestor+":static/jogador-v2.css"],{encoding:"utf8"});
  const priorHtml=toOriginalCard(execFileSync("git",["show",ancestor+":static/jogador-v2.html"],{encoding:"utf8"}));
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
    // 02/01/2027: limpeza aprovada — só remove regras sem uso (vista Planos → Todos e seletor de idioma antigo).
    const styleCleanup=priorHtml.includes("jogador-v2.css?v=329-free-empty-card")&&html.includes("jogador-v2.css?v=330-style-cleanup");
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
    }else if(styleCleanup){
      const cut=(text,start,end,keep="")=>{const a=text.indexOf(start),b=text.indexOf(end,a);assert.ok(a>=0&&b>a,"cleanup block present in base");return text.slice(0,a)+keep+text.slice(b);};
      let expectedCss=cut(priorCss,"/* Plans > Todos: category-card family","\n\n\n/* Small matching circular back controls");
      expectedCss=expectedCss.replace("\n\n\n/* Small matching circular back controls","\n\n/* Small matching circular back controls");
      expectedCss=cut(expectedCss,"/* Player Profile language: same approved Chef selector/card geometry.","#profile .profile-language-feedback{","/* Player Profile language feedback (row + sheet in player-language-sheet.css). */\n");
      assert.equal(css,expectedCss,"Style cleanup may only remove the unused legacy rules");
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
    const expectedWithStyleCleanup=styleCleanup?expectedWithFreeEmptyCard.replace("jogador-v2.css?v=329-free-empty-card","jogador-v2.css?v=330-style-cleanup"):expectedWithFreeEmptyCard;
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
    assert.equal(htmlWithoutPlanForTheDay,expectedWithStyleCleanup,"Existing Player HTML changed outside approved scoped feature asset versions");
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
