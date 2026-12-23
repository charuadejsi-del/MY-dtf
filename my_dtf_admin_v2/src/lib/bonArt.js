// Dessins des bons thermiques : logo vectoriel (sans fond, net à toute taille), QR avec le logo au centre,
// code-barres pleine largeur, icônes. Module pur : aucune image à télécharger, imprimable hors ligne.
import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';

const LOGO_BOX=[11,12,1478,547];
const LOGO='<path fill="#fff" stroke="#000" stroke-width="18" d="M75 46Q750-2 1425 46Q1479 52 1479 105V470Q1479 521 1425 527Q750 571 75 527Q21 521 21 470V105Q21 52 75 46Z"/><path d="M85 72Q750 22 1415 72Q1447 76 1447 108V357H53V108Q53 76 85 72Z"/><g fill="#fff"><rect x="82" y="160" width="233" height="165" rx="50"/><path d="M245 85h20a50 50 0 0 1 50 50v140h-70z"/><rect x="337" y="160" width="233" height="165" rx="50"/><rect x="590" y="160" width="233" height="165" rx="50"/><path d="M590 275V120a35 35 0 0 1 70 0v155z"/><rect x="851" y="161" width="70" height="164"/><path d="M851 137v-10a35 35 0 0 1 70 0v10z"/><rect x="939" y="160" width="233" height="165" rx="50"/><rect x="1185" y="160" width="233" height="165" rx="50"/><path d="M1185 275V135a50 50 0 0 1 50-50h20v190z"/></g><rect x="151" y="211" width="94" height="61"/><rect x="407" y="211" width="93" height="21"/><rect x="407" y="254" width="165" height="20"/><rect x="660" y="211" width="93" height="62"/><rect x="1009" y="211" width="92" height="21"/><rect x="1009" y="254" width="165" height="20"/><rect x="1255" y="211" width="94" height="62"/><circle cx="1398" cy="117" r="33" fill="none" stroke="#fff" stroke-width="7"/><path d="M1387 135v-34h13a9.500 9.500 0 0 1 0 19h-13m14 0l10 15" fill="none" stroke="#fff" stroke-width="7"/><rect x="160" y="390" width="128" height="105" rx="20"/><rect x="557" y="415" width="95" height="80" rx="20"/><rect x="744" y="415" width="96" height="80" rx="20"/><rect x="744" y="440" width="29" height="92"/><rect x="1241" y="415" width="95" height="80" rx="20"/><path d="M381 415h60q22 0 26 24h-57v56h-29z"/><path d="M932 397q2-20 28-20v38h46q20 0 20 20v60h-94z"/><path d="M1119 402q0-25 29-25v25z"/><rect x="1119" y="415" width="29" height="80"/><g fill="#fff"><rect x="188" y="416" width="102" height="52"/><rect x="540" y="440" width="84" height="9"/><rect x="585" y="461" width="39" height="10"/><rect x="773" y="441" width="39" height="29"/><rect x="960" y="440" width="38" height="60"/><rect x="1270" y="440" width="70" height="30"/></g><rect x="235" y="432" width="53" height="20"/><rect x="260" y="432" width="28" height="50"/>';
export const logoArt=()=>`<svg class="logo" xmlns="http://www.w3.org/2000/svg" viewBox="${LOGO_BOX.join(' ')}" role="img" aria-label="debieb Graphic">${LOGO}</svg>`;

/** QR correction H (30 %) : le logo n'en couvre qu'environ 6 %, la lecture reste garantie. */
export function qrArt(text){
 const {modules:{size:n,data}}=QRCode.create(String(text),{errorCorrectionLevel:'H'});
 let d='';
 for(let y=0;y<n;y++)for(let x=0;x<n;){if(!data[y*n+x]){x++;continue;}let e=x;while(e<n&&data[y*n+e])e++;d+=`M${x} ${y}h${e-x}v1h-${e-x}z`;x=e;}
 const w=n*.36,h=w*LOGO_BOX[3]/LOGO_BOX[2],p=n*.0216,x=(n-w)/2,y=(n-h)/2,f=v=>+v.toFixed(3);
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}"><path shape-rendering="crispEdges" d="${d}"/><rect x="${f(x-p)}" y="${f(y-p)}" width="${f(w+2*p)}" height="${f(h+2*p)}" rx="1" fill="#fff"/><g transform="translate(${f(x)} ${f(y)}) scale(${(w/LOGO_BOX[2]).toFixed(7)}) translate(-${LOGO_BOX[0]} -${LOGO_BOX[1]})">${LOGO}</g></svg>`;
}

/** CODE128 sans marge : la zone blanche autour est réservée par la mise en page du bon. */
export function barArt(text){
 const o={};JsBarcode(o,String(text),{format:'CODE128'});
 const bits=o.encodings.map(e=>e.data).join('');
 let d='';for(const m of bits.matchAll(/1+/g))d+=`M${m.index} 0h${m[0].length}v10h-${m[0].length}z`;
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${bits.length} 10" preserveAspectRatio="none" shape-rendering="crispEdges"><path d="${d}"/></svg>`;
}

const ICONS={
 receipt:'M9 4H39V44L34 40L29 44L24 40L19 44L14 40L9 44ZM17 14H31M17 22H31M17 30H25',
 pickup:'M6 15L24 5L42 15V34L24 44L6 34ZM6 15L24 25L42 15M24 25V44',
 counter:'M5 20V42H43V20M3 20L8 6H40L45 20M3 20a5.2 5.2 0 0 0 10.5 0a5.2 5.2 0 0 0 10.5 0a5.2 5.2 0 0 0 10.5 0a5.2 5.2 0 0 0 10.5 0M19 42V30H29V42',
 box:'M6 5H42V43H6ZM6 18H42M6 31H42M24 5V43M18 11v2M36 11v2M18 24v2M36 24v2M18 36v2M36 36v2',
 livreur:'M2 10H29V35H2ZM29 18H38L46 26V35H29M11 35m-5 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0M37 35m-5 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0',
 press:'M6 40H42M10 40V33H38V40M8 24H40V17H8ZM24 17V9M12 9H40M15 28v2M24 28v2M33 28v2',
};
export const iconArt=k=>`<svg class="icon" viewBox="0 0 48 48" fill="none" stroke="#000" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path d="${ICONS[k]}"/></svg>`;
export const arcArt=up=>`<svg class="arc" viewBox="0 0 688 24" fill="none" stroke="#000" stroke-width="5" stroke-linecap="round"><path d="${up?'M3 20Q344 -12 685 20':'M3 4Q344 36 685 4'}"/></svg>`;
export const dotsArt=()=>'<svg class="dots" viewBox="0 0 688 14">'+Array.from({length:43},(_,i)=>`<circle cx="${8+i*16}" cy="7" r="${(1.4+4.2*(1-Math.abs(i-21)/21)).toFixed(1)}"/>`).join('')+'</svg>';
export const checkArt=()=>'<svg class="check" viewBox="0 0 48 48" fill="none" stroke="#000" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><circle cx="24" cy="24" r="21"/><path d="M14.5 25l6.500 6.500 13-14.500"/></svg>';

// Numéro officiel de la wilaya (index + 1), pour trier les colis des livreurs d'un coup d'œil.
const WILAYAS=[["Adrar","أدرار"],["Chlef","الشلف"],["Laghouat","الأغواط"],["Oum El Bouaghi","أم البواقي"],["Batna","باتنة"],["Béjaïa","بجاية"],["Biskra","بسكرة"],["Béchar","بشار"],["Blida","البليدة"],["Bouira","البويرة"],["Tamanrasset","تمنراست"],["Tébessa","تبسة"],["Tlemcen","تلمسان"],["Tiaret","تيارت"],["Tizi Ouzou","تيزي وزو"],["Alger","الجزائر"],["Djelfa","الجلفة"],["Jijel","جيجل"],["Sétif","سطيف"],["Saïda","سعيدة"],["Skikda","سكيكدة"],["Sidi Bel Abbès","سيدي بلعباس"],["Annaba","عنابة"],["Guelma","قالمة"],["Constantine","قسنطينة"],["Médéa","المدية"],["Mostaganem","مستغانم"],["M'Sila","المسيلة"],["Mascara","معسكر"],["Ouargla","ورقلة"],["Oran","وهران"],["El Bayadh","البيض"],["Illizi","إليزي"],["Bordj Bou Arreridj","برج بوعريريج"],["Boumerdès","بومرداس"],["El Tarf","الطارف"],["Tindouf","تندوف"],["Tissemsilt","تيسمسيلت"],["El Oued","الوادي"],["Khenchela","خنشلة"],["Souk Ahras","سوق أهراس"],["Tipaza","تيبازة"],["Mila","ميلة"],["Aïn Defla","عين الدفلة"],["Naâma","النعامة"],["Aïn Témouchent","عين تيموشنت"],["Ghardaïa","غرداية"],["Relizane","غليزان"],["Timimoun","تيميمون"],["Bordj Badji Mokhtar","برج باجي مختار"],["Ouled Djellal","أولاد جلال"],["Béni Abbès","بني عباس"],["In Salah","عين صالح"],["In Guezzam","عين قزام"],["Touggourt","تقرت"],["Djanet","جانت"],["El Meghaier","المغير"],["El Menia","المنيعة"]];
const key=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z\u0621-\u064a]/g,'');
const INDEX=new Map(WILAYAS.flatMap(([fr,ar],i)=>[[key(fr),i],[key(ar),i]]));
/** { no:'09', name:'البليدة' } ; wilaya inconnue : le texte tel quel, sans numéro. */
export function wilayaInfo(v){const i=INDEX.get(key(v));return i===undefined?{no:'',name:String(v||'')}:{no:String(i+1).padStart(2,'0'),name:WILAYAS[i][1]};}
