/* Karly · la mascotte, dessinée en SVG.
   Humeurs : idle (au repos), sleep (endormie), flash (appel de phares), drive (en route, de profil), still (immobile).
   Les animations sont dans css/karly.css et s'arrêtent si l'utilisateur a demandé moins de mouvement. */
(function (root) {
  "use strict";

  const face = (humeur) => `<svg class="m is-${humeur}" viewBox="-4 6 128 106" aria-hidden="true" focusable="false">
<ellipse class="m-shadow" cx="60" cy="102" rx="38" ry="4"/>
<g class="m-car"><rect x="26" y="84" width="19" height="17" rx="6" fill="#080C1C"/><rect x="75" y="84" width="19" height="17" rx="6" fill="#080C1C"/>
<g class="m-top"><rect x="10" y="46" width="15" height="11" rx="5.5" fill="#F2B21F"/><rect x="95" y="46" width="15" height="11" rx="5.5" fill="#F2B21F"/>
<path d="M32 58L38 33Q40 24 50 24H70Q80 24 82 33L88 58Z" fill="#FFCB3D"/><path d="M40 55L45 36Q46 31 51 31H69Q74 31 75 36L80 55Z" fill="#CFEAFF"/>
<path d="M51 37L48 48" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><rect x="17" y="50" width="86" height="42" rx="17" fill="#FFCB3D"/>
<ellipse cx="25.5" cy="80" rx="4.5" ry="3" fill="#FF8A66"/><ellipse cx="94.5" cy="80" rx="4.5" ry="3" fill="#FF8A66"/>
<g class="m-rays" fill="none" stroke="#F2B21F" stroke-width="3" stroke-linecap="round"><path d="M12 65L3 62M11 72H1M12 79L3 82M108 65L117 62M109 72H119M108 79L117 82"/></g>
<g class="m-eye"><circle cx="39" cy="68" r="11" fill="#fff"/><g class="m-pupil"><circle cx="41" cy="69" r="5.6" fill="#1B2440"/><circle cx="43.2" cy="66.6" r="1.9" fill="#fff"/></g></g>
<g class="m-eye"><circle cx="81" cy="68" r="11" fill="#fff"/><g class="m-pupil"><circle cx="83" cy="69" r="5.6" fill="#1B2440"/><circle cx="85.2" cy="66.6" r="1.9" fill="#fff"/></g></g>
<g class="m-lids"><circle cx="39" cy="68" r="11" fill="#F2B21F"/><circle cx="81" cy="68" r="11" fill="#F2B21F"/><path d="M31 68Q39 75 47 68M73 68Q81 75 89 68" fill="none" stroke="#1B2440" stroke-width="3.2" stroke-linecap="round"/></g>
<path class="m-mouth" d="M52 79Q60 87 68 79" fill="none" stroke="#1B2440" stroke-width="3.4" stroke-linecap="round"/><ellipse class="m-mouth-o" cx="60" cy="82" rx="3" ry="3.4" fill="#1B2440"/></g></g>
<g class="m-zzz"><text class="z z1" x="92" y="32" font-size="10">z</text><text class="z z2" x="99" y="24" font-size="13">z</text><text class="z z3" x="107" y="15" font-size="16">z</text></g></svg>`;

  const roue = (x) => `<g class="m-wheel"><circle cx="${x}" cy="87" r="11" fill="#080C1C"/><circle cx="${x}" cy="87" r="4.6" fill="#F2B21F"/><path d="M${x} 83.2v7.6M${x - 3.8} 87h7.6" stroke="#080C1C" stroke-width="1.6" stroke-linecap="round"/></g>`;

  const profil = (humeur) => `<svg class="m is-${humeur}" viewBox="-6 26 124 82" aria-hidden="true" focusable="false">
<ellipse class="m-shadow" cx="61" cy="98" rx="46" ry="4"/><path class="m-road" d="M-6 100H118" fill="none" stroke="#1B2440" stroke-width="2" stroke-linecap="round" stroke-dasharray="10 14"/>
<g class="m-lines" fill="none" stroke="#1B2440" stroke-width="3" stroke-linecap="round" opacity=".3"><path d="M5 60H10"/><path d="M3 70H9"/></g>
<g class="m-car"><path d="M15 80Q15 60 27 58L34 44Q38 34 49 34H66Q76 34 82 44L90 57Q105 59 107 72V80Q107 87 100 87H22Q15 87 15 80Z" fill="#FFCB3D"/>
<path d="M40 56L44 46Q46 41 51 41H57V56Z" fill="#CFEAFF"/><path d="M61 56V41H65Q70 41 73 46L79 56Z" fill="#CFEAFF"/>
<path d="M48 66H55" fill="none" stroke="#F2B21F" stroke-width="3" stroke-linecap="round"/><rect x="15" y="65" width="5" height="9" rx="2.5" fill="#FF5A45"/>
<ellipse cx="80" cy="74" rx="3.2" ry="2.2" fill="#FF8A66"/><circle cx="91" cy="69" r="7.4" fill="#fff"/><circle cx="92.6" cy="69.4" r="3.7" fill="#1B2440"/><circle cx="93.6" cy="67.8" r="1.3" fill="#fff"/>
<path d="M96 79Q100 81.5 103.5 77" fill="none" stroke="#1B2440" stroke-width="2.6" stroke-linecap="round"/></g>${roue(38)}${roue(85)}</svg>`;

  const HUMEURS = {
    idle: () => face("idle"),
    sleep: () => face("sleep"),
    flash: () => face("flash"),
    still: () => face("still"),
    drive: () => profil("drive"),
  };

  function html(humeur) {
    return (HUMEURS[humeur] || HUMEURS.still)();
  }

  /* Remplit tous les éléments [data-m="humeur"] trouvés sous `racine`. */
  function remplir(racine) {
    (racine || document).querySelectorAll("[data-m]").forEach((el) => {
      if (!el.firstChild) el.innerHTML = html(el.dataset.m);
    });
  }

  root.KarlyMascotte = { html, remplir };
})(typeof window !== "undefined" ? window : globalThis);
