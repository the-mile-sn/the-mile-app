"use strict";
/* Sidebar icons from @hugeicons/core-free-icons (Stroke Rounded, MIT).
   Copyright (c) 2025 Hugeicons. See docs/HUGEICONS_LICENSE.md. */
/* Shared The Mile navigation: identical markup, page-appropriate controls.
   Must run before the per-page deferred scripts. No inline event handlers. */
(()=>{
 const mount=document.querySelector(".tm-admin-sidebar[data-tm-nav-page]");
 if(!mount)return;
 const template=document.createElement("template");
 template.innerHTML="<aside class=\"tm-admin-sidebar\" aria-label=\"Navegação do Backoffice\">\n  <div class=\"tm-admin-brand\"><a class=\"tm-admin-brand-home\" href=\"/\"><svg class=\"tm-admin-brand-wordmark\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 1605 244\" role=\"img\" aria-label=\"The Mile\"><path fill=\"currentColor\" fill-rule=\"evenodd\" d=\"M1221 74L1221 229L1261 229L1261 74ZM1437 88L1423 102L1415 114L1409 129L1408 137L1407 138L1407 146L1406 147L1407 166L1411 180L1420 196L1424 201L1436 212L1445 218L1466 227L1469 227L1478 230L1483 230L1484 231L1492 231L1493 232L1512 232L1513 231L1523 231L1524 230L1535 229L1555 223L1567 217L1580 208L1588 201L1569 183L1567 183L1560 189L1549 196L1531 203L1521 204L1520 205L1493 205L1492 204L1488 204L1473 199L1463 193L1452 182L1447 173L1445 166L1445 158L1446 157L1592 157L1593 156L1592 137L1587 120L1578 104L1574 99L1561 87L1546 78L1525 71L1514 70L1513 69L1486 69L1485 70L1474 71L1458 76L1446 82ZM1446 128L1451 117L1457 110L1465 104L1481 97L1492 96L1493 95L1506 95L1507 96L1513 96L1523 99L1539 108L1551 121L1555 131L1555 135L1554 136L1447 136L1446 135ZM535 89L522 102L517 109L511 121L508 130L507 138L506 139L506 148L505 149L506 165L507 166L507 170L510 180L519 196L523 201L535 212L544 218L565 227L568 227L577 230L582 230L583 231L591 231L592 232L611 232L612 231L623 231L624 230L634 229L654 223L671 214L687 201L668 183L666 183L659 189L648 196L630 203L620 204L619 205L593 205L592 204L587 204L572 199L562 193L552 183L545 170L545 167L544 166L544 158L545 157L691 157L692 156L692 144L691 143L690 132L686 120L681 110L674 100L664 90L656 84L643 77L624 71L613 70L612 69L585 69L584 70L573 71L557 76L545 82ZM545 128L551 116L564 104L580 97L591 96L592 95L605 95L606 96L612 96L622 99L629 102L638 108L650 121L653 127L654 135L653 136L546 136L545 135ZM1222 16L1222 46L1260 46L1260 15L1223 15ZM1321 8L1321 229L1359 229L1359 8ZM850 8L850 229L890 229L890 56L891 55L921 105L923 110L931 122L933 127L941 139L943 144L951 156L953 161L961 173L963 178L971 190L973 195L981 207L983 212L991 224L993 229L1014 229L1117 55L1118 56L1118 229L1159 229L1159 8L1102 8L1100 13L1078 50L1075 57L1073 59L1071 64L1069 66L1067 71L1045 108L1042 115L1040 117L1038 122L1016 159L1008 175L1005 178L984 140L979 133L965 107L944 72L942 67L937 60L923 34L910 13L908 8ZM285 8L285 229L323 229L323 157L324 156L324 151L328 138L336 124L349 110L356 105L366 100L372 98L376 98L377 97L393 97L394 98L401 99L408 103L415 110L419 118L420 126L421 127L421 229L461 229L461 128L460 127L460 119L459 118L459 114L457 107L452 96L447 89L440 82L433 77L418 71L406 70L405 69L381 71L367 75L351 83L343 89L334 98L324 112L323 111L323 8ZM8 8L8 42L104 42L105 43L105 229L146 229L146 43L147 42L243 42L243 8Z\"/></svg><svg class=\"tm-admin-brand-monogram\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"840 0 330 244\" aria-hidden=\"true\"><path fill=\"currentColor\" d=\"M850 8L850 229L890 229L890 56L891 55L921 105L923 110L931 122L933 127L941 139L943 144L951 156L953 161L961 173L963 178L971 190L973 195L981 207L983 212L991 224L993 229L1014 229L1117 55L1118 56L1118 229L1159 229L1159 8L1102 8L1100 13L1078 50L1075 57L1073 59L1071 64L1069 66L1067 71L1045 108L1042 115L1040 117L1038 122L1016 159L1008 175L1005 178L984 140L979 133L965 107L944 72L942 67L937 60L923 34L910 13L908 8Z\"/></svg></a></div>\n  <div class=\"tm-admin-mobile-nav-track\" role=\"region\" aria-label=\"Navegação horizontal do Backoffice\" tabindex=\"0\">\n  <nav class=\"tm-admin-side-nav\" aria-label=\"Áreas principais\">\n    <a href=\"/\" class=\"tm-admin-nav-link\" id=\"tm-admin-nav-dashboard\"><span class=\"tm-admin-nav-icon\" aria-hidden=\"true\"><svg class=\"tm-admin-side-icon\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" aria-hidden=\"true\" data-hugeicons=\"Home09Icon\"><path d=\"M13 13.5032H11C10.1716 13.5032 9.5 14.1748 9.5 15.0032V20.5012C9.5 21.0539 9.05114 21.5032 8.49854 21.4977C6.17337 21.4744 4.88133 21.3333 4.02513 20.4771C3 19.452 3 17.8021 3 14.5023V11.9918C3 10.3106 3 9.46999 3.3559 8.74231C3.71179 8.01463 4.37533 7.49854 5.70241 6.46637L7.70242 4.91081C9.76689 3.30511 10.7991 2.50226 12 2.50226C13.2009 2.50226 14.2331 3.30511 16.2976 4.91081L18.2976 6.46636C19.6247 7.49854 20.2882 8.01463 20.6441 8.74231C21 9.46999 21 10.3106 21 11.9918V14.5023C21 17.8021 21 19.452 19.9749 20.4771C19.1187 21.3333 17.8266 21.4744 15.5015 21.4977C14.9489 21.5032 14.5 21.0539 14.5 20.5012V15.0032C14.5 14.1748 13.8284 13.5032 13 13.5032Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/></svg></span><span>Início</span></a>\n    <a href=\"/?nav=players\" class=\"tm-admin-nav-link\" id=\"tm-admin-nav-players\"><span class=\"tm-admin-nav-icon\" aria-hidden=\"true\"><svg class=\"tm-admin-side-icon\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" aria-hidden=\"true\" data-hugeicons=\"UsersRoundIcon\"><path d=\"M13 11C13 8.79086 11.2091 7 9 7C6.79086 7 5 8.79086 5 11C5 13.2091 6.79086 15 9 15C11.2091 15 13 13.2091 13 11Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M11.0386 7.55773C11.0131 7.37547 11 7.18927 11 7C11 4.79086 12.7909 3 15 3C17.2091 3 19 4.79086 19 7C19 9.20914 17.2091 11 15 11C14.2554 11 13.5584 10.7966 12.9614 10.4423\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M15 21C15 17.6863 12.3137 15 9 15C5.68629 15 3 17.6863 3 21\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M21 17C21 13.6863 18.3137 11 15 11\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/></svg></span><span>Clientes</span></a>\n<a href=\"/admin-consultas\" class=\"tm-admin-nav-link\" id=\"tm-admin-nav-consultations\"><span class=\"tm-admin-nav-icon\" aria-hidden=\"true\"><svg class=\"tm-admin-side-icon\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" aria-hidden=\"true\" data-hugeicons=\"TaskDone01Icon\"><path d=\"M9 4H7.5C5.567 4 4 5.567 4 7.5V18.5C4 20.433 5.567 22 7.5 22H16.5C18.433 22 20 20.433 20 18.5V7.5C20 5.567 18.433 4 16.5 4H15\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M9 4C9 2.89543 9.89543 2 11 2H13C14.1046 2 15 2.89543 15 4C15 5.10457 14.1046 6 13 6H11C9.89543 6 9 5.10457 9 4Z\" stroke=\"currentColor\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M8.5 14L10.5 16L15.5 11\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/></svg></span><span>Consultas</span></a>\n<a href=\"/food-library\" class=\"tm-admin-nav-link\" id=\"tm-admin-nav-food-library\"><span class=\"tm-admin-nav-icon\" aria-hidden=\"true\"><svg class=\"tm-admin-side-icon\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" aria-hidden=\"true\" data-hugeicons=\"LibraryBigIcon\"><path d=\"M13.9916 9.71545L18.8212 8.40196\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M13.3322 7.21514C13.0947 6.31531 12.9759 5.86539 13.0806 5.47836C13.1488 5.22667 13.2813 4.99708 13.4652 4.81224C13.748 4.528 14.197 4.40588 15.0951 4.16165C16.0053 3.9141 16.4604 3.79033 16.8515 3.89515C17.1058 3.96329 17.3377 4.09715 17.5238 4.28329C17.8102 4.56961 17.9306 5.02563 18.1714 5.93765L21.0349 16.7849C21.2725 17.6847 21.3913 18.1346 21.2865 18.5217C21.2184 18.7734 21.0859 19.0029 20.902 19.1878C20.6192 19.472 20.1701 19.5941 19.2721 19.8384C18.3619 20.0859 17.9068 20.2097 17.5156 20.1049C17.2614 20.0367 17.0295 19.9029 16.8433 19.7167C16.557 19.4304 16.4366 18.9744 16.1958 18.0624L13.3322 7.21514Z\" stroke=\"currentColor\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M2.66736 6.38C2.66736 5.44539 2.66736 4.97808 2.86832 4.63C2.99997 4.40198 3.18933 4.21262 3.41736 4.08097C3.76543 3.88 4.23274 3.88 5.16736 3.88C6.10197 3.88 6.56928 3.88 6.91736 4.08097C7.14539 4.21262 7.33474 4.40198 7.4664 4.63C7.66736 4.97808 7.66736 5.44539 7.66736 6.38V17.6199C7.66736 18.5545 7.66736 19.0218 7.4664 19.3699C7.33474 19.5979 7.14539 19.7873 6.91736 19.9189C6.56928 20.1199 6.10197 20.1199 5.16736 20.1199C4.23274 20.1199 3.76543 20.1199 3.41736 19.9189C3.18933 19.7873 2.99997 19.5979 2.86832 19.3699C2.66736 19.0218 2.66736 18.5545 2.66736 17.6199V6.38Z\" stroke=\"currentColor\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M2.66736 8.95508H7.66736\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M7.66736 8.95508H12.6674\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M7.66736 6.38C7.66736 5.44539 7.66736 4.97808 7.86832 4.63C7.99997 4.40198 8.18933 4.21262 8.41736 4.08097C8.76543 3.88 9.23274 3.88 10.1674 3.88C11.102 3.88 11.5693 3.88 11.9174 4.08097C12.1454 4.21262 12.3347 4.40198 12.4664 4.63C12.6674 4.97808 12.6674 5.44539 12.6674 6.38V17.6199C12.6674 18.5545 12.6674 19.0218 12.4664 19.3699C12.3347 19.5979 12.1454 19.7873 11.9174 19.9189C11.5693 20.1199 11.102 20.1199 10.1674 20.1199C9.23274 20.1199 8.76543 20.1199 8.41736 19.9189C8.18933 19.7873 7.99997 19.5979 7.86832 19.3699C7.66736 19.0218 7.66736 18.5545 7.66736 17.6199V6.38Z\" stroke=\"currentColor\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/></svg></span><span>Biblioteca</span><svg class=\"tm-admin-nav-chevron\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" aria-hidden=\"true\"><path d=\"m9 6 6 6-6 6\"/></svg></a><div class=\"tm-admin-recipes-subnav tm-admin-food-subnav\" id=\"tm-admin-food-subnav\"><a href=\"/?nav=food-library\" class=\"tm-admin-subnav-link\" id=\"tm-admin-nav-foods\">Alimentos</a><a href=\"/?nav=nutrition-supplements\" class=\"tm-admin-subnav-link\" id=\"tm-admin-nav-nutrition-supplements\">Suplementos</a><a href=\"/?nav=visual-portions\" class=\"tm-admin-subnav-link\" id=\"tm-admin-nav-visual-portions\">Porções visuais</a><a href=\"/?nav=dishes\" class=\"tm-admin-subnav-link\" id=\"tm-admin-nav-dishes\">Pratos</a><a href=\"/?nav=recipe-library\" class=\"tm-admin-subnav-link\" id=\"tm-admin-nav-recipe-library\">Receitas</a><a href=\"/?nav=equivalents\" class=\"tm-admin-subnav-link\" id=\"tm-admin-nav-equivalents\">Equivalentes</a></div><a href=\"/create-plan\" class=\"tm-admin-nav-link\" id=\"tm-admin-nav-create-plan\"><span class=\"tm-admin-nav-icon\" aria-hidden=\"true\"><svg class=\"tm-admin-side-icon\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" aria-hidden=\"true\" data-hugeicons=\"Files01Icon\"><path d=\"M14.4998 19H12.4998C9.67139 19 8.25718 19 7.3785 18.1213C6.49982 17.2426 6.49982 15.8284 6.49982 13V8C6.49982 5.17157 6.49982 3.75736 7.3785 2.87868C8.25718 2 9.67139 2 12.4998 2H13.843C14.6605 2 15.0692 2 15.4368 2.15224C15.8043 2.30448 16.0933 2.59351 16.6714 3.17157L19.3282 5.82843C19.9063 6.40648 20.1953 6.69552 20.3476 7.06306C20.4998 7.4306 20.4998 7.83935 20.4998 8.65685V13C20.4998 15.8284 20.4998 17.2426 19.6211 18.1213C18.7425 19 17.3282 19 14.4998 19Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M14.9998 2.5V3.5C14.9998 5.38562 14.9998 6.32843 15.5856 6.91421C16.1714 7.5 17.1142 7.5 18.9998 7.5H19.9998\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M6.49945 5C4.8426 5 3.49945 6.34315 3.49945 8V16C3.49945 18.8285 3.49945 20.2427 4.37813 21.1213C5.25681 22 6.67102 22 9.49945 22H14.4998C16.1566 22 17.4998 20.6568 17.4998 19\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M10 11H14M10 15H17\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/></svg></span><span>Planos</span></a>\n        <a href=\"/?nav=planning\" class=\"tm-admin-nav-link\" id=\"tm-admin-nav-planning\"><span class=\"tm-admin-nav-icon\" aria-hidden=\"true\"><svg class=\"tm-admin-side-icon\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" aria-hidden=\"true\" data-hugeicons=\"StrategyIcon\"><path d=\"M18 11L20.3458 8.84853C20.7819 8.44853 21 8.24853 21 8M18 5L20.3458 7.15147C20.7819 7.55147 21 7.75147 21 8M21 8C3 8 3 21 3 21\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><circle cx=\"5.5\" cy=\"5.5\" r=\"2.5\" stroke=\"currentColor\" stroke-width=\"1.5\"/><path d=\"M13 21L15.5 18.5M15.5 18.5L18 16M15.5 18.5L18 21M15.5 18.5L13 16\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-width=\"1.5\"/></svg></span><span>Planeamento</span></a>\n    <a href=\"/?nav=assessments\" class=\"tm-admin-nav-link\" id=\"tm-admin-nav-assessments\"><span class=\"tm-admin-nav-icon\" aria-hidden=\"true\"><svg class=\"tm-admin-side-icon\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" aria-hidden=\"true\" data-hugeicons=\"Chart03Icon\"><path d=\"M3 4V14C3 16.8284 3 18.2426 3.87868 19.1213C4.75736 20 6.17157 20 9 20H21\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M6 14L9.25 10.75C9.89405 10.1059 10.2161 9.78392 10.5927 9.67766C10.8591 9.60254 11.1409 9.60254 11.4073 9.67766C11.7839 9.78392 12.1059 10.1059 12.75 10.75C13.3941 11.3941 13.7161 11.7161 14.0927 11.8223C14.3591 11.8975 14.6409 11.8975 14.9073 11.8223C15.2839 11.7161 15.6059 11.3941 16.25 10.75L20 7\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/></svg></span><span>Avaliações</span></a><a href=\"/?nav=forms\" class=\"tm-admin-nav-link\" id=\"tm-admin-nav-forms\"><span class=\"tm-admin-nav-icon\" aria-hidden=\"true\"><svg class=\"tm-admin-side-icon\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" aria-hidden=\"true\" data-hugeicons=\"Link05Icon\"><path d=\"M13.5 17H17C19.7614 17 22 14.7614 22 12C22 9.23858 19.7614 7 17 7H13.5M10.5 17H7C4.23858 17 2 14.7614 2 12C2 9.23858 4.23858 7 7 7H10.5\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-width=\"1.5\"/><path d=\"M9 12H15\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-width=\"1.5\"/></svg></span><span>Formulários</span></a>\n  <a href=\"/admin-appointments\" class=\"tm-admin-nav-link\" id=\"tm-admin-nav-appointments\"><span class=\"tm-admin-nav-icon\" aria-hidden=\"true\"><svg class=\"tm-admin-side-icon\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" aria-hidden=\"true\" data-hugeicons=\"CalendarDaysIcon\"><path d=\"M12 17.875V18M12.25 18C12.25 18.1381 12.1381 18.25 12 18.25C11.8619 18.25 11.75 18.1381 11.75 18C11.75 17.8619 11.8619 17.75 12 17.75C12.1381 17.75 12.25 17.8619 12.25 18Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M12 13.875V14M12.25 14C12.25 14.1381 12.1381 14.25 12 14.25C11.8619 14.25 11.75 14.1381 11.75 14C11.75 13.8619 11.8619 13.75 12 13.75C12.1381 13.75 12.25 13.8619 12.25 14Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M7.25 17.875V18M7.5 18C7.5 18.1381 7.38807 18.25 7.25 18.25C7.11193 18.25 7 18.1381 7 18C7 17.8619 7.11193 17.75 7.25 17.75C7.38807 17.75 7.5 17.8619 7.5 18Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M7.25 13.875V14M7.5 14C7.5 14.1381 7.38807 14.25 7.25 14.25C7.11193 14.25 7 14.1381 7 14C7 13.8619 7.11193 13.75 7.25 13.75C7.38807 13.75 7.5 13.8619 7.5 14Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M16.75 13.875V14M17 14C17 14.1381 16.8881 14.25 16.75 14.25C16.6119 14.25 16.5 14.1381 16.5 14C16.5 13.8619 16.6119 13.75 16.75 13.75C16.8881 13.75 17 13.8619 17 14Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M16 2V6M8 2V6\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M3 10H21\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M13 4H11C7.22876 4 5.34315 4 4.17157 5.17157C3 6.34315 3 8.22876 3 12V14C3 17.7712 3 19.6569 4.17157 20.8284C5.34315 22 7.22876 22 11 22H13C16.7712 22 18.6569 22 19.8284 20.8284C21 19.6569 21 17.7712 21 14V12C21 8.22876 21 6.34315 19.8284 5.17157C18.6569 4 16.7712 4 13 4Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/></svg></span><span>Agenda</span></a>\n  <a href=\"/?nav=translations\" class=\"tm-admin-nav-link\" id=\"tm-admin-nav-translations\" hidden><span class=\"tm-admin-nav-icon\" aria-hidden=\"true\"><svg class=\"tm-admin-side-icon\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M2 5h12M7 2v3M4 9l7 7M5 15l6-6M12 21l5-11 5 11M14 17h6\"/></svg></span><span>Traduções</span></a>\n  </nav>\n  <button type=\"button\" class=\"tm-admin-more-trigger\" aria-controls=\"tm-admin-account-actions\" aria-expanded=\"false\" aria-haspopup=\"true\" title=\"Mais opções\"><svg viewBox=\"0 0 24 24\" width=\"19\" height=\"19\" fill=\"currentColor\" aria-hidden=\"true\"><circle cx=\"5\" cy=\"12\" r=\"1.7\"/><circle cx=\"12\" cy=\"12\" r=\"1.7\"/><circle cx=\"19\" cy=\"12\" r=\"1.7\"/></svg><span>Mais</span></button>\n  </div>\n  <div class=\"tm-admin-sidebar-spacer\"></div>\n  <nav class=\"tm-admin-side-nav\" aria-label=\"Conta e configurações\" id=\"tm-admin-account-actions\">\n    <a href=\"/?nav=settings\" class=\"tm-admin-nav-link\" aria-label=\"Definições\" title=\"Definições\"><span class=\"tm-admin-nav-icon\" aria-hidden=\"true\"><svg class=\"tm-admin-side-icon\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" aria-hidden=\"true\" data-hugeicons=\"Settings02Icon\"><path d=\"M15.5 12C15.5 13.933 13.933 15.5 12 15.5C10.067 15.5 8.5 13.933 8.5 12C8.5 10.067 10.067 8.5 12 8.5C13.933 8.5 15.5 10.067 15.5 12Z\" stroke=\"currentColor\" stroke-width=\"1.5\"/><path d=\"M21.011 14.0965C21.5329 13.9558 21.7939 13.8854 21.8969 13.7508C22 13.6163 22 13.3998 22 12.9669V11.0332C22 10.6003 22 10.3838 21.8969 10.2493C21.7938 10.1147 21.5329 10.0443 21.011 9.90358C19.0606 9.37759 17.8399 7.33851 18.3433 5.40087C18.4817 4.86799 18.5509 4.60156 18.4848 4.44529C18.4187 4.28902 18.2291 4.18134 17.8497 3.96596L16.125 2.98673C15.7528 2.77539 15.5667 2.66972 15.3997 2.69222C15.2326 2.71472 15.0442 2.90273 14.6672 3.27873C13.208 4.73448 10.7936 4.73442 9.33434 3.27864C8.95743 2.90263 8.76898 2.71463 8.60193 2.69212C8.43489 2.66962 8.24877 2.77529 7.87653 2.98663L6.15184 3.96587C5.77253 4.18123 5.58287 4.28891 5.51678 4.44515C5.45068 4.6014 5.51987 4.86787 5.65825 5.4008C6.16137 7.3385 4.93972 9.37763 2.98902 9.9036C2.46712 10.0443 2.20617 10.1147 2.10308 10.2492C2 10.3838 2 10.6003 2 11.0332V12.9669C2 13.3998 2 13.6163 2.10308 13.7508C2.20615 13.8854 2.46711 13.9558 2.98902 14.0965C4.9394 14.6225 6.16008 16.6616 5.65672 18.5992C5.51829 19.1321 5.44907 19.3985 5.51516 19.5548C5.58126 19.7111 5.77092 19.8188 6.15025 20.0341L7.87495 21.0134C8.24721 21.2247 8.43334 21.3304 8.6004 21.3079C8.76746 21.2854 8.95588 21.0973 9.33271 20.7213C10.7927 19.2644 13.2088 19.2643 14.6689 20.7212C15.0457 21.0973 15.2341 21.2853 15.4012 21.3078C15.5682 21.3303 15.7544 21.2246 16.1266 21.0133L17.8513 20.034C18.2307 19.8187 18.4204 19.711 18.4864 19.5547C18.5525 19.3984 18.4833 19.132 18.3448 18.5991C17.8412 16.6616 19.0609 14.6226 21.011 14.0965Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-width=\"1.5\"/></svg></span><span>Definições</span></a>\n    <a href=\"/?nav=account\" class=\"tm-admin-nav-link\" aria-label=\"Minha conta\" title=\"Minha conta\"><span class=\"tm-admin-nav-icon\" aria-hidden=\"true\"><svg class=\"tm-admin-side-icon\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" aria-hidden=\"true\" data-hugeicons=\"User03Icon\"><path d=\"M20 21C20 18.7328 20 17.5992 19.5929 16.7097C19.1649 15.7746 18.4287 15.0144 17.5071 14.5558C16.6305 14.1196 15.5 14 13.2263 14.0051L10.7728 14C8.49999 14 7.39496 14.1069 6.52924 14.528C5.57859 14.9904 4.82688 15.7651 4.39412 16.7284C4.00001 17.6057 4.00001 18.7371 4 21\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/><path d=\"M16 7C16 9.20914 14.2091 11 12 11C9.79086 11 8 9.20914 8 7C8 4.79086 9.79086 3 12 3C14.2091 3 16 4.79086 16 7Z\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"/></svg></span><span>Minha conta</span></a>\n  </nav>\n</aside>";
 const nav=template.content.firstElementChild;
 if(!nav)return;
 const page=mount.dataset.tmNavPage;
 if(page==="admin"){
  const actions=["dashboard","players","planning","create-plan","food-library","foods","visual-portions","nutrition-supplements","dishes","recipe-library","equivalents","translations","assessments","forms"];
  const toButton=(link,id)=>{
   const button=document.createElement("button");
   button.type="button";
   for(const attr of link.attributes)if(attr.name!=="href")button.setAttribute(attr.name,attr.value);
   if(id)button.id=id;
   button.innerHTML=link.innerHTML;
   link.replaceWith(button);
   return button;
  };
  for(const name of actions){
   const link=nav.querySelector("#tm-admin-nav-"+name);
   if(!link)return;
   const button=toButton(link);
   if(name==="food-library"){
    button.setAttribute("aria-expanded","false");
    button.setAttribute("aria-controls","tm-admin-food-subnav");
   }
  }
  for(const id of ["tm-admin-food-subnav"]){const subnav=nav.querySelector("#"+id);if(subnav)subnav.hidden=true;}
  const brand=nav.querySelector(".tm-admin-brand-home");
  if(!brand)return;
  const brandButton=toButton(brand,"tm-admin-brand-home");
  brandButton.setAttribute("aria-label","Voltar ao Início");
  for(const [key,id] of [["settings","tm-admin-nav-settings"],["account","tm-admin-nav-account"]]){
   const link=nav.querySelector('[href="/?nav='+key+'"]');
   if(!link)return;
   toButton(link,id);
  }
 }else if(page!=="create-plan"&&page!=="food-library"&&page!=="appointments"&&page!=="consultations"&&page!=="assessments")return;
 const active=nav.querySelector(page==="food-library"?"#tm-admin-nav-food-library":page==="create-plan"?"#tm-admin-nav-create-plan":page==="appointments"?"#tm-admin-nav-appointments":page==="consultations"?"#tm-admin-nav-consultations":page==="assessments"?"#tm-admin-nav-assessments":"#tm-admin-nav-dashboard");
 if(!active)return;
 active.classList.add("is-active");
 active.setAttribute("aria-current","page");
 if(page==="food-library"){
  const foodMenu=nav.querySelector("#tm-admin-food-subnav");
  const foodEntry=nav.querySelector("#tm-admin-nav-foods");
  if(foodMenu)foodMenu.hidden=false;
  if(foodEntry){foodEntry.classList.add("is-active");foodEntry.setAttribute("aria-current","page");}
  active.setAttribute("aria-expanded","true");
 }
 mount.replaceWith(nav);
 if(page==="admin"){
  // On desktop with a precise hover pointer the rail is compact by default.
  // Hover/focus expands its visual width over the content via CSS, without
  // resizing the workspace grid or moving any cards. Tablets without hover
  // keep the normal full sidebar; mobile uses the original horizontal nav.
  const workspace=document.getElementById("admin-workspace");
  if(workspace){
   workspace.classList.add("tm-sidebar-hover-enabled");
   for(const button of nav.querySelectorAll(".tm-admin-nav-link")){
    const label=button.querySelector("span:not(.tm-admin-nav-icon)")?.textContent?.trim();
    if(label&&!button.hasAttribute("title"))button.setAttribute("title",label);
    if(label&&!button.hasAttribute("aria-label"))button.setAttribute("aria-label",label);
   }
   // 30/11: a Biblioteca e o «Mais» abrem por clique num painel ao lado (tm-nav.js); nada abre ao passar o rato.
  }
 }
})();
/* Conta de nutricionista (18/12/2026): no menu só aparecem as zonas já abertas para ela
   e a que tem acesso. As restantes continuam fechadas no servidor. */
window.tmStaffNav=function(user){
 if(!user||user.role!=="nutritionist")return;
 const OPEN={inicio:"tm-admin-nav-dashboard",clientes:"tm-admin-nav-players",consultas:"tm-admin-nav-consultations",agenda:"tm-admin-nav-appointments",avaliacoes:"tm-admin-nav-assessments",planos:"tm-admin-nav-create-plan",planeamento:"tm-admin-nav-planning",
  biblioteca:"tm-admin-nav-food-library",biblioteca_alimentos:"tm-admin-nav-foods",biblioteca_suplementos:"tm-admin-nav-nutrition-supplements",
  biblioteca_pratos:"tm-admin-nav-dishes",biblioteca_receitas:"tm-admin-nav-recipe-library"};
 // Avaliações têm uma página própria para as nutricionistas (sem o resto do backoffice).
 const asLink=document.getElementById("tm-admin-nav-assessments");if(asLink&&asLink.tagName==="A")asLink.setAttribute("href","/admin-avaliacoes");
 const libLink=document.getElementById("tm-admin-nav-food-library");if(libLink&&libLink.tagName==="A")libLink.setAttribute("href","/?nav=food-library");
 const raw=user.access||{},on=k=>raw[k]&&raw[k]!=="none";
 // Clientes aparece a quem tem Consultas ou Acompanhamentos (só as suas pessoas).
 const lib=on("planeamento")||on("planos")?"all":"none";
 const access={...raw,inicio:"own",clientes:on("consultas")||on("acompanhamentos")?"own":"none",
  biblioteca:lib,biblioteca_alimentos:lib,biblioteca_suplementos:lib,biblioteca_pratos:lib,biblioteca_receitas:lib};
 document.documentElement.classList.add("tm-staff");
 // Bibliotecas (19/12/2026): eliminar é só dos administradores — o botão fica visível mas bloqueado.
 const LOCKED=".food-delete-icon,.recipe-delete,.recipe-category-delete-icon,.dish-table-delete,.tm-supp-library-remove";
 const lock=root=>{for(const b of root.querySelectorAll(LOCKED)){if(b.disabled)continue;b.disabled=true;b.title="Só administradores";b.setAttribute("aria-disabled","true");}};
 lock(document);
 new MutationObserver(()=>lock(document)).observe(document.body,{childList:true,subtree:true});
 document.querySelectorAll(".tm-admin-sidebar .tm-admin-nav-link, .tm-admin-sidebar .tm-admin-subnav-link, .tm-admin-sidebar .tm-admin-more-trigger, .tm-admin-sidebar .tm-admin-recipes-subnav").forEach(a=>{
  // A caixa do submenu da Biblioteca fica se a Biblioteca estiver aberta (as Porções visuais não).
  const ok=Object.entries(OPEN).some(([area,id])=>a.id===id&&access[area]&&access[area]!=="none")||(a.id==="tm-admin-food-subnav"&&lib!=="none");
  if(!ok){a.setAttribute("data-staff-off","");a.style.setProperty("display","none","important");}
 });
 const home="/";   // Início (18/12/2026)
 document.querySelectorAll(".tm-admin-brand-home").forEach(a=>a.setAttribute("href",home));
 const hideHeadings=()=>document.querySelectorAll(".tm-admin-sidebar .tm-admin-nav-heading").forEach(h=>h.style.setProperty("display","none","important"));
 hideHeadings();setTimeout(hideHeadings,300);window.addEventListener("load",hideHeadings,{once:true});
 // «Terminar sessão» (a página «Minha conta» ainda não está aberta para ela).
 const acct=document.getElementById("tm-admin-account-actions");
 if(acct&&!acct.querySelector(".tm-staff-logout")){
  const out=document.createElement("button");out.type="button";out.className="tm-admin-nav-link tm-staff-logout";
  out.setAttribute("aria-label","Terminar sessão");out.title="Terminar sessão";
  out.innerHTML='<span class="tm-admin-nav-icon" aria-hidden="true"><svg class="tm-admin-side-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 17.6C14.9 19.7 13.1 21.4 10.9 21.4c-.4 0-.8 0-1.2-.1-3.4-.5-5.6-3.6-5.6-9.3s2.2-8.8 5.6-9.3c.4-.1.8-.1 1.2-.1 2.2 0 4 1.7 4.1 3.8"/><path d="M21 12H10m11 0-3-3m3 3-3 3"/></svg></span><span>Terminar sessão</span>';
  out.addEventListener("click",async()=>{
   const me=await fetch("/api/me",{credentials:"same-origin",cache:"no-store"}).then(r=>r.json()).catch(()=>({}));
   await fetch("/api/logout",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json","X-CSRF-Token":me.csrf||""},body:"{}"}).catch(()=>null);
   location.replace("/");
  });
  acct.append(out);
  // Modo claro / escuro (18/12/2026): as nutricionistas não têm «Minha conta»; o botão fica aqui.
  const theme=document.createElement("button");theme.type="button";theme.className="tm-admin-nav-link tm-staff-theme";
  const sun='<path d="M12 4V2M12 22v-2M4 12H2m20 0h-2M5.6 5.6 4.2 4.2m15.6 15.6-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4"/><circle cx="12" cy="12" r="4"/>';
  const moon='<path d="M21 14.5A8.5 8.5 0 0 1 9.5 3a8.5 8.5 0 1 0 11.5 11.5Z"/>';
  const paintTheme=()=>{
   const dark=document.documentElement.dataset.adminTheme!=="light",label=dark?"Modo claro":"Modo escuro";
   theme.innerHTML='<span class="tm-admin-nav-icon" aria-hidden="true"><svg class="tm-admin-side-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">'+(dark?sun:moon)+'</svg></span><span></span>';
   theme.lastElementChild.textContent=label;theme.title=label;theme.setAttribute("aria-label",label);
  };
  theme.addEventListener("click",()=>{
   const next=document.documentElement.dataset.adminTheme==="light"?"dark":"light";
   document.documentElement.dataset.adminTheme=next;try{localStorage.setItem("tm-admin-theme",next);}catch(_){}
   document.querySelectorAll("[data-admin-theme-choice]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.adminThemeChoice===next)));
   paintTheme();
  });
  paintTheme();acct.insertBefore(theme,out);
 }
 // Telemóvel (18/12/2026): barra simples com até 4 zonas e «Mais» (como a dos administradores); no «Mais» ficam as restantes
 // zonas, o modo claro/escuro e «Terminar sessão».
 if(!document.querySelector(".tm-staff-tabbar")){
  const bar=document.createElement("nav");bar.className="tm-staff-tabbar";bar.setAttribute("aria-label","Navegação");
  const items=[];
  for(const [area,id] of Object.entries(OPEN)){
   const link=document.getElementById(id);
   if(!link||!access[area]||access[area]==="none"||area.startsWith("biblioteca_"))continue;
   const a=document.createElement("a");a.href=area==="avaliacoes"?"/admin-avaliacoes":link.getAttribute("href");
   if(link.classList.contains("is-active")||link.getAttribute("aria-current")==="page")a.classList.add("is-active");
   const icon=link.querySelector(".tm-admin-nav-icon svg");if(icon)a.append(icon.cloneNode(true));
   const label=document.createElement("span");label.textContent=area==="agenda"?"Agenda":area==="inicio"?"Início":link.textContent.trim();a.append(label);
   items.push(a);
  }
  const main=items.slice(0,4),rest=items.slice(4);
  // Se a zona ativa ficou no Perfil, troca com a última da barra (a página onde está fica sempre à vista).
  const activeRest=rest.findIndex(a=>a.classList.contains("is-active"));
  if(activeRest>=0&&main.length){const swap=main[main.length-1];main[main.length-1]=rest[activeRest];rest[activeRest]=swap;}
  main.forEach(a=>bar.append(a));
  const sheet=document.createElement("dialog");sheet.className="tm-staff-sheet";sheet.setAttribute("aria-label","Mais");
  const head=document.createElement("div");head.className="tm-staff-sheet-head";
  const who=document.createElement("strong");who.textContent=user.name||"";const mail=document.createElement("span");mail.textContent=user.email||"";
  head.append(who,mail);sheet.append(head);
  if(rest.length){const list=document.createElement("div");list.className="tm-staff-sheet-list";rest.forEach(a=>list.append(a));sheet.append(list);}
  const actions=document.createElement("div");actions.className="tm-staff-sheet-list";
  const themeBtn=acct&&acct.querySelector(".tm-staff-theme"),logout=acct&&acct.querySelector(".tm-staff-logout");
  if(themeBtn){
   const b=document.createElement("button");b.type="button";
   const paint=()=>{b.replaceChildren();const icon=themeBtn.querySelector("svg");if(icon)b.append(icon.cloneNode(true));
    const label=document.createElement("span");label.textContent=document.documentElement.dataset.adminTheme!=="light"?"Modo claro":"Modo escuro";b.append(label);};
   b.addEventListener("click",()=>{themeBtn.click();setTimeout(paint,0);});
   paint();actions.append(b);
  }
  if(logout){
   const b=document.createElement("button");b.type="button";
   const icon=logout.querySelector("svg");if(icon)b.append(icon.cloneNode(true));
   const label=document.createElement("span");label.textContent="Terminar sessão";b.append(label);
   b.addEventListener("click",()=>logout.click());actions.append(b);
  }
  sheet.append(actions);
  sheet.addEventListener("click",e=>{if(e.target===sheet)sheet.close();});
  const profile=document.createElement("button");profile.type="button";profile.className="tm-staff-tabbar-profile";
  profile.setAttribute("aria-haspopup","dialog");
  profile.insertAdjacentHTML("beforeend",'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/></svg>');
  const plabel=document.createElement("span");plabel.textContent="Mais";profile.append(plabel);
  if(rest.some(a=>a.classList.contains("is-active")))profile.classList.add("is-active");
  profile.addEventListener("click",()=>sheet.open?sheet.close():sheet.showModal());
  bar.append(profile);
  document.body.append(bar,sheet);
 }
};
