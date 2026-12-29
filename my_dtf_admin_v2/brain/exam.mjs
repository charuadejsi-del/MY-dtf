// Examen : phrases écrites à part, jamais utilisées pour l'apprentissage. « intention | phrase ». Noms inventés.
export const PEOPLE=[...[['Walid Benali','printer'],['Hichem Kaci','designer'],['Samir Hadj','press'],['Yacine Meziane','manager'],['Lotfi Amrani','printer'],['Farid Ouali','carton']].map(([name,job])=>({name,job,kind:'W'})),...['Atlas Print','Nadia Boutique','Amine Touati','Sarl Medina','Samir Sport','Zitouna Shop','La Perle'].map(name=>({name,kind:'C'}))];
export const EXAM=`present | combien de travailleur entre aujourdhui
present | combien de travailleurs sont rentrés aujourd'hui ?
present | شحال من خدام جا اليوم
present | كم عامل حضر اليوم؟
present | من يعمل الآن في الورشة
present | chkoun raho yekhdem drouk
present | قائمة الحاضرين
present | donne moi les heures d'entrée de tous les employés
present | l'équipe est arrivée ?
present | وقتاش دخلو الخدامين البارح
present | pointage d'hier
present | شكون بصم اليوم
absent | qui n'est pas venu aujourd'hui
absent | شكون ما جاش اليوم
absent | عندنا غيابات اليوم؟
absent | combien d'absents hier
absent | chkoun ghayeb lyoum
absent | العمال الغايبين
wday | walid a entre a quelle heure
wday | walid a sortie a quelle heure
wday | وليد وقتاش دخل
wday | وليد متى خرج البارح
wday | à quelle heure est arrivé Hichem ce matin
wday | هشام راه هنا ولا مازال
wday | samir hadj est là ?
wday | ياسين شحال خدم اليوم من ساعة
wday | heure de sortie de lotfi hier
wday | وريلي نهار وليد
wday | wa9tach khrej walid
wday | walid wa9tach dkhel lyoum
wday | est ce que farid travaille aujourd'hui
wday | فريد في وقتاش كمل الخدمة أمس
whours | combien d'heures a fait walid ce mois
whours | شحال ساعة خدم وليد هذا الشهر
whours | عدد أيام عمل هشام الشهر الماضي
whours | les heures de samir hadj cette semaine
whours | chhal sa3a khdem walid had chhar
whours | كشف حضور ياسين هذا الشهر
wsalary | combien le salaire de walid
wsalary | شحال خلصة وليد
wsalary | كم راتب هشام هذا الشهر
wsalary | walid il lui reste combien
wsalary | شحال بقالو لوليد
wsalary | combien gagne farid
wsalary | walid a pris combien d'avances
wsalary | حساب وليد
wsalary | chhal yekhlas hichem had chhar
wsalary | la paie de lotfi
wsalary | شحال نسالو لسمير حاج
salaries | combien je dois payer aux employés ce mois
salaries | total des salaires
salaries | شحال الأجور هذا الشهر
salaries | كم سأدفع للعمال
salaries | les salaires du mois passé
salaries | chhal lazem nkhales 3omal
debts | combien de crédit en tout
debts | شحال عندنا كريدي برا
debts | من لم يدفع بعد
debts | liste des clients qui ont un crédit
debts | qui me doit de l'argent
debts | شكون ما خلصنيش
debts | اعطني قائمة الديون
debts | chhal dyoun
debts | total dettes clients
debt | combien doit atlas print
debt | شحال على نادية
debt | crédit de amine touati
debt | نادية بوتيك خلصت ولا لا
debt | chhal 3la atlas
debt | atlas print il reste combien à payer
debt | واش أمين عليه دين
debt | حساب الزبون زيتونة
order | où en est la commande 178
order | وين وصلت طلبية 178
order | 178
order | md178
order | شحال سعر 178
order | la 178 est prête ?
order | طلبية 178 لمن
order | cmd 178 statut
order | c'est combien la 178
order | 178 خلصها مولاها؟
order | montre la commande md 178
order | win rahi 178
orders | les commandes prêtes
orders | شحال من طلبية في التصميم
orders | واش كاين للطباعة اليوم
orders | commandes en cours d'impression
orders | الطلبيات الجديدة
orders | qu'est-ce qu'on doit imprimer
orders | combien de commandes attendent le client
orders | liste des commandes chez le designer
orders | وريلي لي واجدين
late | commandes en retard
late | واش كاين تأخير
late | الطلبيات لي فات عليها الوقت
late | il y a du retard ?
late | chkoun li m3atel
newo | combien de commandes aujourd'hui
newo | شحال دخلتنا من طلبية اليوم
newo | les commandes d'hier
newo | طلبيات البارح
newo | chhal commande jatna had simana
newo | nouvelles commandes reçues ce mois
corders | les commandes de atlas print
corders | طلبيات نادية
corders | combien de commandes a fait amine ce mois
corders | واش طلبت زيتونة
cash | combien il y a dans la caisse
cash | شحال في الصندوق
cash | كم معنا من مال
cash | solde des coffres
cash | chhal kayen f la caisse
cash | l'argent disponible
moves | combien on a dépensé ce mois
moves | واش خرج من الصندوق اليوم
moves | مصاريف الشهر الفات
moves | les entrées et sorties de la caisse hier
moves | chhal sraft had chhar
suppliers | combien je dois aux fournisseurs
suppliers | شحال علينا للموردين
suppliers | les chèques à payer
suppliers | ديون الفورنيسور
yalidine | combien yalidine nous doit
yalidine | وين راهم الكوليات
yalidine | طرود ياليدين
yalidine | les colis retournés
yalidine | chhal 3and yalidine
profit | combien j'ai gagné ce mois
profit | هل ربحنا هذا الشهر
profit | شحال الفايدة
profit | bénéfice de décembre
profit | le chiffre d'affaires de cette semaine
profit | rbe7na wla khserna
best | mon meilleur client
best | شكون الزبون لي يخدم معانا كثر
best | أي خدمة تربحنا أكثر
best | top 5 clients du mois
prices | quel est le prix du mètre
prices | شحال سعر المتر في uv dtf
prices | 3 mètres dtf combien
prices | بشحال نحسب 5 متر
prices | la liste des tarifs
production | combien de mètres on a imprimé hier
production | شحال طبعنا اليوم
production | الإنتاج هذا الأسبوع
production | compare la production d'hier et aujourd'hui
production | chhal metre tba3na lbare7
production | pourquoi la production a baissé
overview | donne moi le rapport du matin
overview | تقرير اليوم
overview | واش صرا في الورشة
overview | comment va l'atelier
overview | واش لازم ندير اليوم
overview | résumé de la journée
machines | les machines marchent ?
machines | واش الماكينات خدامين
machines | état de la machine kj
machines | واش راهي تطبع الماكينة نوار
stock | combien il reste de film
stock | شحال بقا في الرولو
stock | الحبر راه كافي؟
stock | état du stock
calc | calcule 25 fois 1400
calc | احسب 3500 في 12
calc | 1200 + 350
s_toprint | met la commande md178 pret a la imperssion meme elle besoin de desgin
s_toprint | 178 جاهزة للطباعة
s_toprint | حول 178 من التصميم إلى الطباعة
s_toprint | passe la 178 à l'impression sans design
s_toprint | le fichier de 178 est bon, on imprime pas de design
s_toprint | 178 ملفها واجد ما تحتاجش مصمم
s_toprint | dir 178 l tiba3a
s_toprint | md178 et md179 prêtes à imprimer
s_toprint | خلي الطلبية 178 تروح للطباعة ديراكت
s_toprint | hot 178 wajda l impression
s_confirm | confirme la commande 178
s_confirm | الزبون موافق على 178
s_confirm | أكد 178
s_confirm | 178 est validée par le client
s_designer | envoie 178 au designer
s_designer | عطي 178 لهشام المصمم
s_designer | 178 لازمها تصميم
s_designer | رجع 178 للتصميم
s_start | lance l'impression de 178
s_start | ابدا طباعة 178 على ماكينة نوار
s_start | imprime la 178
s_start | بدينا في طباعة 178
s_printed | l'impression de 178 est terminée
s_printed | 178 كملت طباعتها
s_printed | 178 خرجت من الماشينة
s_printed | on a fini d'imprimer 178
s_press | envoie 178 à la presse
s_press | 178 تروح للبريس
s_delivered | 178 livrée
s_delivered | الزبون دا 178
s_delivered | le client a récupéré la 178
s_delivered | سلمنا 178
s_undeliver | annule la livraison de 178
s_undeliver | 178 ما داهاش الزبون سلمناها غلط
s_undeliver | la 178 n'a pas été livrée c'est une erreur
s_release | retire 178 du designer
s_release | اسحب 178 من عند المصمم
s_queue | 178 مستعجلة
s_queue | mets 178 en urgence
s_queue | 178 نطبعوها في الأول
s_queue | 178 est prioritaire
s_cancel | annule la commande 178
s_cancel | الغي 178 الزبون ما حبش
s_cancel | supprime 178
s_cancel | احذف الطلبية 178
s_cancel | 178 le client n'en veut plus
s_cancel | efface la commande md178
delete_all | effacer tout les commande
delete_all | امسح كل الطلبيات
delete_all | supprime toutes les commandes
delete_all | نحي كامل الكوموندات
o_pay | 178 payée
o_pay | الزبون خلص 178
o_pay | encaisse 178
o_pay | enregistre le paiement de la 178
o_pay | خلصت 178 كاش
o_pay | j'ai mis 178 en crédit par erreur, elle est payée
o_pay | مول 178 دفع
o_unpay | met la commande md178 en credit errur de frappe jai fait paye
o_unpay | رجع 178 دين
o_unpay | 178 ما تخلصتش غلطت
o_unpay | annule le paiement de 178
o_unpay | 178 n'est pas payée
o_unpay | حط 178 كريدي
o_unpay | الزبون تاع 178 ما دفعش وسجلتها مدفوعة
o_unpay | redha kridi 178
o_price | change le prix de 178 à 3500 da
o_price | سعر 178 يولي 3500 دج
o_price | نقص 500 دج من سعر 178
o_price | fais 10% de remise sur 178
o_price | بدل سومة 178 ل 2800
o_length | change le mettrage de la commande de 178
o_length | غير متراج 178 إلى 3.5 متر
o_length | 178 fait 4 mètres
o_length | la longueur de 178 c'est 2.8 m pas 3
o_length | الطول تاع 178 هو 2 متر و 30
o_length | صحح طول 178
o_copies | mets 20 copies pour 178
o_copies | 178 عدد النسخ 15
o_copies | غير نسخ 178 إلى 30
o_service | met la commande md 178 a la chaine uv dtf en cas de erreur
o_service | 178 ماشي dtf هي uv dtf
o_service | الزبون غلط في الخدمة 178 حولها uv
o_service | change le service de 178 vers uv dtf
o_service | passe 178 de dtf à uv dtf
o_service | 178 c'est du uv dtf
o_service | حول الطلبية 178 إلى سيبليماسيون
c_pay | atlas print a payé 5000 da
c_pay | نادية خلصت دينها كامل
c_pay | amine m'a donné 3000 da de son crédit
c_pay | استلمت 10000 دج من زيتونة
c_pay | dfa3 atlas 2000 da
c_price | prix spécial 1300 pour atlas print
c_price | سعر خاص لنادية 1200 دج
c_price | supprime le prix spécial de atlas print
c_price | دير المتر لأمين بـ 1350
m_price | change le prix du mètre dtf à 1600
m_price | سعر المتر uv dtf يولي 4500 دج
m_price | augmente le prix du mètre de 100 da
w_adv | donne une avance de 5000 à walid
w_adv | تسبيق 3000 دج لوليد
w_adv | walid veut une avance
w_adv | عطيت لهشام 2000 دج تسبيق
w_adv | سلفة لياسين 10000
w_adv | avance walid 4000 da
w_advx | annuler une avance de walid
w_advx | الغي تسبيق وليد
w_advx | l'avance de hichem c'est une erreur
w_advx | وليد ما داش التسبيق
w_advx | supprime l'avance de 3000 de lotfi
w_bad | donne un recalamtion pour walid moins de un heure
w_bad | إنذار لوليد على كثرة التوقف
w_bad | réclamation pour hichem il fume
w_bad | نقص ساعة لوليد
w_bad | sanction pour farid
w_bad | enlève une heure à walid
w_bad | walid est sorti sans permission
w_gift | donne cadeux un heure pour walid
w_gift | هدية ساعة لوليد
w_gift | ajoute une heure bonus à hichem
w_gift | وليد يستاهل ساعة زيادة
w_gift | prime pour farid
w_gift | zid sa3a l walid cadeau
p_in | change l'heure d'entrée de walid à 8h30
p_in | walid est entré à 8h
p_in | غير ساعة دخول وليد 08:15
p_in | وليد دخل على الثامنة ونسى يبصم
p_in | corrige l'entrée de hichem hier 9h
p_in | دخول وليد 8 ونص
p_out | changer heur de sortie walid 17h
p_out | وليد خرج على الخامسة مساء
p_out | hichem est sorti à 16h30 hier, il a oublié de pointer
p_out | بدل خروج وليد 18:00
p_out | heure de sortie de farid c'est 17h15
w_rate | taux horaire de walid 350 da
w_rate | زيد أجرة الساعة لوليد 50 دج
w_rate | walid passe à 350 da l'heure
w_pay | paye le salaire de walid
w_pay | خلص راتب هشام
w_pay | j'ai payé walid pour ce mois
w_pay | سجل خلصة وليد الشهر الفات
exp | dépense 1500 da électricité
exp | شريت ورق بـ 2000 دج
exp | مصروف 800 غداء
exp | j'ai payé l'internet 3500 da
expx | annule la dépense de 1500
expx | المصروف تاع الغداء غلط نحيه
cash_move | transfère 20000 da de la caisse au coffre 1
cash_move | حول 15000 دج من الصندوق للخزنة
cash_move | j'ai pris 5000 da de la caisse pour moi
cash_move | حط 10000 في الخزنة 2
issue | signale un problème sur 178
issue | 178 الألوان خرجت غالطة
issue | la 178 est mal imprimée
msg_debt | envoi un message a la client pour le credit
msg_debt | ابعث رسالة لأطلس على الدين
msg_debt | rappelle à nadia son crédit
msg_debt | ذكر كل الناس لي عليهم دين
msg_debt | relance les clients qui n'ont pas payé
msg_length | envoi un message pour la client de modfication de mettrage
msg_length | ابعث لمول 178 بلي المتراج تبدل
msg_length | préviens le client de 178 du nouveau métrage
msg_length | خبر الزبون بالسعر الجديد تاع 178
msg_ready | dis au client que 178 est prête
msg_ready | خبر نادية بلي طلبيتها واجدة
msg_ready | envoie un message à tous ceux dont la commande est prête
msg_free | envoie à atlas print que l'atelier est fermé demain
msg_free | قل لنادية تعيطلي
msg_free | ecris un message à amine
hello | salut
hello | السلام عليكم
hello | صباح النور
thanks | merci beaucoup
thanks | يعطيك الصحة
help | qu'est-ce que tu peux faire
help | واش تقدر تدير
yes | oui confirme
yes | نعم دير
no | non pas ça
no | لا ماشي هكذا
other | quel temps fait-il demain
other | احكيلي نكتة
other | crée une nouvelle commande pour atlas
other | qui a gagné le match hier`.split('\n').map(l=>{const [y,t]=l.split(' | ');return {y:y.trim(),t:t.trim()}});
