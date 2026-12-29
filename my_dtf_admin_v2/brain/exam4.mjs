// Quatrième examen : classements de l'équipe, objectif du mois, impayés, « خدام » = « عامل ». Écrit avant de lire les résultats, passé une seule fois.
export const EXAM4=`thours | قداش من ساعة خدمو الخدامين الشهر هذا
thours | مجموع سوايع الورشة هذا الأسبوع
thours | combien d'heures toute l'équipe a fait ce mois
thours | le total des heures des ouvriers hier
thours | شحال خدمنا من ساعة كامل اليوم
goal | قداش لازم نطبع من متر باش نربح 20 مليون
goal | باش ندخل 500000 دج في الشهر شحال يلزمني نخدم
goal | il faut faire combien de metres pour avoir 300000 da de benefice
goal | حبيت نربح 50 مليون هذا الشهر شحال لازم نبيع
goal | mon objectif c'est 200000 da par mois combien je dois imprimer
unpaid | شكون الزبائن اللي داو السلعة وما خلصوش
unpaid | les commandes livrées qui ne sont pas encore payées
unpaid | شكون مازال ما خلصش طلبيتو
unpaid | اعطيني لي كوموند اللي مازال ما تخلصوش
unpaid | quelles commandes sont impayées
t_best | شكون أحسن خدام عندي هذا الشهر
t_best | qui est le meilleur ouvrier de la semaine
t_best | شكون لي راه يخدم بزاف على لخرين
t_best | رتبلي الخدامين من الأحسن
t_best | quel employé bosse le plus
t_ontime | شكون الخدام اللي يدخل بكري كل يوم
t_ontime | qui arrive toujours à l'heure
t_ontime | شكون يحترم الوقت من العمال
t_ontime | le plus ponctuel ce mois
t_late | شكون الخدام اللي يجي روتار بزاف
t_late | qui arrive souvent en retard
t_late | شكون يتأخر على الخدمة كل صباح
t_late | liste des retards du mois
t_forget | شكون ينسى يبصم كي يروح
t_forget | qui a oublié de pointer cette semaine
t_forget | شكون من الخدامين ما يديرش البصمة تاع الخروج
t_forget | lkhedam li yensa pointage bezaf
t_start | شكون الخدام اللي يبطى باش يشعل الماكينة
t_start | qui tarde à démarrer la machine le matin
t_start | شكون يعطل باش يبدا الطباعة في الصباح
t_start | quel ouvrier met beaucoup de temps avant de commencer à imprimer
t_idle | عند من تبقى الماكينة واقفة بزاف
t_idle | شكون الخدام اللي الآلة تاعو دايما حابسة
t_idle | qui laisse les machines sans travailler
t_idle | quelle personne a la machine le plus souvent à l'arrêt
t_files | شكون الخدام اللي يطول على الملفات
t_files | qui met trop de temps à lancer les fichiers
t_files | شكون يعطل باش يطبع لي فيشي
t_files | quel employé traite les fichiers lentement
t_confirm | شكون الخدام اللي يعطل باش يأكد الطلبيات
t_confirm | qui répond en retard aux commandes
t_confirm | شكون يطول باش يفاليدي لي كوموند
t_confirm | quel employé tarde à confirmer
newo | قداش من كوموند جات هذي السمانة
newo | combien de commandes on a eu cette année
newo | عدد الكوموندات تاع الشهر اللي فات
profit | شحال خسرت العام هذا
profit | قداش الفايدة الصافية تاع هذا الشهر
profit | est ce que j'ai perdu de l'argent ce mois
present | شحال من خدام راه في الورشة
present | شكون الخدامين لي دخلو اليوم
wday | الخدام هشام على قد خرج البارح
whours | هشام شحال دار من سوايع السمانة هذي
whours | combien d'heures a bossé farid cette semaine
wsalary | شحال باقي لهشام من الخلصة
s_cancel | سبريمي لا كوموند 212 كومبلي
s_cancel | نحي الطلبية 212 كاملة
s_toprint | خلي 212 واجدة للطباعة
s_toprint | حط كوموند 212 جاهزة للامبريسيون
w_bad | حط سانكسيون لهشام ساعتين خرج بلا ما يقول
w_bad | عقوبة لفريد ساعة ملاحظة: كثرة الهاتف
w_gift | زيد بريم لهشام 2 سوايع خدم مليح
w_gift | ماتي بونيس ساعة لفريد على النظافة
debt | قداش الكريدي تاع أطلس
debt | نادية شحال تسالها
debts | شكون عندو كريدي عندي
msg_debt | قل لأطلس في ميساج يخلص الكريدي تاعو
msg_debt | envoie un sms à nadia pour qu'elle règle son crédit
msg_length | ابعث لأطلس ميساج بلي بدلنا المتراج من 4 متر ل 2 متر
msg_length | préviens atlas que le métrage de sa commande a changé avec le nouveau prix`.split('\n').map(l=>{const [y,t]=l.split(' | ');return {y,t}});
