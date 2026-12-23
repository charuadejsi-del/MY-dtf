// Police des bons (Alexandria, licence OFL — voir assets/alexandria-OFL.txt), embarquée dans le document imprimé :
// le bon a exactement la même forme sur chaque poste, même sans connexion et sans police installée.
import arabic from '../assets/alexandria-arabic.woff2?inline';
import latin from '../assets/alexandria-latin.woff2?inline';
const face=(src,range)=>`@font-face{font-family:Alexandria;font-weight:100 900;font-display:block;src:url(${src}) format("woff2");unicode-range:${range}}`;
export const BON_FONT=face(arabic,'U+0600-06FF,U+0750-077F,U+200C-200E,U+FB50-FDFF,U+FE70-FEFC')+face(latin,'U+0000-00FF,U+0131,U+0152-0153,U+02C6,U+02DA,U+02DC,U+2000-200B,U+200F-206F,U+20AC,U+2212');
