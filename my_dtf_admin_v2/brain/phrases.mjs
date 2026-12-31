// Phrases d'apprentissage de debieb AI, écrites pour l'atelier : darija, arabe, français, arabizi. (a|b) = au choix, [x] = facultatif, $x = fragment.
// Étiquettes : N commande, A montant, L mètres, T heure, U durée, P %, Q nombre nu, W ouvrier, C client. Aucun vrai nom ni vraie donnée ici.
export const M={
 gp:'[(في الشهر|في شهر|فالشهر|par mois|هذا الشهر|في النهار|فالنهار|في اليوم|كل يوم|يوميا|par jour|في الأسبوع|في السمانة|par semaine|في العام|par an|في نهار)]',
 gs:'[(في|من|ب|بـ|en|avec|sur|ديال|تاع|غير في) (dtf textile|dtf|دي تي اف|دي تي اف تيكستيل|دي تي اف تكستيل|دي تي اف برك|uv dtf|يو في|uv|التيكستيل|sublimation|autocollant)] [(برك|فقط|وحدها|بركا|seulement|uniquement|only)]',
 wq:'(شكون|شكون هو|من هو|من|qui est|qui|quel est|quel|c est qui|chkoun|شكون هذا) [(العامل|الخدام|العمال|الخدامين|عامل|لي امبلوايي|l employe|employe|le travailleur|l ouvrier|ouvrier|les employes|lkhedam)] [(اللي|لي|الي|الذي|qui|li)]',
 slow:'(يطول|يتطول|يعطل|يتعطل|يبطى|بطيء|ثقيل|راه يطول|met du temps|met longtemps|prend du temps|tarde|traine|est lent|itawel|ybeta)',
 o:'(الكوموند N|كوموند N|لا كوموند N|الطلبية N|طلبية N|الطلب N|N|N|طلبية Q|الطلبية Q|Q|la commande N|commande N|la commande N|N|cmd N|la commande de N|la commande Q|commande Q|commande de Q|talabiya N|had la commande N|هذي الطلبية N|طلبية رقم N|كوموند N|la commande client N)',
 os:'($o|$o|$o|N N|الطلبيات N N|طلبيات N N N|les commandes N N|N et N|commandes N N|N و N)',
 it:'(ها|هذي|هاذي|هذه|هادي|la|celle la|cette commande|had la commande|هذه الطلبية|الطلبية هذي)',
 pls:'[(من فضلك|لو سمحت|عفاك|svp|s il te plait|stp|please|يعيشك|الله يحفظك|bghit|بغيت|اريد|أريد|حاب|je veux|je veux que|tu peux|peux tu|ممكن|راني حاب|نحتاج)]',
 day:'[(اليوم هذا|في الصباح|اليوم|ليوم|البارح|أمس|امس|aujourd\'hui|aujourdhui|auj|hier|lyoum|lbare7|الخميس|السبت|يوم الاحد|jeudi|lundi|samedi|avant hier|أول أمس|هذا الصباح|ce matin)]',
 per:'[(الشهر هذا|العام هذا|هذا العام|السمانة اللي فاتت|السمانة هذي|cette annee|l annee|كامل|هذا الشهر|هاد الشهر|الشهر الفات|الشهر الماضي|ce mois|ce mois ci|le mois passe|le mois dernier|هذا الأسبوع|السمانة|cette semaine|اليوم|أمس|البارح|aujourd\'hui|hier|من Q إلى Q|du Q au Q|هذا العام|lyoum|had chhar|cette annee)]',
 ca:'(cancel|cancele|كنسل|لغي|لغيلي|انيلي|انولي|الغي|ألغي|ألغِ|الغ|إلغاء|الغاء|ألغيلي|الغيلي|بطل|بطّل|annule|annuler|annulez|annulation de|elghi|lghi)',
 er:'(سبريمي|سوبريمي|افاسي|ايفاسي|امسح|امسح|امسحلي|مسح|احذف|احذف|احذفلي|حذف|شطب|اشطب|نحي|نحيلي|نحّي|امحي|supprime|supprimer|supprimez|suprime|efface|effacer|effacez|enleve|enlever|retire|em7i|ms7|msa7|mse7|emsah|na7i|nahi|delete)',
 eh:'(امسحها|امسحها|احذفها|احذفها|امحيها|شطبها|سبريميها|افاسيها|نحيها|supprime la|efface la|enleve la|supprime|efface|a supprimer|a effacer|em7iha|ms7ha|emsahha|na7iha)',
 ev:'(من البرنامج|من السيستام|من النظام|من اللوجيسيال|من عندنا|نهائيا|نهائيًا|بلا رجعة|كامل من البرنامج|كلها من البرنامج|كاملة من البرنامج|كامل|كلها|كومبلي|كومبلي من السيستام|من كل شي|تماما|definitivement|du programme|du logiciel|du systeme|pour de bon|completement|de partout|min l program|nhaiyan)',
 nc:'(لا تلغيها|لا تلغي|ما تلغيهاش|ماشي تلغيها|مش إلغاء|ماشي الغاء|بلا ما تلغيها|ne l annule pas|pas annuler|pas l annuler|pas une annulation|ma telghihach)',
 un:'(لم تطبع|لم تطبع بعد|غير مطبوعة|غير المطبوعة|ليست مطبوعة|ما تطبعتش|مازال ما تطبعتش|ما تطبعوش|مازالهم ما تطبعوش|لم تتم طباعتها|pas imprimees|pas encore imprimees|non imprimees|pas encore imprime|لم تسلم|لم تسلم بعد|غير مسلمة|غير المسلمة|ما تسلمتش|مازال ما تسلمتش|ما تسلموش|pas livrees|pas encore livrees|ليست جاهزة|غير جاهزة|مازالها ما واجدتش|pas pretes|pas encore pretes)',
 hold:'(معلقة|المعلقة|في الانتظار|مفتوحة|المفتوحة|لم تكتمل|التي لم تكتمل|ما كملتش|ما كملوش|مازال ما كملوش|ما كملناهمش|مازالت مفتوحة|راهي معلقة|en attente|en cours|ouvertes|pas terminees|pas encore terminees|pas finies)',
 rn:'[(الآن|حاليا|دروك|ضرك|دوكا|لحد الآن|maintenant|actuellement|pour le moment|dork)]',
 cmdz:'(طلبية|طلبيات|الطلبيات|كوموند|الكوموندات|لي كوموند|commande|commandes|les commandes|de commandes)',
 put:'(باسي|ماتي|ميت|اجعلها|حطلي|ديرلي|حط|دير|بدل|حول|حوّل|رد|خلي|انقل|مرر|عدي|وصل|اجعل|ضع|نقل|تحويل|met|mets|mettre|mettez|passe|passer|fais passer|change|bascule|deplace|dir|7ot|hot|redha|rod|rad)',
 give:'(ديرلو|زيدلو|عطيلو|ماتي|اعطي|أعطي|عطي|عطيت|مديت|سلم|زيد|دير|سجل|سجّل|donne|donner|donne moi|j ai donne|ajoute|enregistre|note|fais|3ti|a3ti|3tit|medit|sajel|dir)',
 fix:'(غير|غيّر|بدل|بدّل|عدل|عدّل|صحح|صلح|سقم|سڨم|تغيير|تعديل|تصحيح|change|changer|changez|modifie|modifier|corrige|corriger|rectifie|modif|badel|bedel|ghayer|sa7a7|3adel|met|mets|حط|دير)',
 del:'(سبريمي|سوبريمي|انيلي|انولي|افاسي|ايفاسي|نحيلي|الغي|ألغي|ألغِ|الغ|إلغاء|الغاء|نحي|نحّي|احذف|حذف|امسح|شطب|رجع|supprime|supprimer|annule|annuler|enleve|enlever|retire|efface|effacer|na7i|nahi|elghi|em7i|ms7)',
 send:'(انفوايي|ابعثلي|بعثلي|ابعث|أبعث|بعث|ارسل|أرسل|إرسال|ابعت|بعت|صيفط|اكتب|envoi|envoie|envoyer|envoyez|envoi un|ecris|ecrire|ab3at|b3at|eb3ath|b3at li|3ayet)',
 msg:'(الرسالة|الميساج|رسالة|رساله|ميساج|مساج|msg|message|un message|sms|واتساب|whatsapp|un msg|risala|messag|mesage)',
 many:'(شحال كاين|قداه|على قداش|شحال|كم|قداش|شحال من|كم من|combien|combien de|cmb|nombre de|chhal|ch7al|chhal men|عدد|كاين شحال|9adech|gadeh)',
 who:'(شكون|من|مين|من هم|شكون لي|qui|quel|quels|chkoun|qui est|c est qui|lesquels)',
 show:'[(وريلي|وريني|شوفلي|عطيني|اعطيني|أعطني|هات|قولي|قل لي|montre|montre moi|donne moi|affiche|affiche moi|dis moi|voir|je veux voir|liste|la liste|قائمة|choufli|werili|3tini|gouli|أرني|اظهر)]',
 wks:'(عامل|عمال|خدام|خدامين|موظف|موظفين|ناس|واحد|travailleur|travailleurs|ouvriers|ouvrier|employes|employe|personnes|personne|employeurs|employeur|salaries|emplyer|empployes|3omal|khedamin|3amel|العمال|الخدامين|les travailleurs|les employes)',
 cl:'(C|لا C|شركة C|الزبون C|الكليون C|زبون C|C|le client C|client C|la cliente C|C|كليون C)',
 wk:'(W|W|W|العامل W|W|l employe W|W|المصمم W|l ouvrier W)',
 to:'(ل|لـ|إلى|الى|a|à|pour|على|تاع|نتاع|ta3|de|l)',
 toW:'[$to] $wk',toC:'[$to] $cl',
 dbt:'(الدين|دين|الديون|ديون|الكريدي|كريدي|credit|crédit|credits|dette|dettes|la dette|le credit|dyoun|deyn|kridi|واش عليه|لي عليه|اللي عليه|الباقي)',
 why:'[(لأنه غلط|بالخطأ|غلط|خطأ|erreur|par erreur|erreur de frappe|je me suis trompe|غلطت|ghelta|ghalet)]',
 srv:'(dtf|uv dtf|uv|uvdtf|tpu|uv dtf tpu|autocollant|autocolant|sublimation|دي تي اف|يو في|يوفي|اوتوكولون|اوطوكولون|سيبليماسيون|ملصقات|اوتوكولان|dtf textile|يو في دي تي اف|stickers)',
 mc:'(machine|الآلة|الماكينة|ماكينة|l imprimante|machine dtf|machine noir|machine blanc|kingjet|kj|الماشينة|makina)',
};
export const P={
 // ---------- Présence ----------
 present:`$who (راهم|راه|كاين|كاينين) (يخدمو|يخدم|في الورشة|لداخل|هنا|في الخدمة|en train de travailler) (دروك|درك|ذرك|الآن|ضرك|هذ الوقت|en ce moment)
$many (من خدام|من عامل|خدام|خدامين|عمال) (دخل|دخلو|جا|حضر) $day (وشكون|و شكون|وشكون هم|et qui|شكون) [(الخدام|الخدامين|هم|العامل|العمال)]
(c quoi|c est quoi|c koi|quelle est|ما هي|واش هي) (la liste des presents|la presence|قائمة الحاضرين|liste des presents|قائمة الحضور) $day
(شكون|qui|من) (هنا|ici|راه|la|لداخل|au travail|في الخدمة) [(دروك|دركا|maintenant|الآن|ضرك)]
$many [$wks] (دخل|دخلو|دخلوا|حضر|حضروا|جا|جاو|جاء|راهم|كاينين|حاضر|حاضرين|يخدم|يخدمو|داخل|لداخل|بصم|بصموا|خدموا|entre|entres|sont entres|est entre|sont la|present|presents|sont presents|travaillent|ont pointe|dkhel|dkhal|dkhlou|jaw|kaynin|7ader|rahom) $day
$many [$wks] $day
$who (دخل|حاضر|راه هنا|جا|راهو يخدم|كاين|يخدم|حضر|لي جا|لي دخل|est la|est entre|est present|travaille|a pointe|est venu|sont la|dkhel|raho hna|ja) $day
$show (الحضور|حضور العمال|البصمة|البصمات|بصمات العمال|البوانتاج|pointage|le pointage|la presence|presence|presences|les presences|les entrees|heures d entree|el7odour|l7oudour|bointage) [(العمال|des employes|de tout le monde|الكل|كامل|تاع العمال|du personnel)] $day
(العمال|الخدامين|الفريق|l equipe|les employes|tout le monde|les ouvriers|كل العمال) (دخلوا|جاو|حاضرين|كاملين|sont la|sont entres|sont venus|راهم هنا) $day
(وقتاش|متى|امتى|à quelle heure|a quel heure|quand) (دخلوا|دخلو|جاو|sont entres|sont venus|دخل) (العمال|الخدامين|الكل|كامل|les employes|tout le monde|les ouvriers|les autres) $day
(ساعات|أوقات|heures|les heures) (دخول|الدخول|خروج|الخروج|d entree|de sortie|d entree et sortie) (العمال|الكل|كل العمال|كامل|des employes|de tout le monde|des ouvriers) $day
(l heure d entree et de sortie|دخول وخروج) (كل العمال|العمال|الجميع|de tous les employes|de tout les employeurs|des autres employes) $day
$many (راهم|باقي|مازال|encore|reste|restent) [$wks] (في الورشة|هنا|لداخل|a l atelier|dans l atelier|ici) [(الآن|دروك|maintenant|drouk)]`,
 absent:`$who (غايب|غاب|ما جاش|ماجاش|ما حضرش|لم يأت|لم يحضر|ما دخلش|لم يبصم|ما بصمش|absent|est absent|n est pas venu|manque|n a pas pointe|pas venu|ghayeb|majach|ma jach) $day
$many [$wks] (غايب|غايبين|غاب|غابوا|absent|absents|manquent|ma jawch|ما جاوش|لم يأتوا|sont absents) $day
$show (الغياب|الغيابات|الغايبين|les absents|les absences|absences|absent|el ghiyab|لي ما جاوش|qui n est pas venu) $day
(كاين|هل|واش كاين|y a t il|est ce qu il y a|il y a) [(شي|حد|واحد|des|un)] (غايب|غياب|غايبين|absents|absent|absence) $day`,
 wday:`(واش|) $wk (جا ولا ما جاش|دخل ولا لا|خرج ولا مازال|مازال هنا ولا راح|est venu ou pas|est encore la|راح ولا مازال) $day
$wk (مازال|باقي|راه) (هنا|في الخدمة|في الورشة|يخدم|لداخل|ici|la)
(على قد|على قداش|علقداش|على قداه|عل قد|على شحال|3la 9adech) (دخل|خرج|جا|بدا|راح|كمل|حبس|وصل|يدخل|يخرج|dkhel|khrej) $wk $day
$wk (على|في|a|3la|f) (كم|شحال|أي وقت|أي ساعة|quelle heure|ch7al|chhal|9adah) (دخل|خرج|جا|بدا|كمل|راح|وصل|est entre|est sorti|a commence|a fini|dkhel|khrej|ja) $day
$wk (دخل|دخلت|جا|جات|حضر|وصل|بصم|بدا|بدأ|est entre|a entre|entre|est arrive|est venu|a commence|a pointe|dkhel|dkhal|ja|wsel) (وقتاش|متى|امتى|في وقتاش|على شحال|شحال الساعة|في أي ساعة|كي وقت|أي ساعة|a quelle heure|a quel heure|à quelle heure|quand|quelle heure|wa9tach|wakteh|3la chhal) $day
$wk (خرج|خرجت|راح|مشى|كمل|خلص|غادر|est sorti|a sortie|a sorti|sorti|est parti|parti|a termine|a fini|khrej|khraj|ra7|kemel) (وقتاش|متى|امتى|في وقتاش|على شحال|شحال الساعة|في أي ساعة|كي وقت|a quelle heure|a quel heure|quand|quelle heure|wa9tach|wakteh|3la chhal) $day
(وقتاش|متى|امتى|على شحال|شحال الساعة لي|في أي ساعة|كي وقت|a quelle heure|à quelle heure|a quel heure|quand|wa9tach|wakteh) (دخل|خرج|جا|راح|وصل|كمل|est entre|a entre|est sorti|a sorti|est parti|est arrive|sort|entre|dkhel|khrej|ja|ra7) $wk $day
(ساعة|وقت|توقيت|heure|l heure|les heures) (دخول|خروج|الدخول|الخروج|d entree|de sortie|d entree de|entree|sortie|d arrivee|de depart) $wk $day
$show (بصمة|بصمات|حضور|دخول وخروج|دخول و خروج|le pointage|pointage|la presence|presence|les entrees|entree et sortie|journee|نهار|البصمة) [$to] $wk $day
(واش|هل|est ce que|esq|wach) $wk (دخل|جا|حاضر|راه هنا|مازال هنا|خرج|راح|يخدم|غايب|est la|est present|est venu|est parti|est sorti|travaille|raho hna|ja|khrej) $day
(وين راه|وينو|أين|فين|ou est|il est ou|win raho|wino) $wk [(الآن|دروك|maintenant)]
$wk (جا|راه هنا|حاضر|غايب|راه يخدم|est la|present|absent|est venu) $day
$many (ساعة|ساعات|من ساعة|heures|d heures|sa3a) (خدم|يخدم|دار|عمل|a travaille|il a fait|a fait|travaille|khdem) $wk $day
(واش|كيفاش|comment) (داير|كان) (نهار|يوم|la journee) $wk $day`,
 whours:`$per $wk $many (من ساعة|ساعة|ساعات|سوايع|d heures) (خدم|دار|a travaille|khdem) [(كامل|في المجموع|au total)]
$wk $many (من ساعة|ساعات|سوايع) (خدم|دار) (اليوم|البارح|الشهر هذا|هذا الشهر|السمانة هذي)
$many (من ساعة|من سوايع|ساعة|سوايع) (خدم|دار) $wk (اليوم|البارح|الشهر هذا|السمانة هذي|هذا الشهر|aujourd'hui|hier)
$wk $many (خدم|دار|عمل|khdem|a travaille|a fait|travaille) [(من|de|d)] (ساعات|ساعة|heures|sa3a|أيام|jours) $per
$many (ساعة|ساعات|من ساعة|heures|d heures|يوم|أيام|نهار|jours|de jours|sa3a|nhar) (خدم|يخدم|دار|عمل|حضر|a travaille|a fait|il a fait|travaille|khdem|dar) $wk (هذا الشهر|هاد الشهر|الشهر الفات|ce mois|ce mois ci|cette semaine|هذا الأسبوع|السمانة|le mois passe|من Q إلى Q|du Q au Q|had chhar)
(ساعات|أيام|الساعات|حضور|بصمات|heures|les heures|jours|pointage|total heures|مجموع ساعات|عدد ساعات) [$to] $wk (هذا الشهر|هاد الشهر|الشهر الفات|ce mois|ce mois ci|cette semaine|هذا الأسبوع|السمانة|le mois passe|من Q إلى Q|du Q au Q)
$show (كشف|تفصيل|تفاصيل|جدول|detail|le detail|releve|fiche|kachf) (ساعات|حضور|أيام|عمل|بصمة|des heures|de presence|de pointage) $toW $per
$wk $many (ساعة|ساعات|heures|يوم|jours|sa3a) (خدم|دار|a travaille|a fait|khdem) (هذا الشهر|ce mois|cette semaine|هذا الأسبوع|الشهر الفات|had chhar)
(les heures supplementaires|heures sup|الساعات الإضافية|السوايع الزايدة) [$to] $wk $per`,
 // ---------- Salaires ----------
 wsalary:`$many (نعطي|نخلص|ندفع|نسال|لازم ندفع|لازم نعطي) [$to] $wk (هذا الشهر|في الشهر|الشهر هذا|ce mois|من الشهرية|)
$many (الصالير|الشهرية|الخلصة|الأجرة|صالير|شهرية) (تاع|نتاع|ديال|ta3) $wk $per
$wk (شهريتو|خلصتو|الصالير تاعو|دراهمو|son salaire) (شحال|combien|قداش) $per
$many (يسالي|يسالنا|يسالني|نسالولو|يسال) $wk $per
$wk $many (يسالي|يسالنا|يسالني|يسال) $per
$many (أجرة|راتب|خلصة|شهرية|salaire|le salaire|la paie|paie|paye|الصالير|صالير|salair|khelsa|chahriya|خلاص|الخلصة) [$to] $wk $per
$many (يخلص|يقبض|ياخذ|يأخذ|باقيلو|بقالو|يستحق|تخلص|gagne|touche|il touche|prend|doit toucher|yekhlas|ya5od|ba9ilou|ندير له|نسالو) $wk $per
(أجرة|راتب|خلصة|شهرية|salaire|le salaire|la paie|paie|صالير|salaire de|khelsa|chahriya|حساب|حسابات|compte) [$to] $wk $per
$wk $many (يخلص|باقيلو|بقالو|راتبه|أجرته|خلصتو|gagne|touche|son salaire|il lui reste|reste|يسالني|نسالو|باقي له|khelestou)
$many (باقي|بقى|بقا|بقالو|باقيلو|reste|il reste|ba9i|نسال|نسالو|عندو|عنده) (ل|لـ|a|à|pour|l) $wk [(من الأجرة|من الخلصة|a payer|sur son salaire|من راتبه)]
$many (سلف|تسبيقات|أخذ تسبيق|avances|d avances|avance|خذا|دا تسبيق|tesbi9) [$to] $wk $per
$show (تسبيقات|التسبيقات|les avances|avances|السلفة) $toW $per
(combien le|combien) salaire (de|du) $wk
(كم|شحال) (الأجرة|الراتب|الخلصة) (تاع|نتاع|ديال) $wk $per`,
 salaries:`$many (نخلصهم|ندفعلهم|يسالوني|يسالونا|نسالولهم|لازم نخلص) (العمال|الخدامين|العمال كامل|كامل|الكل) $per
$many (الصالير|الشهرية|الخلصة) (تاع|نتاع|ديال) (العمال|الخدامين|الكل|كامل) $per
$many (الأجور|أجور|الرواتب|رواتب|الشهريات|خلصة العمال|salaires|les salaires|la masse salariale|la paie|salaire des employes|صوالير|السالير|khelsat el 3omal|chahriyat) $per
$show (الأجور|أجور العمال|رواتب العمال|الرواتب|les salaires|salaires|la paie|paie du mois|كشف الأجور|أجرة العمال|خلصة العمال|les salaires des employes|الشهريات) $per
$many (نخلص|ندفع|لازم ندفع|نسلك|je dois payer|on doit payer|a payer|nkhales|nekhlas) [(ل|a|aux)] (العمال|الخدامين|العمال كامل|employes|ouvriers|salaries|3omal|الناس) $per
(أجرة|خلصة|salaire|حساب) (كل|جميع|كل واحد من|de tous|de chaque|كامل) (العمال|عامل|les employes|employe|ouvriers|الخدامين) $per
(الأجور|salaires|la paie|رواتب) (العمال|الكل|كامل|du mois|de l equipe|تاع الشهر) $per`,
 // ---------- Dettes, commandes ----------
 thours:`$many (من ساعة|ساعة|ساعات|من سوايع|سوايع|heures|d heures) (رانا|حنا|احنا|on a|nous avons|نحن) (خادمين|خدمنا|خدمناها|نخدمو|travaille|fait) [(كامل|كاملين|الكل|tous|au total|en tout|في المجموع)] $per
$many (من ساعة|ساعة|ساعات|heures|d heures) (خدمنا|خدمو|خدموا|خدمت|a travaille|ont travaille|a fait|ont fait) (كامل|العمال|الخدامين|كل العمال|الورشة|l equipe|tout le monde|les employes|الكل) $per
(مجموع|total|le total|توتال) (ساعات|السوايع|سوايع|heures|des heures|الساعات) (العمال|كامل|الكل|الفريق|الخدامين|de l equipe|des employes|de tout le monde|de tous|كل العمال) $per
(ساعات|heures|les heures) (كل العمال|جميع العمال|العمال كامل|الخدامين كامل|de tous les employes|de tout le monde|de toute l equipe) $per`,
 goal:`$many [(من متر|متر|metres|من طلبية)] (لازم|يلزم|يلزمنا|لازمنا|لازمني|خاصنا|il faut|on doit|je dois) (ندير|نديرو|نخدم|نخدمو|نطبع|نطبعو|نبيع|نخرج|imprimer|faire|vendre) (باش|حتى|pour|bach) (ندخل|ندخلو|نطلع|نربح|نربحو|نجيب|نقبض|نوصل|gagner|faire|avoir|sortir|nrbe7) (A|A|Q) $gp $gs
(باش|pour|bach) (ندخل|ندخلو|نطلع|نربح|نجيب|gagner|faire|avoir) (A|Q) $gp $gs $many [(من متر|متر|metres)] (لازم|يلزمني|يلزم|il faut) (ندير|نخدم|نطبع|نطبعو|imprimer|faire)
(حاب|بغيت|نحب|je veux|bghit|راني حاب) (ندخل|نربح|نطلع|نجيب|gagner|faire) (A|Q) $gp $gs [$many (متر|من متر|metres|نطبع|لازم ندير|il faut)]
$many [(من متر|متر|metres|de metres|من طلبية)] (لازم|يلزم|يلزمنا|لازمنا|خاص|خاصنا|il faut|faut il|on doit|doit on|je dois) (نخدم|نخدمو|نطبع|نطبعو|نبيع|نبيعو|imprimer|travailler|faire|vendre|نديرو) (باش|حتى|pour|bach|علاجال) (نطلع|نطلعو|نربح|نربحو|ندخل|نجيب|نوصل|نقبض|gagner|faire|sortir|avoir|atteindre|nrbe7|ntala3|نسوي) (A|Q) [(في الشهر|في شهر|فالشهر|par mois|dans le mois|هذا الشهر|صافي|net|فايدة|de benefice|تاع الفايدة)]
(باش|pour|إذا حبيت|لوكان حبيت|si je veux|bach) (نطلع|نربح|ندخل|gagner|faire|avoir|nrbe7) (A|Q) [(في الشهر|في شهر|par mois|صافي|net)] $many [(متر|metres)] (لازم|يلزم|il faut|faut il) (نخدم|نطبع|نبيع|imprimer|travailler|vendre)
(الهدف|هدف|objectif|l objectif|mon objectif|هدفي) [(هو|est|تاعي)] (A|Q) [(في الشهر|par mois|فايدة)]
(كيفاش|comment|كيف) (نربح|نطلع|gagner|نوصل لـ) (A|Q) [(في الشهر|par mois)]`,
 unpaid:`(quelles|quelle|combien de|liste des|voir les|donne moi les) (commandes|commande) (sont|est|restent|reste) (impayees|impayee|non payees|pas payees|a payer|non reglees)
$who (الزبائن|الزبون|les clients|le client|الكليون|) (اللي|لي|qui) (دا|داو|دى|رفد|رفدو|ont pris|a pris|a recu) (السلعة|سلعتو|طلبيتو|الكوموند|كوموندتو|leur commande|la marchandise|sa commande) و (ما خلص|ما خلصوش|ما خلصش|مازال ما خلص|n ont pas paye|n a pas paye)
$who [(اللي|لي)] (مازال|ما|باقي|n a pas|mazal) (ما خلصش|ما خلصوش|ما خلص|خلصش|ما دفعش|encore paye|paye|regle|makhelesch) [(لي|لنا)] (كوموند|الكوموند|الكوموندات|لا كوموند|الطلبية|الطلبيات|طلبيتو|طلبياتو|كوموندتو|sa commande|ses commandes|la commande|les commandes) [(الآخرين|الاخرين|الأخرى|الأخيرة|اللي عندنا|تاعو|تاعهم|derniere|dernieres)] [(اللي عندنا|عندنا)]
(الطلبيات|طلبيات|الكوموندات|كوموند|les commandes|commandes|commande) (غير المدفوعة|اللي ما تخلصوش|لي ما تخلصتش|لي مازال ما خلصوهمش|ما تخلصوش|impayees|non payees|pas payees|non reglees|pas encore payees)
$show (الطلبيات|les commandes|الكوموندات) (المسلمة وغير المدفوعة|livrees non payees|لي خرجت وما تخلصتش|اللي ما خلصوهاش)`,
 t_best:`$wq (يخدم|خدم|يخدمو|travaille|a travaille|khdem|yekhdem) (بزاف|أكثر|مليح|بيها|الأكثر|خير|كثير|le plus|beaucoup|le mieux|bien|plus que les autres|bezaf|mli7) $per
(أحسن|أفضل|احسن|le meilleur|meilleur|خير) (عامل|خدام|employe|ouvrier|travailleur|imprimeur|واحد يخدم) $per
(ترتيب|classement|le classement) (العمال|الخدامين|des employes|des ouvriers) $per`,
 t_ontime:`$wq (يجي|يدخل|يوصل|arrive|vient|جا|يجيو|yji|ydkhel) (في الوقت|فالوقت|على الوقت|مع الوقت|بكري|الأول|في وقته|a l heure|tot|le plus tot|en premier|bekri|fel wa9t) $per
(الانضباط|انضباط|الالتزام بالوقت|la ponctualite|ponctualite) [(العمال|des employes)] $per`,
 t_late:`$wq (يجي|يدخل|يوصل|arrive|vient|جا|yji) (متأخر|روتار|روطار|في الروتار|ان روتار|مؤخر|معطل|en retard|tard|le plus tard|toujours en retard|mt2akher|بعد الوقت) $per
$wq (يتأخر|يروطاردي|يتعطل باش يجي|a des retards|يتاخر بزاف) $per
(التأخرات|التأخر|les retards|retards|الروتارات) [(تاع|des|de)] (العمال|الخدامين|employes|الصباح|du matin) $per`,
 t_forget:`$wq [(يخرج و|يخرج|يدخل و|sort et|sort)] (ينسى|ينسا|نسى|نسا|oublie|a oublie|yensa) [(ما)] (البصمة|البصمات|يبصم|البوانتاج|يبوانتي|de pointer|le pointage|pointer|son pointage|l bointage) [(تاعو|تاع الخروج|تاع الدخول|الخروج|la sortie)] $per
$wq (ما يبصمش|ما بصمش|ما يبوانتيش|ne pointe pas|ma yebsemch) (كي يخرج|كي يدخل|في الخروج|دايما|a la sortie|souvent|بزاف) $per
(البصمات المنسية|نسيان البصمة|les oublis de pointage|oublis de pointage|pointages oublies) $per`,
 t_start:`$wq $slow (قبل ما|avant de|avant qu il) (يبدا الطباعة|يطبع أول طلبية|يبدا يطبع|commencer a imprimer|commencer l impression|imprimer sa premiere commande|commence) $per
$wq $slow (باش|حتى|pour|a|bach) (يديماري|يشغل|يبدا|يطلق|يخدم|يلانسي|يفتح|demarrer|lancer|allumer|mettre en marche|ydemari) (الماشينة|الآلة|الماكينة|لا ماشين|la machine|sa machine|الماشين) [(تاعو|في الصباح|le matin)] $per
$wq (يبدا الطباعة|يديماري|يخدم الماشينة|demarre|commence) (معطل|روتار|متأخر|tard|en retard) $per`,
 t_idle:`$wq (يخلي|يترك|خلى|مخلي|laisse|a laisse|ykhali) (الماشينة|الآلة|الماكينة|لا ماشين|la machine|sa machine|الماشينات|les machines) (حابسة|واقفة|متوقفة|فارغة|طافية|بلا خدمة|a l arret|arretee|vide|sans travail|7absa) [(بزاف|بزاف وقت|كثير|longtemps|souvent|trop)] $per
$wq (الماشينة|الآلة|la machine) [(تاعو|عندو)] (حابسة|واقفة|تحبس|est arretee|s arrete) (بزاف|longtemps|دايما|souvent) $per`,
 t_files:`$wq $slow (باش|حتى|pour|a|bach) (يديماري|يبدا|يطبع|يلانسي|يخرج|يخدم|يطلق|demarrer|lancer|commencer|imprimer|sortir|traiter) (لي فيشي|الفيشيات|الفيشي|الملفات|الملف|الطلبيات|لي كوموند|الكوموندات|les fichiers|le fichier|les commandes|les impressions) $per`,
 t_confirm:`$wq (يجاوب|يرد|يأكد|repond|confirme|valide) (معطل|متأخر|روتار|بالثقل|en retard|tard|lentement) (على|)(الطلبيات|لي كوموند|aux commandes|les commandes|aux clients) $per
$wq $slow (باش|حتى|pour|a|bach) (يريبوندي|يرد|يأكد|يجاوب|يكونفيرمي|يفاليدي|repondre|confirmer|valider|yekonfirmi) [(و يأكد|ويأكد|et confirmer|و يكونفيرمي)] [(العمليات|لي كوموند|الطلبيات|الكوموندات|على الزبائن|الزبائن|les commandes|aux clients|les operations|la commande)] $per
$wq (ما يأكدش|ما يردش|ne confirme pas|ne repond pas) (الطلبيات|لي كوموند|بالزربة|على الزبائن|les commandes|vite|aux clients) $per`,
 whcost:`$many (سعر|ثمن|قيمة|سومة|تسوى|تساوي|يسوى|coutent|coute|valent|le cout de|le prix de|prix de|souma|شحال سعر|شحال ثمن) [(كل|هذي|هذو|هاد)] (الساعات|ساعات|السوايع|سوايع|heures|les heures|des heures|sa3at|swaye3) [$to] $wk $per
$many (يكلفني|يكلفنا|كلفني|كلفنا|me coute|nous coute|m a coute|ykelefni|coute) $wk $per
$many [من] (دراهم|دج|فلوس|d argent|drahem|flous|دينار|dinars) (خدم|دار|عمل|يخدم|a gagne|a fait|khdem) $wk $per
$many (ندفع|نخلص|ندفعو|نعطي|on paye|je paye|يجيني) $wk (على|pour|sur) (الساعات|ساعاته|نهار|هذا النهار|ses heures|sa journee|هذ الساعات) $per
(ثمن|قيمة|سعر|حساب|le prix|la valeur|le cout|combien vaut) (ساعات|نهار|يوم|خدمة|السوايع|des heures|de la journee|du travail|سوايع) [$to] $wk $per
$wk $many (تسوى ساعاته|تكلف ساعاته|ثمن ساعاته|سعر ساعاته|coutent ses heures|ses heures coutent|يجي بالدراهم|يكلف|يكلفني) $per
(خدمة|نهار|سوايع|journee|la journee) [$to] $wk (بشحال|شحال تجي|شحال تكلف|combien|شحال تسوى) $per
$wk (خدم|دار|عمل|a fait) [$many] (دراهم|بالدراهم|بالدينار|دج|en dinars|en argent) $per`,
 hcost:`$many (سعر|ثمن|قيمة|سومة|تسوى|تساوي|يسوى|coutent|coute|valent|le cout de|le prix de|prix de|souma|شحال سعر|شحال ثمن) [(كل|جميع|هاد|toutes)] (الساعات|هذ الساعات|هذو الساعات|الساعات هذو|الساعات هذي|السوايع هذو|كل الساعات|كل الساعات هذو|ces heures|toutes ces heures|les heures|ساعات العمال|ساعات كل العمال|سوايع الخدامين) $per
(بشحال|بكم|combien|شحال) (هذ|هذو|هاد|كل|ces|toutes ces|coutent ces) (الساعات|السوايع|heures) $per
$many (تكلفني|تكلفنا|يكلفوني|يكلفونا|كلفوني|كلفونا|me coutent|nous coutent|coutent|ykelfouni|me coute) (الخدامين|العمال|كل العمال|les employes|les ouvriers|l equipe|الخدمة|اليد العاملة|la main d oeuvre|الورشة) $per
(الخدامين|العمال|كل العمال|les employes|les ouvriers|l equipe) $many (يكلفوني|يكلفونا|كلفوني|يجيوني|coutent|me coutent|يسواو بالساعات) $per
$many (ندفع|نخلص|نصرف|ندفعو|on paye|je paye) (على|pour) (هذ الساعات|الساعات هذو|ساعات العمال|اليد العاملة|كل الساعات|ces heures|les heures des employes|السوايع) $per
(ثمن|قيمة|سعر|تكلفة|الكلفة|كلفة|cout|le cout|le prix|la valeur) (ساعات|السوايع|خدمة|اليد العاملة|سوايع|des heures|du travail|de la main d oeuvre) [(العمال|كل العمال|الخدامين|الكل|كامل|des employes|de l equipe|de tous)] $per
(الساعات هذو|هذ الساعات|ces heures|هذو الساعات|الساعات هذي|السوايع هذو) (شحال|بشحال|شحال تجي|شحال سعرها|شحال ثمنها|شحال تسوى|combien|ca fait combien|شحال ندفع عليها) $per
$many (تجيني|تخرجلي|تجي|ca me fait|ca fait|ندفع) (الساعات|ساعات العمال|les heures|هذو) (بالدينار|بالدراهم|دراهم|en dinars|دج|en argent)
$many (سعرهم|ثمنهم|سعر هذو|ثمن هذو|سومتهم) [(الساعات|كامل|الكل|en tout)]`,
 debts:`$many (الدراهم|دراهمنا|دراهمي|فلوسنا|الفلوس|مالنا) (لي عند الناس|عند الناس|عند الزبائن|عند الكليان|عند الكليانات|chez les clients|برا)
$who (الزبائن|الكليان) (اللي|لي) (مازال ما خلصوناش|يسالونا|عندهم كريدي|عليهم دراهم)
$who [(اللي|لي)] (عندي|عندنا|نسالو|j ai) (كريدي|الكريدي|دين|دراهم|des credits|un credit) (عندهم|عندو|عليهم|chez eux) [(ليا|لينا)]
$many $dbt [(الزبائن|الكليان|clients|des clients|الكل|كامل|في المجموع|total|au total|kamel|الناس)]
$who (لم يدفع|ما دفعش|ما خلصناش|ما خلصونا|n a pas encore paye|n a pas paye|لم يسدد|makhelesch) [(بعد|لحد الآن|encore|حتى الآن)]
$who (عليه|عندو|عنده|يسالنا|لي عليه|مازال ما خلصش|ما خلصش|doit|nous doit|me doit|a un|a une|a des|3lih|mazal) ($dbt|دين|كريدي|credit|dette|dettes|de l argent|دراهم|flous) [(لينا|علينا|encore)]
$show ($dbt|ديون الزبائن|الديون|كريديات|les dettes|les credits|liste des credits|دفتر الديون|dettes des clients|credit des clients|credits clients|الناس لي عليهم الدين|من عليهم دين)
(مجموع|إجمالي|total|le total|total des|somme) ($dbt|الديون|dettes|credits)
(الزبائن|الكليان|les clients) (لي|اللي|الذين|qui) (عليهم|ما خلصوش|لم يدفعوا|عندهم|n ont pas paye|doivent|ont un credit) [(دين|كريدي|دراهم)]
$many (نسال|لينا|عندي برا|برا|on nous doit|on me doit|dehors) [(دراهم|flous|d argent|الناس)]
أكبر (الديون|دين|زبون عليه دين)
le plus gros (credit|debiteur)`,
 debt:`$cl $many [من] (طلبية|طلبيات|كوموند|commandes) (ما خلصهاش|ما تخلصهاش|ما خلصهمش|ما خلصش عليها|لم يدفعها|لم يدفع ثمنها|pas payees|non payees|il a pas paye)
$cl [$many] [(لديه|عندو|عنده|il a)] (دين|كريدي|دين عندي|credit|dette) [(عندي|عندنا|chez moi|chez nous)]
الزبون C $many (لديه|عندو|عليه) (دين|كريدي) [(عندي|عندنا)]
$cl (شحال يسالنا|شحال يسالني|خلصنا ولا مازال|شحال باقي عندو|شحال مازال عندو|il me doit combien|il nous doit combien)
$many (باقي|مازال|بقى) (لي|لنا|لينا|ليا) (عند|على) $cl
$many (عندي|عندنا|نسال) (على|عند) $cl
$show (الكريدي|كريدي|الدين|le credit|credit|حساب) (تاع|نتاع|de|ta3) $cl [(شحال عنده|شحال عندو|شحال عليه|combien il doit|combien)]
$many (الكريدي|كريدي|credit) (تاع|نتاع|de|عند) $cl
$many (على|عليه|عند|باقي على|دين|كريدي|credit|dette|reste|doit|il doit|3la|le credit de|dette de|الدين تاع|كريدي تاع|حساب) $cl
$cl $many (عليه|يسال|باقي عليه|عليه من دين|doit|il doit|doit encore|reste a payer|3lih|يخلصنا|عليه كريدي)
$show ($dbt|حساب|وضعية|situation|compte|le compte) [$to] $cl
$dbt $toC
(واش|هل|est ce que|wach) $cl (عليه|عندو|خلص|دفع|a paye|a un|a une|doit|3lih|khales) [(دين|كريدي|credit|dette|كلش|tout)]
$many (مدين|يدين) [لنا] $cl
$cl (عليه دين|عندو كريدي|a un credit|خلص ولا مازال|a paye ou pas)`,
 order:`(وين راهي|وين راه|وين وصلو بيها|كيفاش راهي|واش راها) $o
$o (شكون داها|شكون راه يخدم فيها|وقتاش تخرج|وقتاش توجد|pour quand|c est pour quand|كملت ولا مازال|واش من مرحلة)
$o (واش صرا فيها|واش كاين فيها|راهي وين|elle est prete ou pas|واجدة ولا مازال|خلصت ولا مازال|جاهزة ولا لا|شحال متر|شحال سعرها|combien de metres|quel est son prix|payee ou pas|مدفوعة ولا لا|شحال تجي)
(واش|هل|est ce que|esq|wach|c est) (مدفوعة|خالصة|جاهزة|واجدة|مطبوعة|خرجت|تسلمت|payee|prete|livree|imprimee|finie) $o [(ولا لا|ou pas|ولا مازال|ou non)]
(واش صرا|واش كاين|واش الجديد|que se passe t il|quoi de neuf|du nouveau|واش راهي) (في|مع|avec|sur|pour|لـ) $o
(je veux voir|حاب نشوف|بغيت نشوف|ouvre moi|affiche moi|donne moi les details de|donne moi l etat de) $o
(وين|أين|فين|وينها|ou|ou en est|ou est|win|wino) (وصلت|راهي|وصل|صارت|est|en est|rahi|wslet|lحقت|لحقت) $o
(حالة|وضعية|معلومات|تفاصيل|étape|etat|l etat|statut|detail|details|info|infos|situation|suivi) [$to] $o
$o (وين وصلت|وين راهي|واش صرا فيها|واش حالها|في أي مرحلة|راهي وين|ou en est elle|ou elle est|elle est ou|quel etat|c est quoi|واش فيها|win rahi|wach fiha)
$many (سعر|سومة|ثمن|حساب|prix|le prix|coute|montant|متر|طول|متراج|metrage|metres|longueur|souma|bch7al) $o
(بشحال|بكم|combien|c est combien|bchhal|شحال جات) $o
$show $o
$o
$o
(شوف|chouf|voir|ouvre|afficher|افتح|cherche|ابحث عن|لقى|trouve) $o
(هل|واش|est ce que|wach) $o (خلصت|جاهزة|واجدة|مدفوعة|طبعت|خرجت|تسلمت|كملت|est prete|est payee|est livree|est imprimee|khalset|wajda|terminee|مطبوعة)
(لمن|تاع من|شكون مول|مول|a qui est|de qui est|c est a qui|qui est le client de|ta3 men) $o
$o (سعرها|طولها|متراجها|son prix|son metrage|شحال تسال|واش خلصها|بقى شحال|le reste|reste combien)
(الباقي|شحال باقي|reste a payer|combien reste|ba9i) (في|على|من|sur|de|f) $o`,
 orders:`(الطلبيات|طلبيات|الكوموندات) (المفتوحة|المعلقة|الجارية|اللي ما كملوش)
$many [من] $cmdz [(لدي|عندي|عندنا|لدينا|j ai|on a)] $rn $hold $rn
$many [من] $cmdz [(لدي|عندي|عندنا|j ai|on a)] $rn $un $rn
$show $cmdz [(اللي|لي|التي|qui sont)] $un $rn
$show $cmdz [(اللي|لي|التي|qui sont)] $hold $rn
(ما هي|واش هي|واش هوما|شنو هي|quelles sont) $cmdz [(اللي|لي|التي)] ($un|$hold) $rn
$cmdz [(اللي|لي|التي|qui sont)] $un $rn
$many (كوموند|طلبية|طلبيات|commandes) (باقية|مازالت|عندنا نطبعوها|لازم تخرج|restent a faire|في السيستم|ما كملتش|باقي ما خرجتش)
(واش|وش|شحال) (عندنا|كاين|باقي) (خدمة|كوموند|طلبيات|من كوموند) (مازالت|للخدمة|نديروها|نخدموها|a faire|معلقة)
$show (الطلبيات|طلبيات|الطلبات|الكوموندات|les commandes|commandes|cmd|talabiyat) (الجاهزة|الواجدة|جاهزة للاستلام|جاهزة للطباعة|في التصميم|عند المصمم|قيد الطباعة|في الطباعة|الجديدة|المطبوعة|لي ما تأكدتش|في الانتظار|المسلمة|الملغاة|pretes|pretes a imprimer|en design|chez le designer|en impression|nouvelles|imprimees|pretes a recuperer|livrees|annulees|en attente|en cours|wajdin|jdad|المفتوحة)
$many [من] (طلبية|طلبيات|طلب|كوموند|commandes|commande|cmd|talabiya|de commandes) (جاهزة|واجدة|في التصميم|قيد الطباعة|في الطباعة|جديدة|مطبوعة|جاهزة للاستلام|جاهزة للطباعة|ملغاة|مازالت|باقية|pretes|a imprimer|en design|en impression|en cours|en attente|a livrer|nouvelles|imprimees|wajda|jdida)
(واش كاين|شكون|quelles sont|wach kayen|quelles|ما هي|واش هي) (الطلبيات|طلبيات|في الطباعة|للطباعة|les commandes|commandes|ما نطبعو|a imprimer|en design) [(الجاهزة|لي واجدة|لي في الطباعة|pretes|en cours|لي لازم نطبعوها|a faire|en attente|للطباعة|في التصميم)]
(واش|شنو|ما) (بقى|باقي|لازم|كاين) (للطباعة|نطبعو|يتطبع|في الطباعة|ما نطبع|في التصميم)
qu est ce qu il (reste|y a) a (imprimer|faire|livrer)
(jاهزين|الجاهزين|لي واجدين|pretes a retirer|يستناو الزبون|تنتظر الزبون|en attente du client)
$many (في التصميم|عند المصمم|في الطباعة|جاهزة للاستلام|en design|chez le designer|a l impression|en presse)
(les commandes|commandes|الطلبيات|طلبيات|cmd) (en cours|en cours d impression|en impression|en design|pretes|a imprimer|قيد الطباعة|لي تتطبع|لي راهي تتطبع|في الطباعة|في التصميم|الجاهزة)`,
 late:`$show (الطلبيات|طلبيات|الطلبات|les commandes|commandes) (المتأخرة|المتاخرة|لي تعطلت|لي راهي معطلة|en retard|retardees|لي فات وقتها|m3atla|متأخرة|معطلين|لي تعطلو)
$many (طلبية|طلبيات|commandes|commande|de commandes) (متأخرة|معطلة|تعطلت|en retard|m3atla)
(كاين|واش كاين|هل يوجد|y a t il|il y a|est ce qu il y a) [(طلبيات|des commandes|حاجة|شي)] (متأخرة|معطلة|تأخير|en retard|du retard|retard|متأخر)
(واش|شكون|quoi|qui) (متأخر|معطل|تعطل|est en retard|m3atel)
(المتأخرات|التأخير|les retards|retards)`,
 newo:`$many [من] (كوموند|طلبية|طلبيات) (جاتنا|دخلتلنا|درنا|خدمنا|جات|جاو|حطو الزبائن|on a pris) $per
$many [من] (طلبية|طلبيات|كوموند|لي كوموند|commandes|commande|طلب) (عندنا|عندي|جاتنا|كاين|درنا|خدمنا|on a|on a eu|j ai|3andna) (اليوم|أمس|البارح|السمانة اللي فاتت|السمانة هذي|هذه السمانة|الأسبوع الماضي|الشهر هذا|هذا الشهر|الشهر اللي فات|العام هذا|هذا العام|aujourd'hui|hier|la semaine derniere|cette semaine|ce mois|cette annee|le mois dernier)
(عدد|nombre de|le nombre de) (الطلبيات|الكوموندات|commandes) (اليوم|الشهر هذا|العام هذا|السمانة اللي فاتت|ce mois|cette annee|هذا الأسبوع)
$many [من] (طلبية|طلبيات|طلب|كوموند|commandes|commande|cmd|talabiya|de commandes) (دخلت|جات|وصلت|جديدة|جاتنا|recues|on a recu|sont entrees|passees|j ai eu|jatna|dkhlet|دخلوا|جاو) (اليوم|أمس|البارح|aujourd'hui|hier|هذا الأسبوع|cette semaine|هذا الشهر|ce mois|lyoum|lbare7|auj)
(طلبيات|الطلبيات|commandes|les commandes|cmd|طلبات) (اليوم|أمس|البارح|du jour|d aujourd'hui|d hier|de la semaine|du mois|الشهر|هذا الشهر|هذا الأسبوع|lyoum|تاع اليوم|تاع البارح)
$show (طلبيات|الطلبيات|les commandes|commandes) (اليوم|أمس|du jour|d hier|d aujourd'hui|هذا الأسبوع|de ce mois|لي جات اليوم|لي دخلت البارح)
$many (طلبية|طلبيات|commandes|كوموند|de commandes) (اليوم|أمس|البارح|aujourd'hui|hier|ce mois|هذا الشهر|cette semaine|هذا الأسبوع|lyoum)`,
 corders:`$cl $many [من] $cmdz [(لديه|عندو|عنده|له|a|il a)] $un
$many [من] $cmdz [(ل|عند|تاع|de|chez)] $cl $un
$cmdz (تاع|ديال|ل|de|du client) $cl [(اللي|لي|التي)] $un
$show (طلبيات|الطلبيات|طلبات|كوموندات|les commandes|commandes|cmd|historique|تاريخ) $toC $per
$many [من] (طلبية|طلبيات|طلب|commandes|commande|de commandes) (عند|دار|طلب|ل|عندو|a|pour|a passe|chez|3and) $cl $per
(واش|qu est ce que|quoi) (طلب|دار|كوموندا|a commande|commande) $cl $per
$cl (واش طلب|شحال طلبية عندو|a commande quoi|ses commandes|طلبياتو|combien de commandes)`,
 // ---------- Argent ----------
 cash:`$many (راه|كاين|عندي|عندنا|راهم) (في لاكيس|في لاكاس|في الكيس|في الطيروار|في التيروار|دراهم كاش|كاش|en caisse|في الخزنة|في الصندوق)
$many (كاين|في|عندنا|عندي|فيها|فيه|راهي|il y a|dans|reste|j ai|on a|kayen|f) [(في|dans)] (الصندوق|لاكاس|الكاس|الخزنة|الخزنات|الكاسة|la caisse|caisse|le coffre|coffre|coffre 1|la kasse|lacaisse|kasa|sandou9|الكونتوار|الخزينة|le tiroir)
$show (الصندوق|رصيد الصندوق|الخزنات|رصيد الخزنة|la caisse|solde caisse|le solde|solde de la caisse|etat de la caisse|حالة الصندوق|الكاسة|les coffres|la tresorerie|tresorerie)
$many (دراهم|فلوس|مال|d argent|argent|flous|drahem|cash|liquide) (عندنا|عندي|كاين|في الورشة|في الصندوق|on a|il y a|j ai|en caisse|dans la caisse|3andna|kayen)
$many (معنا|معايا|نملك|لدينا|عندنا|disponible|on dispose|3andna) [(من|de|d)] (مال|فلوس|دراهم|نقود|argent|liquide|cash)
(l argent|argent|المال|الفلوس|دراهم) (disponible|en caisse|الموجود|الموجودة|لي عندنا|لي كاين|qu on a)
(رصيد|solde|الرصيد) [(الصندوق|الخزنة|caisse|coffre|الكل)]`,
 moves:`(وين|فاين|ou) (راحت|مشات|خرجت|راهي تروح|est passe) (الدراهم|دراهمي|دراهمنا|l argent|الفلوس) $per
$many (صرفت|صرفنا|خرجت|خرجنا) [(دراهم|من دراهم|فلوس)] $per
(mouvement|les mouvements|mouvements|حركة|حركات|operations|عمليات) [(de|في|تاع|sur)] (la caisse|الصندوق|caisse|الكاسة|coffre|الخزنة) $per
$many (دخل|دخلنا|قبضنا|دخلت|خرج|صرفنا|خرجنا|مصاريف|المصاريف|دراهم خرجت|depenses|on a depense|entrees|encaisse|recettes|sorties|chiffre|sraft|sarfna|dkhel|dخلنا دراهم) [(من دراهم|دراهم|d argent|flous|في الصندوق|من فلوس|au total)] $per
$show (المصاريف|مصاريف|المداخيل|حركة الصندوق|حركات الصندوق|آخر الحركات|les depenses|depenses|mouvements|mouvements de caisse|les mouvements|recettes|دخول وخروج المال|entrees et sorties d argent|المصروف) $per
(واش|شنو|qu est ce qu on a|qu est ce que j ai|on a) (صرفنا|شرينا|خرج من الصندوق|depense|achete) $per
(مصاريف|depenses|المصروفات|masarif) $per`,
 suppliers:`$many (علينا|نسالو|نسالولهم|لازم نخلصو|on doit|je dois|يسالونا|3lina) [(ل|لـ|aux|au)] (الموردين|الفورنيسور|المورد|fournisseurs|fournisseur|founisseurs|fornisseur|السيليور)
$show (ديون الموردين|الموردين|حساب الموردين|dettes fournisseurs|les fournisseurs|fournisseurs|credit fournisseur|الفورنيسورات|dette fournisseur|الشيكات|les cheques|cheques fournisseurs)
(دين|كريدي|حساب|dette|credit) (المورد|الموردين|الفورنيسور|du fournisseur|fournisseurs|fournisseur)
$who (المورد|الموردين|fournisseur|fournisseurs) (لي نسالوه|لي علينا|qu on doit payer|a payer|لازم نخلصوهم)`,
 yalidine:`(colis|les colis|طرود|كوليات|livraisons) (yalidine|ياليدين) [(pas encore payes|مازال ما خلصوهمش|non payes|en route|في الطريق|en attente|livres)]
$many (عند|باقي عند|كاين عند|chez|دراهمنا عند|argent chez|نسالو|doit|3and) (ياليدين|yalidine|ياليدن|يليدين|yalidin|يالدين|yalidin express)
$show (طرود|كوليات|الكولي|حالة الطرود|les colis|colis|parcels|parcelles|طرد|الطرود|colis yalidine|kolyat|etat des colis|suivi des colis|الليفريزون|livraisons) [(ياليدين|yalidine|تاع ياليدين|عند ياليدين)]
$many (كولي|طرد|طرود|كوليات|colis|de colis) (في الطريق|وصل|وصلو|رجع|مرتجع|retournes|livres|en route|en cours|عند ياليدين|chez yalidine|retour|راجعين)
(ياليدين|yalidine) (شحال تسالنا|شحال عندها|خلصتنا|a paye|doit combien|راهي مدتنا|واش بقى|combien|كم)
(المرتجعات|الروتور|les retours|retours|روتورات) [(ياليدين|yalidine)]
(الدراهم|دراهم|l argent|فلوس|argent) (لي عند|عند|chez|de) (ياليدين|yalidine)`,
 profit:`(واش|) (ربحنا|خسرنا|رانا نربحو|رانا نخسرو) $per
$many (بقالنا|بقى لنا|يبقالي|يبقى لي|بقالي|il me reste) (صافي|في الجيب|بعد المصاريف|net|apres les charges) $per
(واش هي|ما هي|شحال|قداش|quel est|quelle est|c est quoi|combien) (الفايدة|الفائدة|الخسارة|الربح|البينيفيس|mon benefice|ma perte|mes pertes|le benefice|la perte|les pertes|خسارتي|فايدتي|الخساير) [(تاعي|تاعنا|نتاعي)] [(تاع)] (العام هذا|هذا العام|الشهر هذا|الشهر|السمانة|الفايدة هذه|cette annee|de l annee|ce mois|du mois|اليوم|)
$many (خسرنا|خسرت|خسارة|الخسارة|الخسائر|on a perdu|j ai perdu|de pertes|khserna) $per
$many (ربحنا|ربحت|الربح|ربح|الفايدة|فايدة|صافي|benefice|benefices|le benefice|gain|gains|marge|on a gagne|j ai gagne|rbe7na|rbe7t|lfayda|profit|نربح) $per
$show (الربح|الأرباح|النتيجة|الفوائد|le benefice|les benefices|rentabilite|bilan|le bilan|الحساب|resultat|le resultat|الفايدة) $per
(هل|واش|est ce que|wach) (ربحنا|خسرنا|رانا رابحين|رانا خاسرين|on gagne|on perd|on est gagnant|رابحين|rab7in) $per
(رقم الأعمال|chiffre d affaires|chiffre d affaire|le ca|المبيعات|بعنا بشحال|les ventes|ventes|شحال بعنا) $per`,
 best:`$who (الزبون|زبون|le client|client) (الأول|رقم واحد|numero un|le plus important|الأكبر|الأحسن) [(عندنا|chez nous|هذا الشهر|ce mois)]
quel client (achete|commande|depense) le plus $per
$who (أحسن|افضل|أفضل|احسن|أكبر|meilleur|meilleurs|le meilleur|top|ahsen) (زبون|زبائن|كليون|زبونة|الزبائن|client|clients|un client|kliyan) $per
$show (أفضل|احسن|أحسن|top|meilleurs|les meilleurs|ترتيب) (الزبائن|زبائن|خدمة|الخدمات|clients|services|الكليان|طلبيات|commandes) $per
(أي|أنو|quel|quelle|anou|anahou) (زبون|خدمة|service|client|طلبية) (يربحنا|تربح|أحسن|الأكثر|rapporte le plus|le plus rentable|rentable|يجيب دراهم|تجيب|marche le mieux) $per
$who (زبون|client|الزبون لي|الزبون اللي) (يخدم معانا كثر|يشري منا بزاف|يخدم معانا بزاف|يطلب بزاف|commande le plus|يشري كثر|le plus fidele)`,
 prices:`(شحال|combien|بشحال|قداش) (المتر|le metre|متر|السعر تاع المتر) [(عندنا|chez nous|تاعنا|dtf|uv dtf|دروك)]
(quel est|c est quoi|ما هو) (le prix du metre|le prix au metre|سعر المتر|السومة تاع المتر) [(dtf|uv|عندنا)]
$many (سعر|سومة|ثمن|prix|le prix|souma|تاريف|tarif|le tarif) (المتر|متر|du metre|metre|الخدمات|l|le metre) [$srv]
$show (الأسعار|أسعار|قائمة الأسعار|التسعيرة|les prix|les tarifs|tarifs|liste des prix|grille|الاسعار|el as3ar)
(بشحال|بكم|combien|combien coute|c est combien|شحال يجي|شحال نحسب|combien pour|bchhal|bch7al) (L|L|المتر|le metre|Q متر) [$srv]
$many (يخلص|يدفع|coute|يجي|يسوى|نحسب|ca fait) L [$srv]
L $srv (بشحال|شحال|combien|prix|كم|bch7al)
(سعر|prix|tarif) L [$srv]
(سعر|prix|سومة) $srv`,
 production:`$many (متر|ميترو|من متر|metres) (خرجنا|خرجت الماشينات|طبعو الخدامين|طبعت الماشينة|درنا|خدمت الماشينات|sorti) $per
$many (متر|م|من متر|metre|metres|de metres|متراج|metrage) (طبعنا|طبعت|انطبع|خدمنا|طبعو|on a imprime|imprimes|imprime|produit|tba3na|خرجنا|طبعوا) $per
$many (طبعنا|طبعت|طبعت الآلات|خدمت الماكينات|on a imprime|a imprime|imprime|tba3na|production) [(من متر|متر|metres)] $per
$show (الإنتاج|انتاج|إنتاج|انتاج الآلات|la production|production|production des machines|الأمتار المطبوعة|metrage imprime|les metres imprimes|المتراج المطبوع|rendement) $per
(قارن|مقارنة|compare|comparer|comparaison) (الإنتاج|إنتاج|اليوم مع أمس|la production|production|aujourd'hui et hier|امس و اليوم) $per
(علاش|لماذا|pourquoi|3lach) (نقص|هبط|زاد|طلع|a baisse|baisse|a augmente|n9es) (الإنتاج|الانتاج|الطباعة|la production|le metrage) $per
(الماكينة|الآلة|machine|$mc) (شحال طبعت|طبعت شحال|combien elle a imprime|a imprime combien) $per`,
 // ---------- Atelier ----------
 overview:`(fais moi|donne moi|fais|dis moi|عطيني|اعطيني|درلي|أعطني) (un point|le point|un resume|un bilan|le bilan|un recap|نظرة|خلاصة|ملخص|تقرير) [(sur|de|على|تاع)] (la journee|aujourd hui|l atelier|اليوم|الورشة|الخدمة)
(تقرير|التقرير|rapport|le rapport|bilan|resume|résumé|un resume|ملخص|خلاصة|ta9rir|راپور) (الصباح|اليوم|المساء|du matin|du jour|de la journee|عام|العام|general|الورشة|de l atelier|يومي|sbah|du soir|تاع اليوم)
(كيف|كيفاش|واش|comment) (حال|راهي|داير|دايرة|تمشي|va|se passe|رانا في|est) (الورشة|الخدمة|الأمور|l atelier|le travail|la journee|اليوم|الحالة)
$show (تقرير|كلش|كل شيء|ملخص|الوضع|la situation|tout|un rapport|resume du jour|واش صرا اليوم|situation generale|الحالة)
(واش كاين جديد|quoi de neuf|واش جديد|ما الجديد|qu est ce qu il y a|واش صرا|que se passe t il|wach kayen jdid|واش لازم ندير|que dois je faire|بماذا أبدأ|par quoi commencer|واش ندير اليوم)
(تقرير|rapport|ملخص|resume)
(المشاكل|التنبيهات|les problemes|les alertes|واش كاين مشاكل|y a des problemes|واش يستحق الانتباه)`,
 machines:`$show (حالة|وضعية|etat|l etat|situation) (الآلات|الماكينات|الماشينات|الآلة|des machines|les machines|machines|de la machine|makinat)
(هل|واش|est ce que|wach) (الآلات|الماكينات|الماكينة|الآلة|les machines|la machine|$mc) (تخدم|راهي تخدم|تطبع|حابسة|متوقفة|شاعلة|marchent|marche|tourne|sont en marche|est en panne|tkhdem|خدامة)
$many (آلة|ماكينة|ماشينة|machines|machine) (تخدم|تطبع|خدامة|حابسة|متوقفة|marchent|tournent|en marche|en panne|راهي تخدم)
(واش|quoi|شنو|que) (راهي تطبع|تطبع|تخدم|imprime|est en train d imprimer) (الآلة|الماكينة|الماكينات|la machine|les machines|$mc) [(الآن|دروك|maintenant)]
(الآلات|الماكينات|les machines|machines) [(الآن|maintenant)]`,
 stock:`(مازال|باقي|كاين|il y a encore|reste t il) (الفيلم|الحبر|البودرة|فيلم|حبر|de l encre|du film|l encre) [(ولا لا|ولا خلاص|ou pas)]
$many (رول|رولو|من رول|رولوات|rouleaux) (عندنا|باقي|مازال|en stock|كاين)
(واش|qu est ce qu|quoi|شكون لي) (لازم|يلزم|il faut|on doit|خاصنا) (نشري|نشريو|acheter|racheter|commander|نكوموندي) [(سلعة|من سلعة|comme matiere|فيلم|حبر|بودرة|du film|de l encre)]
$many (باقي|بقى|بقا|reste|il reste|عندنا|كاين|ba9i|يبقى) [(من|في|de|du)] (الرول|الرولو|الفيلم|رول|فيلم|الحبر|حبر|البودرة|بودرة|ستوك|rouleau|film|du film|encre|l encre|poudre|le rouleau|stock|papier|الفيرني|roulo)
$show (الستوك|المخزون|ستوك|الرولات|le stock|stock|etat du stock|les rouleaux|rouleaux|الحبر والفيلم|حالة المخزون|المواد|consommables)
(هل|واش|est ce que|wach) (باقي|كاين|عندنا|il reste|on a) (الفيلم|رول|حبر|بودرة|du film|de l encre|de la poudre|stock|encre|كفاية)
(الرول|الفيلم|الحبر|le rouleau|le film|l encre) (راه يخلص|قريب يخلص|كمل|خلص|est fini|va finir|شحال باقي)`,
 calc:`(احسب|حسب|شحال يدير|كم يساوي|calcule|calculer|combien font|combien fait|ch7al ydir|7seb) (Q في Q|Q fois Q|Q زائد Q|Q plus Q|Q ناقص Q|Q moins Q|Q * Q|Q + Q|Q x Q|Q على Q|Q divise par Q|L في A|A زائد A|Q / Q)
(Q في Q|Q fois Q|Q زائد Q|Q plus Q|Q * Q|Q x Q|Q + Q|Q - Q) [(شحال|كم|combien)]`,
 // ---------- Étapes d'une commande ----------
 s_toprint:`(اجعل|دير|ردلي|حطلي|خلي|ميت|باسي|rends) $o (جاهزة|واجدة|بريت|prete) (للطباعة|لل طباعة|للامبريسيون|a imprimer|pour l impression|لل امبريسيون)
(المصمم|le designer|l infographe|الديزاينر) (كمل|خلص|سالى|a fini|a termine|a envoye le fichier de) $os
$os (طبعوها كيما راهي|تتطبع كيما هي|نطبعوها بلا تصميم|على حالها للطباعة|on l imprime comme elle est|a imprimer telle quelle|directe a l impression|ديراكت للطباعة|direct impression)
(dir|7ot|hot|passi|3adi|wejed) $os (l tiba3a|lel tiba3a|l impression|lil impression|wajda|prete l impression)
$pls $put $os (جاهزة للطباعة|للطباعة|في الطباعة|إلى الطباعة|جاهزة لطباعة|واجدة للطباعة|prete a imprimer|prete a l impression|pret a l impression|a l impression|pour impression|pret a imprimer|prete|en pret a imprimer|dans les pretes a imprimer|wajda l tiba3a|pret a la impression|pret pour impression|pret a la imperssion)
$pls $put $os (جاهزة للطباعة|للطباعة|prete a l impression|a l impression|pret a la impression) (بلا تصميم|بدون تصميم|بلا مصمم|حتى لو تحتاج تصميم|même si elle a besoin de design|meme elle besoin de design|sans design|sans designer|meme elle a besoin de desgin|ما تحتاجش تصميم|sans passer par le designer)
$os (جاهزة للطباعة|واجدة للطباعة|للطباعة|ملفها جاهز|ملفهم جاهز|الملف واجد|فيشي واجد|prete a imprimer|prete a l impression|son fichier est pret|le fichier est pret|a imprimer|ما تحتاجش مصمم|n a pas besoin de design|pas besoin de designer|wajda|كمل تصميمها|كمل التصميم|design termine|le design est fini)
(من التصميم إلى|من المصمم إلى|du design a|du design vers|de designer a) (الطباعة|جاهزة للطباعة|impression|l impression|pret a imprimer) $os
$os (من التصميم إلى الطباعة|من المصمم للطباعة|du design a l impression)
(كمل|كمّل|خلص|termine|finis) (التصميم|تصميم|le design|design) [$to] $os
$put$it (جاهزة للطباعة|للطباعة|prete a imprimer|a l impression)
(تجاوز|نحي|saute|passe) (التصميم|المصمم|le design|le designer) (في|ل|pour|de) $os`,
 s_confirm:`(كونفيرمي|فاليدي|confirme|valide|أكد|اكدلي|كونفيرميلي) $o [(مع الزبون|avec le client|عيطتلو|)]
$os (c est confirme|c est valide|confirmee|validee|مؤكدة|أكدها|موافق عليها) [(par le client|avec le client|الزبون|مع الزبون|من الزبون)]
(أكدلي|اكدلي|أكد لي|confirme moi|valide moi|confirmi|akedli) $os
(أكد|اكد|أكّد|تأكيد|كونفيرمي|confirme|confirmer|valide|valider|confirmi|2aked|akked) $os [(مع الزبون|avec le client|الزبون أكد|الزبون موافق)]
$os (الزبون أكدها|أكدها الزبون|مؤكدة|الزبون وافق|تأكدت|le client a confirme|est confirmee|confirmee|validee|le client est d accord|t2akdet|كونفيرما)
(الزبون|le client|الكليون) (أكد|وافق على|موافق على|a confirme|a valide|est d accord pour|kounfirma) $os
$put $os (مؤكدة|confirmee|en confirmee|confirme)`,
 s_designer:`$o (ارسلها|ابعثها|مدها|عطيها|حولها|وصلها|ردها|envoie la|donne la|passe la|affecte la) (للمصمم|المصمم|للديزاينر|لالمصمم|au designer|a l infographe|chez le designer|le designer) [(W|W|)]
$o (ل|a|à|لـ|pour) (المصمم|designer|le designer|l infographe|infographiste) W
(رجع|ردها|رد|renvoie|remet|remets|retourne) $os (للتصميم|للمصمم|لالمصمم|au design|en design|au designer|chez le designer)
(أرسل|ارسل|ابعث|عطي|اعطي|مد|حول|envoie|envoyer|donne|passe|met|transfere|affecte|ab3at|3ti) $os (إلى المصمم|للمصمم|لالمصمم|عند المصمم|إلى التصميم|للتصميم|au designer|au design|chez le designer|a la conception|l designer|للديزاينر|en design|au graphiste) [W]
$os (للمصمم|إلى المصمم|للتصميم|تحتاج تصميم|لازمها تصميم|لازم مصمم|au designer|a besoin de design|besoin de design|en design|pour le designer|pour design) [W]
(عطي|اعطي|أرسل|donne|envoie|affecte|3ti) $os (ل|لـ|إلى|a|à|l) المصمم W
(عطي|اعطي|donne|affecte|envoie) $os (ل|a|à|l|لـ) W (يصممها|pour le design|للتصميم|يخدمها)
$put $os (في التصميم|للتصميم|إلى التصميم|en design|عند المصمم|للمصمم|au design|chez le designer|en conception)`,
 s_start:`(ديماري|لانسي|ابدا|طلق|lance|demarre|بدا) (طباعة|الطباعة تاع|l impression de|l impression|) $o [$mc]
(طبع|اطبع|imprime|imprimer|lance|ابدأ|tba3) $os (دروك|الآن|دركا|maintenant|tout de suite|ضرك|حالا)
(نبداو|نبدا|on commence|on lance|on demarre|on attaque|يالله نطبعو) [(طباعة|l impression de|par)] $os
(ابدأ|ابدا|بدا|بدي|انطلق|شغل|اطبع|أطبع|طباعة|lance|lancer|demarre|commence|commencer|imprime|imprimer|imprimez|ebda|tba3|tab3) (طباعة|الطباعة في|طبع|l impression de|impression|a imprimer|impression de|tiba3a) $os [(على|في|sur|f) $mc]
(اطبع|أطبع|imprime|imprimer|lance|tba3|شغل) $os [(على|في|sur|f) $mc]
$os (بدأت طباعتها|بدات الطباعة|راهي تتطبع|en cours d impression|est en impression|l impression a commence|بدينا نطبعوها|دخلت الماكينة)
$put $os (قيد الطباعة|en impression|en cours d impression|راهي تطبع)`,
 s_printed:`(خلصنا|كملنا|سالينا|on a fini|on a termine|nous avons fini|kemelna) (طباعة|الطباعة في|طبع|l impression de|d imprimer|l impression) $os
$os (imprime|imprimee|طبعت كاملة|طلعت من الماكينة|a fini d imprimer|c est imprime)
$os (تطبعت|طبعت|انتهت طباعتها|كملت الطباعة|خلصت الطباعة|خرجت من الماكينة|est imprimee|imprimee|l impression est finie|impression terminee|tteb3et|كمل طبعها|مطبوعة|طبعناها|est sortie de la machine)
(كمل|خلص|أنهي|انهي|انتهت|انتهاء|termine|terminer|fini|finir|finis|kemel) (طباعة|الطباعة|طبع|l impression|impression|l impression de|impression de) [$to] $os
$put $os (مطبوعة|imprimee|انتهت الطباعة|impression terminee|en imprimee)
(طبعنا|on a imprime|j ai imprime|tba3na) $os`,
 s_press:`(فوت|عدي|جوز|passe|بعث|دي) $o (للضغط|للبريس|لابريس|للبراس|a la presse|للضاغط)
(أرسل|ارسل|ابعث|حول|envoie|envoyer|passe|met|مرر) $os (إلى الضغط|للضغط|للبريس|عند البريس|إلى البريس|a la presse|au pressage|en presse|a la pression|l presse|لعامل الضغط)
$os (للضغط|للبريس|a la presse|لازم تتضغط|en presse|au pressage)
(اضغط|pressage|presser|presse) $os`,
 s_delivered:`$o (ليفريناها|داها الكليون|عطيناهالو|سلمناهالو|داها مولاها|راحت مع مولاها|جا الزبون وداها|est livree)
$os (est partie avec le client|partie avec le client|راحت مع مولاها|خرجت مع الزبون|عطيناها للزبون|مديناها لمولاها|رفدها الزبون|le client est parti avec|remise en main propre)
(عطينا|مدينا|عطيت|مديت|on a donne|on a remis|j ai donne) $os (للزبون|لمولاها|au client|a son proprietaire)
(سلم|سلّم|سلمت|سلمنا|تسليم|livre|livrer|livree|remis|remettre|remets|donne|sellem|salem|سلمتها) $os [(للزبون|ل الزبون|au client|الزبون أخذها|l client)]
$os (تسلمت|سلمناها|أخذها الزبون|داها الزبون|داها الكليون|خذاها|راحت|سلمتها|est livree|a ete livree|livree|recuperee|le client l a prise|est recuperee|remise au client|le client est passe|dاها|dداها مولاها|تم تسليمها)
$put $os (مسلمة|livree|en livree|تم التسليم|delivree)
(رجع|رجعلي|raja3|remets) $os (مسلمة|مسلمين|livree|livrees|msalma)
$os (رجعها|ردها|ديرها|رجعهم|ديرهم|remets la|mets la) (مسلمة|مسلمين|livree|livrees|msalma)
(الزبون|le client|مولاها) (جا داها|أخذ|دا|a pris|a recupere|est venu prendre|خذا) $os`,
 s_undeliver:`(رجع|تراجع عن|الغي|ألغي|نحي|امسح|احذف|supprime|efface|annule|annuler|retire|enleve) (التسليم|تسليم|la livraison|la remise|livraison|livree|la livraison de) $os
$os (n a pas ete livree|n a jamais ete livree|n etait pas livree|لم يتم تسليمها|ما سلمناهاش|ma tselmetch) [(c est une erreur|erreur|بالخطأ|غلط|je me suis trompe)]
$os (ما تسلمتش|لم تسلم|مازال ما داهاش|ما داهاش الزبون|سلمتها غلط|سلمناها بالخطأ|n est pas livree|pas encore livree|livree par erreur|le client ne l a pas prise|non livree|رجعها قبل التسليم|مازالت هنا)
(رجع|رد|remets|remet) $os (جاهزة للاستلام|قبل التسليم|en attente du client|prete a recuperer|pas livree)
(غلطت|je me suis trompe) (سلمت|livre|في تسليم) $os`,
 s_release:`(اسحب|سحب|نحي|رجع|خذ|انزع|retire|reprends|reprendre|enleve|recupere|na7i) $os (من المصمم|من عند المصمم|من التصميم|من الديزاينر|au designer|du designer|du design|chez le designer|men 3and designer) [W]
$os (نحيها من المصمم|اسحبها من المصمم|a retirer du designer|رجعها من عند المصمم|retire la du designer|رجعها جديدة|remet la en nouvelle)`,
 s_queue:`$os (مستعجلة|عاجلة|بالزربة|ضرورية|أولوية|أولى|زربها|قدمها|قدّمها|urgente|est urgente|urgent|en urgence|prioritaire|en priorite|en premier|mzerba|لازم تخرج اليوم|هي الأولى)
$put $os (عاجلة|مستعجلة|أولوية|الأولى|في الأول|urgente|en priorite|en urgence|prioritaire|en premier|en tete|مهمة|عادية|normale)
(قدم|زرب|سبق|priorite|priorise|urgence|avance la commande|أولوية) [$to] $os
$put $os (في|على|sur|dans|f|a|a la) $mc
$os (على|في|sur|dans) $mc
$put $os (à la chaine|a la file|في صف|في لاين) $mc`,
 s_cancel:`$os [(ما حبش|ما حبهاش|ما بغاش|ما يحبش)] (الزبون|مولاها) (ما حبش|بطل|ما بغاش)
$ca $o (كلها|كاملة|كامل|كومبلي|completement|complete|entiere|toute|en entier)
$ca $os
$ca $os
$pls $ca $os
$ca (الطلبية|الكوموند|la commande|هذي الطلبية|cette commande|الطلبية هذي) [(كلها|كاملة|toute|كومبلي|entiere)]
$os (الغيها|ألغيها|الغيوها|تلغيها|annule la|annulez la|a annuler|بطلها|elghiha|ma tesle7ch)
(الغيها|ألغيها|بطلها|annule la|elghiha) [(الطلبية|هذي|cette commande)]
(نلغيو|on annule|j annule|لازم نلغيو|حاب نلغي|je veux annuler|أريد إلغاء|بغيت نلغي) $os [(الزبون بدل رايو|le client a change d avis|الزبون ندم)]
$ca $os (سجلتها بالغلط|سجلناها بالغلط|درتها بالغلط|دخلتها غلط|راهي غلط|c est une erreur|c etait une erreur|saisie par erreur|enregistree par erreur|je me suis trompe|erreur de saisie)
$ca $os (لأن الزبون ما حبهاش|الزبون بطل|le client a annule|le client ne veut plus|خاطر الزبون|السبب|raison|لأن الملف غالط|عاودها|en double|مكررة)
(نحي|نحيلي|enleve|retire) $os (لأن الزبون ما حبهاش|الزبون بطل|le client a annule|le client ne veut plus|خاطر الزبون ما حبش|مولاها ما بغاهاش)
$os نحيها (مولاها|الزبون|الكليون) (ما بغاهاش|ما حبهاش|بطل|ما يحبهاش|ما حبش)
$os (ملغاة|ملغية|تلغات|الزبون بطل|ما حبهاش الزبون|est annulee|a annuler|annulee|le client a annule|le client ne veut plus|الزبون ما يحبهاش|بطلها الزبون|الزبون لغاها)
(الزبون|le client|الكليون) (ألغى|لغى|بطل|حب يلغي|ما يحبش|a annule|veut annuler|ne veut plus de|n veut plus) $os
$put $os (ملغاة|annulee|en annulee)
(ألغيها|الغيها|annule la) (لا تمسحها|ما تمسحهاش|ماشي تمسحها|ne la supprime pas)
$ca [(هذي|cette|had|هذه)] (الطلبية|طلبية|commande|la commande|الطلب|cmd)`,
 s_delete:`$er $os
$er (moi|لي|ليا|nous) $os [$ev]
$er (الطلبية|طلبية|الكوموند|la commande|commande) (الملغاة|الملغية|المرفوضة|اللي تلغات|annulee|refusee) (N|Q) [$ev]
$er $os (الملغاة|الملغية|المرفوضة|annulee|refusee)
$os (الزبون ما يجيش ياخذها|مولاها ما راحش يجي|ما حد راح ياخذها|ما نحتاجوهاش|le client ne viendra pas) $eh
$er $os
$er $os $ev
$er $os $ev
$pls $er $os [$ev]
$er $o (كلها|كاملة|كامل|كومبلي|كومبلاي|كومبلتمون|بالكامل|completement|complete|entiere|toute|en entier) [(كومبلي|بلا رجعة|نهائيا|من البرنامج)]
$er (الطلبية|الكوموند|la commande|هذي الطلبية|cette commande|الطلبية هذي|had la commande) [(كلها|كاملة|كامل|toute|كومبلي|entiere)] [$ev]
$os $eh [$ev]
$os $eh $eh [$ev]
$eh [$eh] [$nc] [$ev]
$eh [$eh] $nc [(أريد|اريد|حاب|نحب|بغيت|je veux)] [(أن|ان|انك|que tu)] [(تمسحها|تحذفها|l effaces|la supprimes)] $ev
$nc [(أريد|اريد|حاب|نحب|بغيت)] [(أن|ان)] (تمسحها|تحذفها|امسحها|احذفها|نحيها) [$ev]
(أريد|اريد|حاب|نحب|بغيت|أريدك|je veux|je voudrais|bghit) [(أن|ان|que tu)] (تمسح|تحذف|نمسح|نحذف|مسح|حذف|تمسحلي|تحذفلي|supprimer|effacer|temse7|nemse7) $os [$ev]
(أريد|اريد|حاب|نحب|بغيت|je veux) [(أن|ان)] (تمسحها|تحذفها|نمسحها|نحذفها|la supprimer|l effacer) [$ev]
$er $os (سُجلت بالخطأ|دخلت غلط|مكررة|هي غير تجربة|تجربة|زايدة|c est un test|en double|c etait un essai|par erreur|enregistree par erreur)
$os (هي تجربة|غير تجربة|c est un test|مكررة|en double|زايدة) $eh
$eh $ev
$ca $os ($eh|ونحيها) $ev`,
 delete_all:`$del (كل|جميع|كامل|ڨاع|قاع|tout|toutes|toute|tous|ga3|kamel) (الطلبيات|الطلبات|طلبيات|les commandes|commandes|la commande|les commande|الكوموندات|cmd|talabiyat)
$del (الطلبيات|الطلبات|les commandes|commandes) (كامل|كلها|جميعا|ڨاع|toutes|tout|kamel|kamlin)
$del (كل شيء|كل شي|كلش|tout|كل البيانات|toutes les donnees|la base|les clients|كل الزبائن|جميع الزبائن|kolchi|tous les clients|كل العمال) [(من السيستام|من البرنامج|من النظام|du systeme|du programme)]
(فرغ|صفر|vide|vider|remets a zero|remettre a zero) (الطلبيات|النظام|البرنامج|les commandes|le systeme|tout|كلش)`,
 // ---------- Argent d'une commande ----------
 o_pay:`$o (خلصها|خلصوها|تخلصت|مخلصة|خلصها مولاها|خلصها الكليون|reglee|payee) [(كاش|تحويل|cash|en especes)]
(ماركي|سجل|دير|حط) $o (بايي|خالصة|مخلصة|payee|reglee|مدفوعة)
$os (راهي|راها|est|c est|elle est|صارت) (خالصة|مدفوعة|مخلصة|payee|reglee|soldee|bien payee|mkhalsa)
(مول|صاحب|الزبون تاع|le client de|le proprietaire de) $o (خلص|دفع|سلك|عطاني الدراهم|a paye|a regle|m a paye)
$os (خلصت|تخلصت|خلصها|مدفوعة|خالصة|دفعها الزبون|خلصها الزبون|تخلصت كامل|est payee|a ete payee|payee|payé|est reglee|reglee|le client a paye|khalset|mkhalsa|دفع ثمنها|خلص عليها) [(A|كامل|en totalite|tout|نقدا|cash|en especes)]
$put $os (مدفوعة|خالصة|payee|en payee|paye|reglee|payé|en paye)
(سجل|زيد|دير|enregistre|encaisse|encaisser|note|ajoute|sajel) (دفع|دفعة|خلاص|paiement|le paiement|un paiement|versement|دفعة A|un versement de A) (على|في|ل|sur|pour|de|3la) $o [A]
(الزبون|le client|الكليون) (خلص|دفع|a paye|a regle|khales|دفعلي|عطاني) [A] (على|في|sur|pour|de|ل) $o
(خلص|خلّص|paye|payer|regler|regle|khales|encaisse|encaisser|استلم ثمن|قبضت ثمن|سجل خلاص) $os [A]
$os (cash|كاش|نقدا|en especes|par virement|تحويل|ccp|baridimob|خلصت كاش|payee cash|مدفوعة نقدا)
(خلصت|تخلصت|مدفوعة|payee|reglee) $os [(cash|كاش|نقدا|A)]
(دفع|خلص|paiement de) A (على|من|sur|pour) $o
$os (ماشي دين خلصها|ماشي كريدي دفعها|n est pas en credit elle est payee|c est paye pas credit|j ai mis credit par erreur elle est payee)`,
 o_unpay:`(رجع|رجّع|رجعلي|رد|ردلي|حط|دير|خلي|حول|بدل|ترجع|نرجع|remets|remet|met|mets|passe|raja3) $os (مسلمة بالدين|مسلمة بالدين|مسلمين بالدين|مسلمة كريدي|مسلمة ب الكريدي|مسلمة ودين|مسلمة وما خلصتش|مسلمة بلا خلاص|livree a credit|livrees a credit|livree en credit|livree mais pas payee|msalma b credit)
$os (رجعها|رجعهم|رجعهم لي|ردها|ردهم|حطها|خليها|ديرها|حطهم|خليهم|ديرهم|remets la|remets les|mets la|mets les|rodhom|rja3hom) (مسلمة بالدين|مسلمين بالدين|مسلمة كريدي|بالدين|دين|كلهم دين|كريدي|كلهم كريدي|livree a credit|livrees a credit|en credit|a credit|kridi)
(رجع|رد|raja3|remets|recupere|ارجع|نرجع) $os (الملغاة|الملغية|اللي لغيتها|اللي تلغات|لي لغيتها|ملغاة|المرفوضة|اللي رفضتها|annulee|que j ai annulee|refusee) (مسلمة بالدين|بالدين|كريدي|دين|مسلمة كريدي|livree a credit|a credit|en credit)
(لغيت|لغينا|ألغيت|ألغينا|رفضت|j ai annule|on a annule|j avais annule|lghit) $os (بالغلط|غلط|بالخطأ|وهي مسلمة|والزبون داها|par erreur|alors qu elle est livree|alors que le client l a prise) [(رجعها مسلمة بالدين|رجعهم دين|رجعها دين|ردها كريدي|حطها مسلمة كريدي|رجعها|remets la livree a credit|remets la en credit)]
$os (تلغات|ملغاة|لغيتها|ألغيتها|لغيناها|رفضتها|annulee|a ete annulee) (بالغلط|بالخطأ|غلط|par erreur) [(رجعها مسلمة بالدين|رجعها دين|ردها كريدي|رجعها|remets la livree a credit|remets la)]
(الغي الإلغاء تاع|ألغي إلغاء|الغ إلغاء|ألغِ إلغاء|تراجع عن إلغاء|نحي الإلغاء تاع|رجع عن إلغاء|annule l annulation de|retire l annulation de|enleve l annulation de) $os
(سلمت|سلمنا|عطيت|سلمتهم) $os و (خلصتهم|خلصتها|درتها مدفوعة|درتهم مدفوعين|حطيتهم خالصين|سجلتها مدفوعة|سجلتهم مدفوعين) (بالغلط|وما قبضتش|وأنا ما قبضتش الدراهم|والزبون ما خلصش|ولم أستلم الدفع|بصح ما قبضتش) [(رجعهم دين|رجعها دين|رجعهم بالدين)]
$os (درتهم|درتها|حطيتها|حطيتهم|سجلتهم|سجلتها|je les ai mises|je l ai mise) (مدفوعين|مدفوعة|خالصين|خالصة|payees|payee) (وأنا ما قبضتش|وما قبضتش الدراهم|بالغلط|ولم أستلم الدفع|والزبون ما عطانيش الدراهم|mais j ai rien recu|par erreur)
(ما قبضتش|ما استلمتش|لم أستلم|لم أقبض|ما شديتش|ما قبضناش|j ai pas recu|je n ai pas recu|on n a pas recu|j ai pas encaisse|ma9badtch) (الدراهم تاع|ثمن|دراهم|الدفع تاع|المال تاع|حق|l argent de|le paiement de) $os [(رجعها دين|رجعهم دين|ردهم كريدي|رجعهم بالدين|remets les en credit|remets la en credit)]
$os (ما قبضتش دراهمها|ما قبضناش دراهمهم|ما دخلوش دراهمها|ما جاوش دراهمها|ما قبضتش عليهم والو|l argent n est pas rentre|on n a rien encaisse|j ai rien recu dessus)
(رجع|رد|remets) $o (مسلمة بالدين|دين|بالدين|livree a credit|en credit) (ب|بسعر|والسعر|a|au prix de) A
(حول|غير|بدل|غير حالة|انقل|passe|change) $os من (ملغاة|ملغية|مدفوعة|خالصة|مرفوضة|annulee|payee) (الى|إلى|ل|a) (مسلمة|مسلمة بالدين|دين|كريدي|غير مدفوعة|livree a credit|non payee)
(اجعل|خلي|سجل|دير|حط|mets) $os (مسلمة|مسلمين|livree) (ولم تدفع بعد|ولم تدفع|وما خلصتش|وغير مدفوعة|بلا خلاص|وما تخلصتش|mais pas payee|non payee)
$os (خداها|خذاها|داها|رفدها|أخذها) (الزبون|مولاها|من الصندوق|هو|le client) (بالدين|كريدي|بالكريدي|a credit|en credit)
$os (بالدين|كريدي|a credit) (ماشي مدفوعة|ماشي مدفوعين|ماشي خالصة|pas payee|pas payees)
(حط|دير|خلي|mets|met|dir|7ot) $os (كريدي|دين|بالدين|en credit|credit|a credit)
(الدفعة|الدفع|الخلاص|le paiement|paiement|le versement) (تاع|على|ل|de|sur|du) $o (غالطة|غالط|غلط|خطأ|ماشي صحيح|est faux|est une erreur|errone|n est pas bon)
$os (مازال ما خلصش|مازالت دين|رجعها دين|رجعها كريدي|ردها كريدي|remet la en credit|remets la en credit|reste en credit|pas encore reglee|ماشي خالصة|ماشي مدفوعة)
(رجع|رجّع|رد|ردها|حط|دير|حول|remet|remets|met|mets|mettre|passe|redha|raja3) $os (دين|كريدي|دينا|غير مدفوعة|ماشي مدفوعة|en credit|credit|en dette|non payee|impayee|a credit|comme credit|kridi|deyn|غير خالصة|en non paye) $why
$os (ما خلصتش|ما تخلصتش|لم تدفع|ما دفعش الزبون|ما خلصهاش|مازالت ما خلصتش|n est pas payee|pas payee|non payee|pas encore payee|le client n a pas paye|makhelsetch|راهي دين|مسجلة مدفوعة بالخطأ|je l ai mise payee par erreur|j ai fait paye par erreur|c est un credit)
(ألغي|الغي|نحي|احذف|annule|annuler|supprime|retire|enleve) (الدفعة|دفعة|الدفع|الخلاص|le paiement|paiement|le versement|payement) (تاع|على|في|de|sur|du|pour|ل) $o $why
(غلطت|بالخطأ|erreur|erreur de frappe|je me suis trompe) (في دفع|في خلاص|درت مدفوعة|sur le paiement de|j ai fait paye|j ai mis paye|سجلت مدفوعة) $o
(الزبون|le client) (ما خلصش|ما دفعش|لم يدفع|n a pas paye|n a pas encore paye|makhelsech) $o`,
 o_price:`$o (نقصها|زيدها|نقصلها|زيدلها|نقص|زيد|baisse la|augmente la|enleve lui|na9esha) [(de|بـ|من السعر)] (A|P)
$o (fais la|fait la|ديرها|حطها|خليها|laisse la|mets la|احسبها) (a|بـ|ب) (A|Q دج|Q da|Q)
$fix (سعر|سومة|ثمن|السعر|سعر الطلبية|le prix|prix|le prix de|le montant|montant|souma|le prix de la commande) [$to] $o [(إلى|الى|ل|a|à|au|=|يولي|ولات|l)] [(A|Q)]
$os [(ب|بـ|a|à|=)] (A|سعرها A|ثمنها A|prix A|son prix A|يولي سعرها A|سعرها يولي A)
(نقص|زيد|انقص|حط|remise|une remise|reduction|baisse|augmente|ajoute|enleve|diminue|تخفيض|خصم|روميز|na9es|zid|fais une remise) (A|P|Q) (من|في|على|ل|sur|de|a|pour|du prix de|من سعر|في سعر|3la) $o
(remise|تخفيض|خصم|روميز|reduction) (في|على|ل|sur|pour|de|3la) $o [(A|P)]
$o (نقصلها|زيدلها|ديرلها روميز|remise de|نقص منها|زيد عليها) (A|P)`,
 o_length:`$o (حطها|ديرها|خليها|ردها|بدلها|غيرها|زيدها|نقصها|mets la|fais la|laisse la|c est|passe la) [(a|à|بـ|على|في|لـ)] L [(فقط|برك|seulement)]
$fix (طول|الطول|متراج|المتراج|الأمتار|أمتار|mettrage|le mettrage|metrage|le metrage|la longueur|longueur|les metres|le metre|mitraj|metraj|القياس) [$to] $o [(إلى|الى|ل|a|à|au|=|يولي|ولات|l)] [(L|L|Q)]
$o (طولها|متراجها|فيها|ولات|قياسها|son metrage|fait|c est|metrage|longueur|est de) L
$put $o (L|في L|على L|a L)
(زيد|نقص|ajoute|enleve|retire|zid|na9es) L (في|من|ل|a|de|sur|l) $o
(الطول|metrage|المتراج|le metrage) (الحقيقي|الصحيح|reel|exact|vrai) [$to] $o L
$o L (ماشي|pas|بلاصة|au lieu de) L
$fix (الطول|المتراج|mettrage|le metrage|metrage)`,
 o_copies:`$fix (عدد النسخ|النسخ|نسخ|الكمية|عدد|nombre de copies|les copies|la quantite|quantite|copies|kmiya) [$to] $o [(إلى|ل|a|à|=)] Q
$o (Q نسخة|Q نسخ|Q copies|Q fois|Q مرات|Q exemplaires|نسخها Q)
(دير|حط|met|mets|fais|dir) Q (نسخة|نسخ|copies|copie|exemplaires|مرات) (في|ل|من|pour|de|a) $o
(زيد|ajoute) Q (نسخ|copies|نسخة) (في|ل|a|pour) $o`,
 o_service:`$fix (le service|service|la chaine|الخدمة|خدمة|النوع|نوع|type) (de|du|تاع|ل|لـ|pour) $o
$put $os (إلى|الى|ل|في|vers|en|a|à|au|a la chaine|dans la chaine|a la machine|لخدمة|إلى خدمة|dans|على) $srv [(الزبون غلط|الزبون بعثها|en cas d erreur|le client s est trompe|erreur du client|غلط الزبون|commande envoyee en|بلاصة $srv|au lieu de $srv|pas $srv|ماشي $srv)]
$fix (خدمة|نوع|الخدمة|الشين|لاشين|le service|service|le type|la chaine|type|نوع الطباعة|الصنف) [$to] $o [(إلى|ل|a|à|en|vers)] $srv
$o (ماشي $srv|غلط لازم $srv|هي $srv|راهي $srv ماشي $srv|c est du $srv|est en $srv|c est du $srv pas $srv|doit etre en $srv|lazem $srv|تاع $srv|لازم تكون $srv|est $srv pas $srv)
(الزبون|le client) (غلط|بعث|s est trompe|a envoye|ghlet) (في الخدمة|$o في $srv|de service|la commande $o en $srv|dans le service) (حولها|هي $srv|passe la en $srv|met la en $srv|بدلها) [$srv]
(حول|passe|transfere|bascule|نقل) $os (من $srv إلى $srv|de $srv a $srv|de $srv vers $srv|men $srv l $srv)
(من $srv إلى $srv|de $srv a $srv) $os`,
 // ---------- Clients et prix ----------
 c_pay:`$cl (خلص|دفع|سلك|a paye|a regle|a solde|khelles) (كل ما عليه|كل واش عليه|لي عليه كامل|كلش|كامل|tout|tout ce qu il doit|tout son credit|دينه كامل)
$cl (خلص|دفع|دفعلي|عطاني|سلك|رجع|خلصني|a paye|a regle|a verse|a donne|paye|khales|dfa3|3tani|جاب|مد) (A|Q|A من الدين|A sur son credit|كلش|كامل|tout|دينه|الدين كامل|tout son credit|toute sa dette|الكريدي|الدين)
(سجل|زيد|دير|enregistre|encaisse|ajoute|note|sajel) (دفعة|خلاص|دفع|un paiement|paiement|versement|un versement) [(A|بـ A|de A)] (من|ل|عند|de|du|pour|men) $cl [A]
(استلمت|قبضت|دخل|j ai recu|recu|j ai encaisse|9bat) A (من|de|du|men) $cl
(الزبون|le client) $cl (خلص الدين|a solde|خلص كلش|سدد)
(سدد|تسديد|regle|regler|solder|paye) (دين|كريدي|le credit|la dette|credit) [$to] $cl [A]`,
 c_price:`(سعر|prix|تاريف|tarif|سومة) (خاص|special|spécial|speciale|مميز|وحدو) (ل|لـ|pour|a|à|تاع|l) $cl [(A|Q)] [(في|ل|pour|en) $srv]
(دير|حط|اعطي|met|mets|fais|donne|applique|dir) (ل|لـ|a|pour|l) $cl (سعر|prix|المتر|le metre|متر) (A|Q) [$srv]
(المتر|le metre|سعر المتر|prix du metre) (ل|لـ|pour|a|de) $cl (A|Q) [$srv]
(دير|حط|خلي|met|mets|fais|fixe) (المتر|سعر المتر|le metre|le prix du metre|prix) $toC (A|Q|ب A|بـ Q|a A)
$cl (نحسبلو|يخلص|نديرلو|ياخذ المتر|on lui fait|paye le metre|a|المتر عندو) (المتر بـ|المتر|le metre a|) (A|Q)
(نحي|احذف|الغي|supprime|annule|retire) (السعر الخاص|سعر خاص|le prix special|son prix special|prix special) (ل|تاع|de|pour|a) $cl`,
 m_price:`$fix (سعر المتر|سعر|le prix du metre|prix du metre|le tarif|prix metre|سومة المتر|السعر العام) [(في|تاع|ل|de|du|pour)] $srv [(إلى|ل|a|à|=)] (A|Q)
(سعر المتر|prix du metre|le metre|المتر) [$srv] (يولي|ولى|passe a|devient|a|=|راه) (A|Q) [(لكل الزبائن|pour tous|للجميع)]
(زيد|ارفع|نقص|هبط|augmente|baisse|monte|zid) (سعر المتر|سعر|le prix du metre|le prix|prix) [(تاع|في|de|du)] $srv (A|P|ب A|de A|de P)
$srv (المتر|سعر المتر|سعره|le metre) (A|يولي A|passe a A)`,
 // ---------- Ouvriers ----------
 w_adv:`$wk (طلب|حاب|خذا|دا|سلف|a pris|veut|demande) (تسبيق|أفونس|لافونس|avance|une avance|) A
(عطيت|مديت|سلفت|نعطي) $toW A [(تسبيق|من الشهرية|avance|سلفة)]
$give (تسبيق|تسبقة|سلفة|avance|une avance|l avance|un avance|acompte|tesbi9|سلف|تسبيقة|tesbi9a) [(A|بـ A|de A|Q)] $toW [A]
$give $toW (تسبيق|سلفة|avance|une avance|acompte|تسبقة) [(A|بـ A|de A|Q)]
(تسبيق|سلفة|avance|tesbi9|تسبقة|acompte) (A|Q) $toW
(تسبيق|سلفة|avance|تسبقة|avance pour) $toW (A|Q|)
$wk (أخذ|خذا|دا|قبض|طلب|ياخذ|a pris|prend|a recu|dda|khda|يحب|veut|بغى) (A|تسبيق|سلفة|avance|une avance|avance de A|تسبيق A|Q)
(عطيت|مديت|j ai donne|3tit|سلفت) (A|Q|A تسبيق) $toW`,
 w_advx:`$del (تسبيق|التسبيق|سلفة|تسبقة|السلفة|avance|l avance|une avance|la avance|tesbi9|تسبيقة|les avances) $toW [(A|Q)] $why
$wk (ما أخذش|ما خذاش|ما داش|لم يأخذ|n a pas pris|n a pas eu|makhdach|ما قبضش) (التسبيق|تسبيق|السلفة|l avance|d avance|A)
(التسبيق|تسبيق|السلفة|l avance|avance) $toW (غلط|بالخطأ|خطأ|est une erreur|par erreur|a annuler|erreur|لازم يتنحى|سجلتو غلط)
(رجع|recupere|رد) (التسبيق|تسبيق|l avance|السلفة) (من|de|تاع) $wk
$del [(آخر|la derniere|le dernier)] (تسبيق|avance|سلفة)`,
 w_bad:`$give (عقوبة|عقوبه|سانكسيون|إنذار|sanction|penalite) $toW [(وديرلو|و ديرلو|وزيدلو|بـ|de|و)] (U|T|ساعة) [(و ملاحظة|وملاحظة|السبب|لأنه|motif|raison)] [(خروج بدون إخبار المدير|خرج بلا إذن|تأخر|يدخن|ما سمعش الكلام|est sorti sans prevenir|retard|كثرة التلفون|غياب|خسر السلعة)]
$give $toW (عقوبة|سانكسيون|إنذار|sanction) [(U|T|ساعة)] [(و ملاحظة|السبب|motif)] [(خروج بدون إخبار المدير|خرج بلا إذن|تأخر|يدخن|sorti sans prevenir)]
$give (ملاحظة|إنذار|انذار|شكوى|عقوبة|توبيخ|reclamation|recalamtion|une reclamation|avertissement|un avertissement|sanction|penalite|un blame|reclamasion|une remarque|غرامة|خصم|plainte) (على|ل|لـ|pour|a|à|contre|3la) $wk [(U|T|ساعة|une heure|moins d une heure|moins de un heure|نقص ساعة|moins une heure|une heure en moins)]
(نقص|انقص|نقصلو|احسم|اخصم|خصم|طيح|enleve|retire|deduis|deduire|moins|na9es|نحي|حيد) [(U|ساعة|une heure|T)] (ل|من|على|a|de) $wk [(ساعة|U|une heure)]
(نقص|انقص|احسم|اخصم|خصم|طيح|enleve|retire|deduis|deduire|moins|na9es|نحي|حيد) (U|ساعة|T|une heure|un heure|نص ساعة|ساعة واحدة) (من|على|ل|a|à|de|pour|l) $wk
$wk (نقصلو|انقص له|moins|enleve lui|retire lui|نحيلو) (U|ساعة|T|une heure|un heure)
$wk (كثرة التوقف|يتوقف بزاف|يدخن|خرج بلا إذن|خرج بلا ما يقول|ما يسمعش|تشاجر|مهمل|يهدر في التلفون|fume|est sorti sans permission|telephone trop|ne respecte pas|s est dispute|a mal travaille|insulte|خسر|كسر|غلط بزاف|تقصير)
(سجل|دير|note|mets) (على|ل|pour|a) $wk (إنذار|ملاحظة|avertissement|reclamation|remarque|عقوبة) [(التدخين|كثرة الهاتف|absence|retard|تأخر|خروج بلا إذن|telephone)]
(réclamation|reclamation|شكوى|ملاحظة|إنذار|avertissement) $wk [(U|T|ساعة|une heure)]`,
 w_gift:`$give (مكافأة|بريم|بونيس|هدية|prime|bonus) $toW [(U|T|ساعة)] (تنظيم|منضبط|منظم|نظيف|خدم مليح|ساعد زملاءه|انضباط|discipline|propre|a bien travaille|bon travail|نظافة|مليح) [(في الورشة|في الخدمة|a l atelier|في العمل)]
$give $toW (مكافأة|بريم|بونيس|prime|bonus) [(U|T|ساعة)] (منضبط|منظم|تنظيم|خدم مليح|يخدم مليح|discipline|انضباط|لأنه خدم مليح) [(في الورشة|في الخدمة|a l atelier)]
(offre|offrir|offre lui|اهدي|هدي|كافئ|recompense|gratifie) [(U|T|ساعة|une heure|هدية|un cadeau|un bonus)] $toW [(U|T|ساعة|une heure)]
$give (هدية|مكافأة|مكافاة|بونوس|كادو|cadeau|cadeux|un cadeau|bonus|prime|une prime|recompense|un bonus|cado|jeza|جائزة) [(U|T|ساعة|une heure|un heure|d une heure|de une heure)] $toW
$give (U|T|ساعة|une heure|un heure|ساعة زيادة|une heure de plus|une heure cadeau|un heure cadeux|une heure bonus|ساعة هدية|ساعة مكافأة) $toW [(هدية|cadeau|bonus|مكافأة|en plus|زيادة|cadeux|en bonus)]
(هدية|مكافأة|cadeau|cadeux|bonus|prime|بونوس) [(U|T|ساعة|une heure)] $toW
$wk (يستاهل|يستحق|merite|خدم مليح|a bien travaille|yestahel|khdem mli7) (هدية|مكافأة|بونوس|ساعة|une heure|un bonus|une prime|cadeau|U)
(كافئ|كافي|recompense|recompenser|شكر) $wk [(بساعة|U|avec une heure|على خدمتو|T)]
(زيد|ajoute|zid) (U|T|ساعة|une heure) (ل|لـ|a|à|pour|l) $wk`,
 p_in:`$fix (ساعة|وقت|توقيت|l heure|heure|l heur|heur|les heures|) (دخول|الدخول|d entree|d entre|entree|entre|d arrivee|arrivee|dokhoul) [(تاع|ل|de|de la|du|pour|ta3)] $wk [(إلى|على|ل|a|à|=|l)] [(T|Q)] $day
$wk (دخل|دخلت|جا|بدا|وصل|est entre|a entre|entre|est arrive|a commence|est venu|dkhel|ja) (على|في|مع|a|à|vers|3la|الساعة|le matin a) (T|T|T|Q) $day [(ماشي T|pas T|البصمة غالطة|il a oublie de pointer|نسى يبصم|ما بصمش)]
(سجل|دير|زيد|حط|enregistre|ajoute|note|met|mets) (دخول|الدخول|بصمة دخول|entree|l entree|une entree|pointage d entree|heure d entree) $toW [(على|a|à)] (T|Q) $day
$wk (نسى|نسا|ما بصمش|oublie|a oublie de|n a pas) (يبصم|البصمة|pointer|pointe|بصمة) (الصباح|في الدخول|كي دخل|a l entree|le matin|الدخول) [(دخل على|دخل|a|est entre a)] [T] $day
(دخول|entree|heure d entree|ساعة دخول) $wk (T|Q) $day
$fix (ساعة الدخول|l heure d entree|l heure d entre|heur d entree|وقت الدخول)`,
 p_out:`$fix (ساعة|وقت|توقيت|l heure|heure|l heur|heur|les heures|) (خروج|الخروج|de sortie|sortie|de depart|depart|khoroudj) [(تاع|ل|de|de la|du|pour|ta3)] $wk [(إلى|على|ل|a|à|=|l)] [(T|Q)] $day
$wk (خرج|خرجت|راح|كمل|مشى|est sorti|a sortie|a sorti|sorti|est parti|a termine|a fini|khrej|ra7) (على|في|مع|a|à|vers|3la|الساعة) (T|T|T|Q) $day [(ماشي T|pas T|البصمة غالطة|il a oublie de pointer|نسى يبصم|ما بصمش)]
(سجل|دير|زيد|حط|enregistre|ajoute|note|met|mets) (خروج|الخروج|بصمة خروج|sortie|la sortie|une sortie|pointage de sortie|heure de sortie) $toW [(على|a|à)] (T|Q) $day
$wk (نسى|نسا|ما بصمش|oublie|a oublie de|n a pas) (يبصم|البصمة|pointer|pointe|بصمة) (كي خرج|في الخروج|العشية|a la sortie|le soir|en sortant|الخروج) [(خرج على|خرج|a|est sorti a)] [T] $day
(خروج|sortie|heure de sortie|ساعة خروج) $wk (T|Q) $day
$fix (ساعة الخروج|l heure de sortie|heur de sortie|heure de sortie|وقت الخروج)`,
 w_rate:`$fix (أجرة الساعة|سعر الساعة|ساعة|le taux horaire|taux horaire|le prix de l heure|prix de l heure|le tarif horaire|سومة الساعة|تسعيرة الساعة) [$to] $wk [(إلى|ل|a|à|=)] (A|Q)
$wk (الساعة بـ|الساعة ب|أجرة الساعة|l heure a|a A l heure|سعر ساعته|taux horaire|يخلص الساعة) (A|Q)
(زيد|ارفع|نقص|augmente|baisse|zid) (أجرة|سعر ساعة|أجرة الساعة|le salaire horaire|le taux|راتب|le salaire|salaire) [$to] $wk (A|P|بـ A|de A|de P|في الساعة A)
(الساعة|سعر الساعة|l heure) (تاع|de|على) $wk (تولي|ولات|يولي|راهي|devient|passe a|est a) A
(أجرة|salaire|راتب) $wk (تولي|يولي|devient|passe a|a) A (للساعة|في الساعة|par heure|de l heure|l heure)`,
 w_pay:`(je paie|je paye|on paye|نخلص|راني نخلص|غادي نخلص|j ai regle|je regle) $wk [(aujourd'hui|اليوم)] [(son mois|sa paie|son salaire|شهره|خلصتو|راتبه)]
(خلص|خلّص|ادفع|سلك|سدد|paye|payer|payez|regler|regle|verse|khales|solde) [(أجرة|راتب|خلصة|شهرية|le salaire|salaire|la paie|صالير|ل)] [$to] $wk $per
(خلص|ادفع|سجل|paye|payer|enregistre|دير) (أجرة|راتب|خلصة|شهرية|le salaire|salaire|la paie|le salaire de|paiement salaire|دفع أجرة) [$to] $wk $per [(كامل|A|en totalite)]
(paye|paie|regle|verse|خلص) $wk (pour janvier|pour novembre|pour octobre|le mois de novembre|pour ce mois|pour le mois passe|على شهر نوفمبر|على هذا الشهر|شهر نوفمبر)
$wk (خلصتو|دفعتلو أجرته|عطيتو خلصتو|je l ai paye|a recu son salaire|est paye|قبض راتبه|قبض خلصتو|khalestou) $per`,
 // ---------- Caisse ----------
 exp:`(شرينا|شريت|خلصت|دفعت|صرفت|achete|j ai achete|on a achete) (الغداء|المازوط|الكهرباء|الماء|الورق|النقل|قهوة|سكوتش|كارطون|repas|gasoil|papier|الأكل|حبر|فيلم) (بـ|ب|a|pour|) A
(سجل|زيد|دير|حط|قيد|enregistre|ajoute|note|mets|sajel|zid) (مصروف|مصاريف|خرجة|شراء|une depense|depense|un achat|achat|frais|masrouf) (A|Q) [(كهرباء|ماء|مازوت|غداء|غدا|تنقل|ورق|حبر|electricite|eau|gasoil|repas|transport|papier|nettoyage|تنظيف|صيانة|cafe|قهوة|internet|سكوتش|قطع غيار)]
(شريت|شرينا|خلصت|صرفت|دفعت|j ai achete|on a achete|j ai paye|j ai depense|chrit|sraft|khalast) (ورق|حبر|غداء|كهرباء|الماء|البنزين|مازوت|سكوتش|قهوة|قطع غيار|du papier|electricite|la facture|le repas|du gasoil|transport|internet|cafe|حاجة|des pieces|الكراء|le loyer) (بـ|ب|a|à|pour|b) (A|Q)
(مصروف|depense|achat|frais|خرج|masrouf) (A|Q) (كهرباء|غداء|تنقل|repas|transport|electricite|نظافة|cafe|قهوة|بنزين|gasoil|ماء|eau|صيانة|maintenance|شراء)
(خرج|طلع|sors|sortir|خذيت|j ai pris) A (من الصندوق|de la caisse|من الكاسة|men la caisse) (على|باش نشري|pour acheter|pour|تاع) (غداء|ورق|كهرباء|repas|du papier|transport|gasoil)`,
 expx:`$del (المصروف|مصروف|مصاريف|la depense|depense|une depense|l achat|achat|masrouf|الشراء) [(تاع|de|du|بتاع)] [(A|Q|الكهرباء|الغداء|repas|electricite|transport|القهوة)] $why
(المصروف|مصروف|la depense|depense|l achat) [(A|تاع A|de A)] (غلط|خطأ|بالخطأ|est une erreur|par erreur|سجلتو غلط|erreur|ماشي صحيح)
$fix (المصروف|مصروف|la depense|depense)
(غلطت في|je me suis trompe sur) (مصروف|المصروف|la depense|une depense) [A]`,
 cash_move:`(حول|حوّل|انقل|نقل|ودي|دي|transfere|transferer|deplace|passe|met|mets|حط|7awel|دخل) (A|Q) (من|de|du|men) (الصندوق|الكاسة|الخزنة|الخزنة 1|la caisse|caisse|coffre|coffre 1|coffre 2|الخزنة 2|الكونتوار|sandou9) (إلى|ل|للخزنة|vers|au|a|dans|l|في) (الخزنة|الخزنة 1|الخزنة 2|الصندوق|coffre|coffre 1|coffre 2|la caisse|le coffre)
(اسحب|سحب|خرج|retire|retrait|sors|sortir|prends|سحبت|j ai pris|خذيت|je prends) (A|Q) (من|de|du|men) (الصندوق|الخزنة|الكاسة|la caisse|coffre|le coffre|الخزنة 1|coffre 1|الخزنة 2|coffre 2) [(ليا|لي أنا|pour moi|شخصي)]
(ادخل|أدخل|زيد|حط|إيداع|ايداع|depot|depose|deposer|ajoute|met|mets|دخل|versement) (A|Q) (في|ل|dans|a|au|f) (الصندوق|الخزنة|الكاسة|la caisse|coffre|le coffre|الخزنة 1|coffre 1|الخزنة 2|coffre 2)
(تحويل|transfert|virement) (A|Q) (إلى الخزنة|من الصندوق إلى الخزنة|vers le coffre|de la caisse au coffre|vers coffre 1|للخزنة)`,
 issue:`$o (a|فيها|عندها|avec) (une tache|des taches|une rayure|un trou|بقعة|بقع|خدش|ثقب|des traits|خطوط|un decalage|لون ناقص|une couleur qui manque)
$o (تخسرت|خسرت|فسدت|abimee|dechiree|ratee|تقطعت|محروقة|brulee) [(في الطباعة|a l impression|في الضغط|a la presse)]
(سجل|دير|زيد|enregistre|signale|signaler|ajoute|note|declare) (مشكلة|مشكل|عيب|عطب|خطأ|un probleme|probleme|un defaut|une erreur|mochkil) (في|على|ل|sur|dans|pour|f) $o [(الألوان غالطة|الطباعة مبقعة|mal imprimee|couleurs|deja|التصوير ناقص|manque un fichier)]
$o (فيها مشكلة|فيها مشكل|فيها عيب|خسرت|تبهدلت|ناقصة|a un probleme|a un defaut|est abimee|est mal imprimee|fiha mochkil|الألوان غالطة|طبعها ماشي مليح|مبقعة|couleurs fausses|il manque)
(مشكلة|مشكل|probleme|defaut|عيب) (في|sur|dans|على|f) $o`,
 // ---------- Messages ----------
 msg_debt:`$send $msg $toC (يقول له|قله|قل له|نقولو|يقولو|باش|dis lui|pour lui dire|وقله) (يخلص|باش يخلص|خلص|يسلك|يدفع|de payer|de regler) (الكريدي|كريدي|الدين|دينه|لي عليه|son credit|sa dette|la dette) [(تاعو|نتاعو|تاعه)]
(قول|قل|خبر|dis|gol|goul|demande) $toC (يخلص|يخلصنا|يجي يخلص|يدفع|يسلك|de payer|de regler|y khalas|ykhalas|yekhlas|de venir payer) [(الدين|دينه|son credit|sa dette|لي عليه)]
$send $msg [$to] [$cl] (على|بخصوص|عن|تاع|pour|sur|de|concernant|3la) ($dbt|دينه|دينو|الدين تاعو|son credit|sa dette|le credit|les credits|la dette|الخلاص|le paiement|الدراهم)
$send $msg (تذكير|rappel|de rappel|relance) [(بالدين|du credit|pour le credit|de paiement|de credit)] $toC
(ذكر|ذكّر|فكر|فكّر|rappelle|rappeler|relance|relancer|fakker|feker) $cl [(بالدين|بالكريدي|دينه|son credit|sa dette|de payer|يخلص|bach ykhales|le credit)]
$send $toC (رسالة|message|msg|ميساج) (الدين|بالدين|credit|du credit|تذكير|باش يخلص|pour payer|rappel)
$send $msg (ل|لـ|a|à|aux|l) (كل|جميع|tous|) (الزبائن|الناس|clients|les clients|أصحاب الديون|لي عليهم دين|لي عليهم الكريدي|لي ما خلصوش|qui ont un credit|qui doivent|qui n ont pas paye|المدينين) [(بالدين|pour le credit|pour les credits)]
$send $msg (a la client|au client|a la cliente|للزبون|لالزبون|لزبون) (pour le credit|على الدين|بالدين|pour son credit|de credit|الدين)
$send $msg (credit|الدين|كريدي) [$to] $o`,
 msg_length:`$send $msg $toC (يقول له|قله|قل له|نقولو|dis lui|pour lui dire|باش نقولو) (غيرنا|بدلنا|عدلنا|تبدل|غيرنالو|on a change|on a modifie) [في] (الميتراج|المتراج|الطول|القياس|le metrage|la longueur) [(تاع|de|ta3)] [(لا كوموند|الطلبية|الكوموند|sa commande|كوموندتو|la commande)] [تاعك] [(من L الى L|de L a L|الى L)] [(و السعر الجديد هذا هو|والسعر الجديد|et le nouveau prix|و السعر تبدل|avec le nouveau prix)]
$send $msg $toC (السعر الجديد|le nouveau prix|بالمتراج الجديد|المتراج الجديد|le nouveau metrage)
$send [$msg] (au client|a la cliente|للزبون|لمولاها) (de|تاع|du) $o (avec le nouveau metrage|avec le nouveau prix|du changement de metrage|que le metrage a change|بالمتراج الجديد|بالسعر الجديد|بلي المتراج تبدل)
$send $msg [(ل|لـ|a|à|au|a la|pour la|pour le|للزبون|لزبون|لمول)] [(الزبون|client|cliente|le client|صاحب|$cl|مول)] (de|على|بـ|بخصوص|pour|sur|عن|تاع) (تغيير الطول|تغيير المتراج|تعديل المتراج|الطول الجديد|المتراج الجديد|تعديل الأمتار|modification de mettrage|la modification du metrage|modfication de mettrage|changement de metrage|le nouveau metrage|nouveau prix|السعر الجديد|تغيير السعر|le changement de prix|modification du prix) [$to] [$o]
$send $msg (للزبون|لمول|لصاحب|au client de|au client|a la client|لزبون) $o (بلي|que|باش|pour) (المتراج تبدل|تبدل الطول|السعر تبدل|le metrage a change|le prix a change|تغير الطول|الطول زاد|تغير السعر)
(أخبر|خبر|قول ل|قل ل|علم|informe|informer|previens|prevenir|dis a|khabar|goul l) (الزبون|$cl|le client|مول|client|صاحب) [$o] (بالمتراج الجديد|بتغيير الطول|بالسعر الجديد|du nouveau metrage|du nouveau prix|بلي تبدل المتراج|du changement de metrage|que le metrage a change|que le prix a change|بتغيير السعر)`,
 msg_ready:`$send [$msg] (au client|a la cliente|للزبون|لمولاها|au proprietaire) (de|تاع|du) $o (qu elle est prete|que c est pret|que sa commande est prete|elle est prete|pour lui dire que c est pret|راهي واجدة|بلي واجدة|راهي جاهزة)
(dis|previens|informe|appelle|قول|قل|خبر|بلغ) [(au|le|a la)] (client|الزبون|للزبون|مولاها) [(de|تاع)] [$o] (qu elle est prete|que c est pret|que sa commande est prete|بلي واجدة|راهي واجدة)
$send $msg [$to] [(الزبون|$cl|le client|الزبائن|les clients|مول)] [$o] (طلبيتو واجدة|طلبيتك جاهزة|بلي واجدة|بلي طلبيتو جاهزة|الطلبية واجدة|que sa commande est prete|sa commande est prete|commande prete|que c est pret|يجي ياخذها|de venir recuperer|pour venir recuperer|باش يجي يديها)
(أخبر|خبر|عيط|علم|قول ل|informe|previens|prevenir|dis a|khabar) (الزبون|$cl|le client|مول|الزبائن|les clients|صاحب) [$o] (طلبيتو واجدة|بلي واجدة|بلي طلبيته جاهزة|que sa commande est prete|que c est pret|الطلبية جاهزة|يجي ياخذها|de venir)
$send $msg (لكل|لجميع|aux|a tous les|ل) (الزبائن|clients|الناس|أصحاب) (الطلبيات الجاهزة|لي طلبيتهم واجدة|dont la commande est prete|commandes pretes|لي واجدين|طلبيات جاهزة)`,
 msg_free:`(اكتب|ابعث|قول|راسل|ecris|envoie|dis|demande|ktebli|goul) $toC (de|باش|que|بلي|أن) (rappeler|m appeler|rappeler|passer|venir|يعيط|يجي|يمر|يتصل|repondre|يرد علي|changer le fichier|يبدل الملف)
$send [$msg] $toC (قلو|قل له|بلي|باللي|أن|انه|que|dis lui|dis lui que|pour dire|pour lui dire que|goulo|فيها|نقولو) (الورشة مغلقة غدوة|نهار الجمعة رانا حابسين|يبعث الملف|l atelier est ferme demain|d envoyer le fichier|يعيطلي|de m appeler|الملف ناقص|le fichier n est pas bon|غدا يكون واجد|demain ce sera pret|شكرا على ثقتك|merci|نستناوك|سيتصل بك المصمم)
$send $msg (ل|a|à|لـ|l) (كل الزبائن|جميع الزبائن|tous les clients|les clients) (الورشة مغلقة|عيد مبارك|bonne annee|l atelier est ferme|عيدكم مبارك|on est ferme)
$send $msg $toC
(قل|قول|قولي|dis|dire|goul|informe|بلغ) $toC [(أن|بلي|que|باش)] (يعيطلي|يتصل بي|يكلمني|de m appeler|qu il m appelle|يجي للورشة|de passer a l atelier|يبعث الصورة|d envoyer la photo|نستناوه|يستنى شوية|d attendre)
(كلم|اكتب|راسل|ecris|contacte|repond|رد على|ktebli) [$to] $cl
$send $msg [(للزبون|au client|a un client)]`,
 // ---------- Discussion ----------
 hello:`(السلام عليكم|سلام|صباح الخير|صباح النور|مساء الخير|مساء النور|أهلا|مرحبا|bonjour|salut|bonsoir|coucou|slm|salam|hello|hi|cc|bjr|saha|صح|azul|صباحو|labas|لاباس|كيف حالك|ca va|كيراك|wach rak|واش راك) [(خويا|صديقي|debieb|يا مساعد|mon ami|ai)]`,
 thanks:`(شكرا|شكراً|صحيت|بارك الله فيك|يعطيك الصحة|merci|merci beaucoup|sahit|saha|ya3tik saha|bravo|مليح|ممتاز|برافو|top|parfait|super|tres bien|رائع|جيد جدا|c est bon|nickel) [(خويا|bien|يا بطل|beaucoup)]`,
 help:`(واش تقدر|ماذا تستطيع|واش تعرف|كيف تعمل|ساعدني|مساعدة|aide|aide moi|help|que peux tu faire|que sais tu faire|comment ca marche|quelles sont tes fonctions|tu peux faire quoi|wach t9der dir|كيفاش نخدم بيك|wach ta3ref) [(تدير|تفعل|faire|تعمل)]
(من أنت|شكون نتا|qui es tu|t es qui|chkoun nta|واش هو اسمك|ton nom|c est quoi ton nom|واش نقدر نسالك|quelles questions|أمثلة|exemples|donne moi des exemples)`,
 yes:`(نعم|أكد|اكد|ايه|إيه|واه|أيوا|موافق|تمام دير|oui|ok|okay|confirme|confirmer|valide|vas y|d accord|yes|wah|ih|akid|c est bon confirme|دير|ديرها|أكيد|نفذ|execute|انطلق|fais le) [(دير|vas y|confirme|العملية|l operation)]`,
 no:`(لا|لالا|ماشي هذا|ماشي هكذا|غلط|خطأ|ليس هذا|non|pas ca|ce n est pas ca|c est faux|faux|annule|laisse tomber|خلاص بطل|انسى|oublie|ماشي هذا لي قلت|no|nn|lala|makach)`,
 other:`(شكون|من|qui|chkoun) (ربح|يلعب|gagne|a gagne|joue|rba7) (المقابلة|الماتش|المباراة|الكأس|le match|la coupe|lmatch)
(ما هي|quelle est|c est quoi|واش هي|واش هو) (عاصمة|la capitale|رئيس|الحل|la solution|السورة|الفيلم|le film|la chanson) [(الجزائر|فرنسا|de l algerie|du monde)]
(شحال الساعة|quelle heure est il|كم الساعة الآن|la meteo|الطقس|واش راح تكون الجو|meteo demain|temperature)
(احكيلي نكتة|raconte une blague|شكون ربح الماتش|qui a gagne le match|نتيجة المباراة|score du match|وين نسافر|recette de cuisine|كيفاش نطيب|chante|غني)
(اكتب لي قصيدة|ecris un poeme|traduis|ترجم لي|شكون رئيس الجزائر|qui est le president|عاصمة فرنسا|capitale de la france|سعر الدولار|prix de l euro|سعر الأورو|cours du dollar)
(افتح يوتيوب|ouvre youtube|شغل الموسيقى|mets de la musique|اتصل بي|appelle moi|ارسم لي|dessine|صمم لي لوغو|fais moi un logo|أنشئ طلبية جديدة|cree une commande|crée une nouvelle commande|ajoute un client|أضف زبون جديد|دير زبون جديد|ajoute un employe|زيد عامل جديد|supprime un employe|غير كلمة السر|change le mot de passe|اطرد)`,
};
