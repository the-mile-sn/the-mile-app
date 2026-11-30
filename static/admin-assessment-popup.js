/* Avaliações (30/11): popup do formulário — bloqueia o scroll da página, Esc e clique fora fecham (com a confirmação existente). */
(function(){
 function form(){return document.getElementById("assessment-review-form");}
 function sync(){var f=form();document.documentElement.classList.toggle("tm-assessment-popup-open",!!(f&&!f.hidden));}
 function close(){var b=document.getElementById("assessment-close");if(b)b.click();else{var f=form();if(f)f.hidden=true;}}
 function start(){
  var f=form();if(!f)return;
  new MutationObserver(sync).observe(f,{attributes:true,attributeFilter:["hidden"]});sync();
  document.addEventListener("keydown",function(e){var f=form();if(e.key==="Escape"&&f&&!f.hidden&&!e.defaultPrevented){e.preventDefault();close();}});
  document.addEventListener("pointerdown",function(e){var f=form();if(!f||f.hidden||f.contains(e.target))return;if(e.target.closest&&e.target.closest(".tm-admin-sidebar,dialog,[role=dialog],[role=listbox]"))return;var r=f.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){e.preventDefault();close();}},true);
 }
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start);else start();
})();
