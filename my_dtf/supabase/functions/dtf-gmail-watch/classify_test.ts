import {classifyMail,fileText,serviceWords} from "./classify.mjs";
const assert=(c:unknown,m:string)=>{if(!c)throw Error(m);};
const eq=(a:unknown,b:unknown,m:string)=>assert(JSON.stringify(a)===JSON.stringify(b),m+": "+JSON.stringify(a));

Deno.test("DTF word in the body is enough",()=>{
 const c=classifyMail({subject:"Commande",body:"Bonjour, je veux une impression DTF svp"});
 assert(c.match,"match");eq(c.services,["dtf"],"services");
});
Deno.test("service found only in the attachment file name",()=>{
 const c=classifyMail({subject:"Bonjour",body:"Voici le fichier",fileNames:["commande_UV-DTF_30x40.png"]});
 assert(c.match,"match");eq(c.services,["uvdtf"],"UV DTF from file name");
 assert(c.width===30&&c.height===40,"dimensions from file name");
});
Deno.test("UV DTF is not counted as textile DTF; several services kept",()=>{
 eq([...serviceWords("uv dtf et sublimation")].sort(),["sublimation","uvdtf"],"uv + sublimation");
 eq([...serviceWords("UVDTF")],["uvdtf"],"joined spelling");
 eq([...serviceWords("UV DTF TPU")],["uvtpu"],"tpu");
 eq([...serviceWords("DTF textile + stickers")].sort(),["autocollant","dtf"],"dtf + stickers");
});
Deno.test("quantity with a design file is work; dimensions + quantity without file too",()=>{
 assert(classifyMail({subject:"Devis",body:"Quantité : 50",fileNames:["logo.pdf"]}).match,"qty + pdf");
 assert(classifyMail({subject:"",body:"largeur 30 cm hauteur 20 cm quantité 100"}).match,"dims + qty");
 assert(classifyMail({subject:"",body:"الكمية 20",fileNames:["design.ai"]}).match,"arabic qty + ai");
 const c=classifyMail({subject:"",body:"20 x 30 cm, 15 pièces"});assert(c.match&&c.quantity===15,"pieces");
});
Deno.test("ordinary mail is not work",()=>{
 assert(!classifyMail({subject:"Réunion demain",body:"On se voit à 10h ?"}).match,"meeting");
 assert(!classifyMail({subject:"Photos",body:"Voici les photos des vacances",fileNames:["IMG_2031.jpg"]}).match,"photo without order words");
 assert(!classifyMail({subject:"Facture électricité",body:"Montant 30 DA"}).match,"bill");
 assert(!classifyMail({subject:"",body:"adtfx dtfz",fileNames:[]}).match,"no partial-word match");
});
Deno.test("file names are bounded and normalized",()=>{
 eq(fileText("a_b-c.d(e).png").trim().replace(/\s+/g," "),"a b c d e","normalize");
 const c=classifyMail({subject:"dtf",body:"",fileNames:Array.from({length:30},(_,i)=>"f"+i+".png")});
 assert(c.files.length===20,"max 20 files");
});
