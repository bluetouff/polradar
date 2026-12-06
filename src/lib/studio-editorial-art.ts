// These illustrations name themes, never quantities or plotted observations.
const artwork = {
  logiciels: `
    <path d="M25 154h184M38 169h154M38 62h164M67 47h114" stroke="#b8cdca" stroke-dasharray="2 5"/>
    <path d="M23 127 111 78l102 49-93 54Z" fill="#cee0d9" stroke="#8eb2ad"/>
    <path d="m23 127 97 54v8l-97-55Zm97 54 93-54v8l-93 54Z" fill="#abcac4" stroke="#8eb2ad"/>
    <path d="m54 108 57-31 63 29-56 34Z" fill="#f3f4e9" stroke="#487e80"/>
    <path d="m54 108 64 32v11l-64-33Zm64 32 56-34v11l-56 34Z" fill="#87b5b0" stroke="#487e80"/>
    <path d="M43 69h64v45H43Z" fill="#193c49" stroke="#193c49"/>
    <path d="M43 80h64" stroke="#81b5b2"/>
    <path d="m63 89-7 6 7 6m17-12 7 6-7 6m-7-13-5 15" stroke="#e8f4ec" stroke-width="2"/>
    <path d="M122 37h67v54h-67Z" fill="#f7f3e7" stroke="#487e80"/>
    <path d="M122 49h67m-52 11h29m-29 9h36m-36 9h20" stroke="#487e80"/>
    <path d="M107 74h15m-4 44 24 11 35-20V91M79 115v19l-16 9" stroke="#386b71" stroke-width="1.6"/>
    <circle cx="118" cy="118" r="3" fill="#9e4034"/>
    <circle cx="176" cy="109" r="3" fill="#9e4034"/>
    <circle cx="63" cy="143" r="3" fill="#9e4034"/>
    <circle cx="132" cy="43" r="2" fill="#9e4034" stroke="none"/>
  `,
  batiments: `
    <path d="M23 158h193m-175 11h133" stroke="#8faea8"/>
    <path d="M112 66h66l22 16v76h-88Z" fill="#afcbc3" stroke="#487b7e"/>
    <path d="M178 66v92m0-69h22m-22 26h22m-22 23h22" stroke="#487b7e"/>
    <path d="M34 100 74 64l40 36v58H34Z" fill="#e0e9df" stroke="#487b7e"/>
    <path d="M28 105 74 64l46 41M64 158v-28h20v28" stroke="#35666e" stroke-width="1.5"/>
    <path d="M49 105h15v14H49Zm34 0h15v14H83Zm45-23h13v13h-13Zm28 0h13v13h-13Zm-28 25h13v13h-13Zm28 0h13v13h-13Zm-28 25h13v13h-13Zm28 0h13v13h-13Z" fill="#f7f3e7" stroke="#487b7e"/>
    <path d="M113 59h72M165 42h20v17M39 87V73h14" stroke="#a34538" stroke-width="1.3"/>
    <path d="M214 158v-34m0 12c-12 0-15-9-13-14 8 1 11 6 13 14m0 8c11-1 14-9 12-15-9 3-10 8-12 15" stroke="#487b7e"/>
  `,
  transition: `
    <circle cx="173" cy="59" r="17" fill="#ead6ad" stroke="none"/>
    <path d="M22 133c25-41 56-51 88-26 25 21 55 18 105-7v62H22Z" fill="#c6dacc" stroke="#83a6a0"/>
    <path d="M22 147c44-26 58-19 97-10 26 6 57 4 96-20m-193 48c43-19 66-15 93-8 26 6 59 2 100-16m-193 34h192" stroke="#7ea69f"/>
    <path d="M71 136 74 67m0 0-26 13m26-13 4-28m-4 28 20 18m61 38 1-39m0 0-17 8m17-8 4-17m-4 17 13 13" stroke="#386b71" stroke-width="1.9"/>
    <circle cx="74" cy="67" r="3" fill="#9e4034"/>
    <circle cx="156" cy="84" r="2.4" fill="#9e4034"/>
    <path d="M34 146h43l-8 14H27Zm10 0-6 14m17-14-6 14m16-14-6 14m-29-7h42" fill="#98bfb9" stroke="#386b71"/>
  `,
  soins: `
    <path d="M23 163h191m-167 10h139" stroke="#91b3ad"/>
    <path d="M42 62h112l38 26v75H42Z" fill="#ccdfd6" stroke="#487b7e"/>
    <path d="M154 62v101m0-59h38m-38 17h38m-38 17h38" stroke="#487b7e"/>
    <path d="M81 63v-9h35v9m-29 29h9v-9h9v9h9v9h-9v9h-9v-9h-9Z" fill="#a34538" stroke="none"/>
    <path d="M65 124h21v19H65Zm51 0h21v19h-21Zm-23 39v-28h16v28" fill="#f7f3e7" stroke="#487b7e"/>
    <path d="M138 93h30l6-8 7 14 6-6h21" stroke="#386b71" stroke-width="1.8"/>
    <circle cx="208" cy="93" r="2.5" fill="#a34538"/>
  `,
  institutions: `
    <path d="M24 161h191m-172 11h151" stroke="#90b0a9"/>
    <path d="m33 95 78-49 90 44v12H33Z" fill="#d2e1d8" stroke="#487b7e"/>
    <path d="M44 102h149v49H44Z" fill="#bed6cc" stroke="#487b7e"/>
    <path d="m47 86 65-38 75 37m-130 21v40m25-40v40m28-40v40m28-40v40m29-40v40M35 151h166v10H35Z" stroke="#487b7e" stroke-width="1.6"/>
    <path d="M112 48V29h22l-5 5 5 5h-22" stroke="#a34538" stroke-width="1.4"/>
    <circle cx="112" cy="77" r="6" fill="#f7f3e7" stroke="#487b7e"/>
    <path d="M64 114h11m13 0h13m15 0h15m14 0h15" stroke="#81a6a0"/>
  `,
  comptes: `
    <path d="M25 158h191m-168 12h146" stroke="#8baca6"/>
    <path d="m48 41 83 11 50-8 10 101-64 17-78-11Z" fill="#a9c8c0" stroke="#487b7e"/>
    <path d="m42 45 87 13 51-12 8 92-60 17-86-11Z" fill="#f6f2e7" stroke="#487b7e"/>
    <path d="m129 58-1 97M52 67l65 10m-65 4 65 10m-65 4 65 10m-65 4 65 10m-65 4 65 10m23-64 31-7m-31 21 32-7m-32 22 32-7m-33 22 34-8" stroke="#7b9d98"/>
    <path d="m59 95 8 7 11-9m-19 15 8 7 11-9m-19 17 8 7 11-9m64-27 21-5" stroke="#a34538" stroke-width="1.35"/>
    <path d="m167 141 24-39 6 4-26 40-7 5Z" fill="#dbba88" stroke="#547b79"/>
    <path d="m191 102 4-6 6 4-4 6" fill="#a34538" stroke="#a34538"/>
  `,
  documents: `
    <path d="M26 161h189m-173 12h152" stroke="#8baca6"/>
    <path d="M57 55h72l17 19v87H57Z" fill="#a9c9c1" stroke="#487b7e"/>
    <path d="M77 36h76l18 19v99H77Z" fill="#f6f2e7" stroke="#487b7e"/>
    <path d="M153 36v19h18M90 64h61m-61 13h63m-63 13h48m-48 13h48m-48 13h31" stroke="#6b9690"/>
    <path d="M91 64h24m-25 39h21" stroke="#a34538" stroke-width="1.6"/>
    <circle cx="162" cy="119" r="20" fill="#cfe1d7" stroke="#487b7e"/>
    <path d="M162 106v13l7 4m-22 11-15 14" stroke="#386b71" stroke-width="1.9"/>
    <circle cx="162" cy="119" r="2.5" fill="#a34538"/>
  `,
  urne: `
    <path d="M25 165h191m-167 10h139" stroke="#8faea8"/>
    <path d="M53 109 88 82h94l22 27v55H53Z" fill="#b9d1c7" stroke="#487b7e"/>
    <path d="M53 109h151m-42 0v55m0-55 20-27M85 99h62" stroke="#487b7e" stroke-width="1.5"/>
    <path d="m93 47 62 13-9 36-49-6Z" fill="#f7f3e7" stroke="#487b7e"/>
    <path d="m107 68 8 8 17-11" stroke="#a34538" stroke-width="1.8"/>
    <path d="M78 129h49m-49 10h40m-40 10h48m50-21 17-11" stroke="#83a6a0"/>
  `,
  micro: `
    <path d="M26 166h187m-161 10h136" stroke="#8faea8"/>
    <rect x="95" y="46" width="47" height="77" rx="23" fill="#b8d2c8" stroke="#487b7e"/>
    <path d="M104 70h29m-29 8h29m-29 8h29m-29 8h29m-53 4v7a39 39 0 0 0 78 0v-7m-39 46v22m-21 0h42" stroke="#386b71" stroke-width="1.65"/>
    <path d="M30 90h7l5-12 5 28 7-41 7 28h13m90 0h10l6 14 6-37 6 24h15" stroke="#a34538" stroke-width="1.65"/>
    <circle cx="119" cy="105" r="3" fill="#a34538" stroke="none"/>
  `,
  ordres: `
    <path d="M26 152h185m-164 14h141" stroke="#8faea8"/>
    <path d="M44 56h119l25 22v70H44Z" fill="#bdd4cb" stroke="#487b7e"/>
    <path d="M44 56h119v70H44Z" fill="#f7f3e7" stroke="#487b7e"/>
    <path d="M57 69h91m-91 46h91M61 84h31m16 0h32m-79 14h31m16 0h32" stroke="#487b7e" stroke-width="1.5"/>
    <path d="M83 146h40m-20-20v20m63-41h18m-12-7 12 7-12 7m-4 9h15m-8-7-7 7 7 7" stroke="#386b71"/>
    <circle cx="100" cy="84" r="2.5" fill="#a34538" stroke="none"/>
    <circle cx="100" cy="98" r="2.5" fill="#a34538" stroke="none"/>
  `,
};

const illustrationsByTheme: Partial<Record<string, keyof typeof artwork>> = {
  numerique: 'logiciels',
  climat: 'transition',
  logement: 'batiments',
  sante: 'soins',
  social: 'institutions',
  europe: 'institutions',
  institutions: 'institutions',
  education: 'institutions',
  securite: 'institutions',
  fiscalite: 'comptes',
  travail: 'comptes',
  retraites: 'documents',
};

const familyIllustrations = {
  budgets: 'comptes',
  evolution: 'documents',
  scrutins: 'urne',
  arcom: 'micro',
  marches: 'ordres',
} satisfies Record<string, keyof typeof artwork>;

export function studioEditorialArt(
  family: keyof typeof familyIllustrations,
  theme: string | undefined,
  x: number,
  y: number,
) {
  const illustration = theme ? illustrationsByTheme[theme] : undefined;
  const name = illustration ?? familyIllustrations[family];
  // Fit the same engraved frame to both editorial formats.
  return `<g data-studio-pictogram="${family}" aria-hidden="true" data-illustration="${name}" transform="translate(${x} ${y})">
    <rect width="236" height="196" rx="3" fill="#e7eee6"/>
    <path d="M13 26V13h13m184 0h13v13m0 144v13h-13m-184 0H13v-13" fill="none" stroke="#a5bdb4"/>
    <g fill="none" stroke-linecap="round" stroke-linejoin="round">${artwork[name]}</g>
  </g>`;
}
