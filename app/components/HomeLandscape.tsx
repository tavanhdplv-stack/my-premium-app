import React from 'react';
import styles from './Home.module.css';

// A low skyline leaves the shop details and the search field on clear paper.
export const HomeLandscape = React.memo(function HomeLandscape() {
  return (
    <svg className={styles.landscape} viewBox="0 0 600 156" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="home-mist" x2="0" y2="1">
          <stop offset=".60" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <mask id="home-horizon">
          <rect width="600" height="156" fill="url(#home-mist)" />
        </mask>
        <g id="home-pine">
          <path d="M0 0L-5 10L-2 9L-8 17L-3 16L-10 24L-1 22V27H1V22L10 24L4 16L8 17L2 9L5 10Z" />
        </g>
      </defs>
      <g mask="url(#home-horizon)">
        <circle cx="380" cy="46" r="36" fill="var(--sun)" />
        <g stroke="var(--cloud)" strokeLinecap="round" strokeWidth="3" opacity=".84">
          <path d="M79 59H170M94 52H133M141 52H156M395 43H476M421 36H452M460 36H484" />
          <path d="M215 69H250M310 29H356M296 29H304M558 47H590" strokeWidth="2" />
        </g>
        <g stroke="var(--birds)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M173 38Q180 35 187 42Q188 35 198 33M208 25Q214 24 217 28Q221 23 226 24M201 50Q208 50 211 55Q214 50 220 50" />
        </g>
        <path fill="var(--ridge-far)" d="M0 65Q20 53 39 61L94 83Q125 91 153 80T204 76L265 91L389 89Q434 57 456 70Q474 79 499 69L563 46Q578 41 600 49V150H0Z" />
        <path fill="var(--fuji)" d="M113 114Q191 102 229 85Q265 70 294 40L303 41L310 39L320 41L328 40Q355 68 399 86T493 114Z" />
        <path fill="var(--fuji-shadow)" d="M309 43L320 41L328 40Q355 68 399 86T493 114H320L306 75L301 80Z" />
        <path fill="var(--snow)" d="M263 66Q277 58 294 40L303 41L310 39L320 41L328 40Q343 55 363 67L340 60L346 70L322 55L327 67L313 57L305 69L304 57L284 79L292 60L276 69L281 61Z" />
        <path d="M263 66Q277 58 294 40L303 41L310 39L320 41L328 40Q343 55 363 67" stroke="var(--fuji)" strokeWidth="1.2" strokeLinejoin="round" />
        <path fill="var(--snow)" opacity=".46" d="M266 77L289 60L273 77L241 90ZM295 83L302 66L300 80L289 99ZM337 70L360 83L381 89L360 86Z" />
        <path fill="var(--ridge)" d="M0 65Q44 77 79 72T143 84T216 99L280 108Q318 113 358 96T432 87Q471 92 489 81Q516 64 541 65Q573 63 600 50V156H0Z" />
        <path fill="var(--lake)" d="M0 101H600V156H0Z" />
        <path d="M280 107H336M308 113H376M363 108H391M214 108H251M230 115H278" stroke="var(--snow)" opacity=".65" strokeWidth="2" strokeLinecap="round" />
        <g fill="var(--forest)">
          <path d="M0 67Q61 89 107 91Q143 93 159 102L247 112L100 115L0 132ZM600 62Q568 63 534 83L471 96L444 105L385 111L600 128Z" />
          <use href="#home-pine" transform="translate(9 39) scale(1.45)" />
          <use href="#home-pine" transform="translate(27 54) scale(1.12)" />
          <use href="#home-pine" transform="translate(43 67) scale(.78)" />
          <use href="#home-pine" transform="translate(68 72) scale(.68)" />
          <use href="#home-pine" transform="translate(117 82) scale(.56)" />
          <use href="#home-pine" transform="translate(534 66) scale(.8)" />
          <use href="#home-pine" transform="translate(549 51) scale(1.1)" />
          <use href="#home-pine" transform="translate(570 54) scale(.84)" />
          <use href="#home-pine" transform="translate(591 26) scale(1.62)" />
        </g>
      </g>
    </svg>
  );
});
