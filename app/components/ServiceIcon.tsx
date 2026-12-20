import type { ReactNode } from 'react';

// Small woodblock-style illustrations. Use flat fills so the silhouettes read
// even on the narrowest three-column layout.
const paper = '#fff9e9';
const ink = '#243c50';
const gold = '#f3bd59';
const red = '#d5533e';

function Coin({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle cy="2" r="10" fill="#b16b2e" />
      <circle r="10" fill={gold} />
      <circle r="7.3" stroke="#ffdf8b" strokeWidth="1.5" />
      <path d="M-3 -4V4M3 -4L-2 0L3 4M-5 0H4" stroke="#975121" strokeWidth="1.8" />
    </g>
  );
}

const illustrations = {
  stock: (
    <>
      <path fill="#cc7136" d="M7 18L31 6L56 18V43L32 56L7 43Z" />
      <path fill="#eea755" d="M7 18L32 30V56L7 43Z" />
      <path fill="#ffd994" d="M7 18L31 6L56 18L32 30Z" />
      <path fill="#fff1cc" d="M17 13L24 9.5L49 21.5L42 25Z" />
      <path fill="#f5cc88" d="M42 25L49 21.5V32L46 31L42 35Z" />
      <path d="M32 30L56 18" stroke="#b25f2f" strokeWidth="1.5" />
      <path d="M12 33L24 39V47L12 41Z" fill={paper} />
      <path d="M15 37L21 40" stroke="#a26232" strokeWidth="1.6" />
      <circle cx="49" cy="46" r="10.5" fill="#187c72" stroke={paper} strokeWidth="2" />
      <path d="M44.5 46L48 49.5L54 42.5" stroke="white" strokeWidth="2.8" />
    </>
  ),
  orders: (
    <>
      <path d="M18 18V14A8 8 0 0 1 34 14V18" stroke="#204e50" strokeWidth="3.5" />
      <path fill="#205955" d="M11 16H45L51 51L44 55H11Q6 55 7 50Z" />
      <path fill="#329580" d="M11 16H40L43 55H11Q6 55 7 50Z" />
      <path d="M18 20V23A7.5 7.5 0 0 0 33 23V20" stroke="#b8ead1" strokeWidth="3.2" />
      <g transform="rotate(9 45 37)">
        <rect x="30" y="21" width="27" height="34" rx="4" fill="#153f42" opacity=".25" />
        <rect x="30" y="19" width="27" height="34" rx="4" fill={paper} stroke="#71a598" strokeWidth="1" />
        <rect x="37" y="16" width="13" height="6" rx="2.5" fill={red} />
        <path d="M35 29L37 31L40 27M35 38L37 40L40 36" stroke="#217365" strokeWidth="2.2" />
        <path d="M45 29H52M45 38H52M36 46H48" stroke={ink} strokeWidth="2.4" />
      </g>
    </>
  ),
  expenses: (
    <>
      <g transform="rotate(-12 28 28)">
        <rect x="8" y="13" width="43" height="26" rx="4" fill="#337e6f" />
        <rect x="12" y="17" width="35" height="18" rx="2" stroke="#95d2ac" strokeWidth="2" />
        <circle cx="30" cy="26" r="6" fill="#95d2ac" />
      </g>
      <path d="M6 24H49Q53 24 53 29V49Q53 54 48 54H12Q6 54 6 48Z" fill="#a73731" />
      <rect x="6" y="24" width="45" height="27" rx="5" fill="#e06c54" />
      <path d="M15 30V44M10 39L15 44L20 39" stroke={paper} strokeWidth="3" />
      <Coin x={47} y={44} />
    </>
  ),
  bills: (
    <>
      <rect x="16" y="6" width="32" height="22" rx="3" fill="#bac8e3" />
      <rect x="19" y="6" width="26" height="20" rx="2" fill={paper} />
      <path d="M25 12H39M25 17H34" stroke="#7584a8" strokeWidth="2" />
      <rect x="6" y="20" width="52" height="27" rx="7" fill="#334878" />
      <rect x="6" y="20" width="52" height="19" rx="7" fill="#647fba" />
      <circle cx="49" cy="27" r="2.4" fill="#ffdc80" />
      <rect x="13" y="32" width="38" height="7" rx="3.5" fill={ink} />
      <path d="M18 36H46V57L41 54L36 57L32 54L28 57L23 54L18 57Z" fill={paper} stroke="#8593b1" strokeWidth="1.2" />
      <path d="M24 42H40M24 48H32" stroke={ink} strokeWidth="2.4" />
      <circle cx="39" cy="48" r="2.5" fill={red} />
    </>
  ),
  notes: (
    <>
      <path d="M23 23H49Q59 23 59 33V42Q59 50 52 51V58L42 51H29Q23 51 23 43Z" fill="#563f71" />
      <path d="M20 9H37Q48 9 48 20V31Q48 42 37 42H23L11 51V41Q5 39 5 31V20Q5 9 16 9Z" fill="#9978b2" />
      <path d="M25 17L15 25L25 33V28Q35 27 39 34Q38 21 25 22Z" fill={paper} />
      <path d="M39 46H49" stroke="#f0c6cd" strokeWidth="3" />
    </>
  ),
  reports: (
    <>
      <circle cx="44" cy="19" r="13" fill="#f1b461" />
      <path d="M8 30L24 17L34 23L51 8M42 8H51V17" stroke={ink} strokeWidth="3.5" />
      <rect x="9" y="38" width="11" height="15" rx="2.5" fill="#79b9bf" />
      <rect x="26" y="31" width="11" height="22" rx="2.5" fill="#368d99" />
      <rect x="43" y="23" width="11" height="30" rx="2.5" fill="#1b5a71" />
      <path d="M6 54H58" stroke={ink} strokeWidth="3" />
    </>
  ),
  cod: (
    <>
      <path fill="#db8a3a" d="M6 16H34V43H6Z" />
      <path fill="#f8bf68" d="M6 16L13 9H40L34 16Z" />
      <path fill={paper} d="M16 16L23 9H30L23 16V26L19 24L16 26Z" />
      <path d="M33 24H46L57 37V47H6V41H33Z" fill="#437e83" />
      <path d="M39 28H45L52 37H39Z" fill={paper} />
      <circle cx="16" cy="47" r="6" fill={ink} /><circle cx="16" cy="47" r="2.5" fill={paper} />
      <circle cx="44" cy="47" r="6" fill={ink} /><circle cx="44" cy="47" r="2.5" fill={paper} />
      <Coin x={47} y={16} />
    </>
  ),
  chat: (
    <>
      <path d="M12 33V29A20 20 0 0 1 52 29V41Q52 52 38 52" stroke={ink} strokeWidth="4.5" />
      <rect x="5" y="25" width="13" height="21" rx="6" fill="#388f84" />
      <rect x="46" y="25" width="13" height="21" rx="6" fill="#388f84" />
      <rect x="27" y="48" width="14" height="8" rx="4" fill={red} />
      <path d="M19 30A13 12 0 1 1 29 42L22 46L23 39Q19 36 19 30Z" fill="#8dd3b9" />
      <path d="M26 30H26.1M32 30H32.1M38 30H38.1" stroke={ink} strokeWidth="3.3" />
    </>
  ),
  issues: (
    <>
      <path d="M26 12Q32 2 38 12L58 46Q62 54 52 54H12Q2 54 6 46Z" fill="#be4738" />
      <path d="M32 15L51 47H13Z" fill="#f69164" />
      <path d="M32 24V35" stroke={paper} strokeWidth="5" />
      <circle cx="32" cy="42" r="2.8" fill={paper} />
    </>
  ),
  agent: (
    <>
      <rect x="11" y="22" width="42" height="31" rx="3" fill="#506e97" />
      <path d="M19 53V35H32V53" fill={paper} />
      <path d="M38 35H47V44H38Z" fill="#bbd9e6" />
      <path d="M6 22L13 9H51L58 22Q58 34 45 27Q38 34 32 27Q25 34 19 27Q6 34 6 22Z" fill={red} />
      <path d="M19 27V22L23 9H32V27Q25 34 19 27ZM45 27V22L41 9H51L58 22Q58 34 45 27Z" fill={paper} stroke="#cf7658" strokeWidth="1" />
      <path d="M8 54H56" stroke={ink} strokeWidth="3" />
    </>
  ),
  wallet: (
    <>
      <path d="M7 23Q6 16 14 15L43 8Q48 7 49 13V38H7Z" fill="#543d6d" />
      <path d="M14 20L44 13V26H14Z" fill={gold} />
      <rect x="7" y="20" width="48" height="33" rx="6" fill="#9773a7" />
      <path d="M14 26H33" stroke="#e7ccea" strokeWidth="2.5" />
      <rect x="36" y="30" width="23" height="13" rx="5" fill="#573e70" />
      <circle cx="43" cy="36.5" r="3" fill={gold} />
    </>
  ),
  add: (
    <>
      <path d="M12 21H46L50 49Q51 54 45 54H12Q6 54 7 49Z" fill="#347984" />
      <path d="M19 25V17A10 10 0 0 1 39 17V25" stroke={ink} strokeWidth="4" />
      <path d="M17 37H26M17 43H22" stroke={paper} strokeWidth="2.6" />
      <circle cx="46" cy="43" r="14" fill={red} stroke={paper} strokeWidth="2" />
      <path d="M46 36V50M39 43H53" stroke="white" strokeWidth="3.4" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type ServiceIconName = keyof typeof illustrations;

export function ServiceIcon({ name, className }: { name: ServiceIconName; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true" fill="none"
      strokeLinecap="round" strokeLinejoin="round">
      {illustrations[name]}
    </svg>
  );
}
