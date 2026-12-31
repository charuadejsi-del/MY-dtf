// Remise « livrée, à crédit » : phrases jamais vues à l'entraînement, et leurs voisines qu'il ne faut pas confondre.
export const EXAM6=`
o_unpay | الطلبية 312 لغيتها ومن بعد عرفت بلي الزبون داها، رجعها مسلمة بالدين
o_unpay | نحب نرجع 312 تكون مسلمة بصح بالكريدي
o_unpay | رجعلي الطلبية رقم 312 مسلَّمة بالدين
o_unpay | أعد الطلبية 312 الملغاة كمسلمة بالدين
o_unpay | 312 راهي ملغية بالغلط ردها دين على الزبون
o_unpay | remets la commande 312 comme livrée à crédit
o_unpay | j'ai annulé la 312 par erreur, remets la livrée en crédit
o_unpay | annule l'annulation de la commande 312
o_unpay | ألغِ إلغاء الطلبية 312
o_unpay | أخطأت وسلمت الطلبيات 310 311 312 وقمت بالدفع وأنا لم أستلم المال، أرجعهم بالدين
o_unpay | الطلبيات 310 و 311 و 312 رجعهم كلهم دين
o_unpay | 310 311 312 حطيتهم مدفوعين وأنا ما شفت حتى دينار
o_unpay | ما قبضتش دراهم 310 و 311، رجعهم بالدين
o_unpay | les commandes 310 et 311 je n'ai pas reçu l'argent remets les à crédit
o_unpay | je me suis trompé j'ai marqué 310 311 payées, le client n'a rien donné
o_unpay | 312 rodha kridi, makhelesch
o_unpay | رجع 312 مسلمة بالدين بـ 2500 دج
o_unpay | خلي 310 دين الزبون مازال ما خلصهاش
s_cancel | ألغ الطلبية 312 الزبون لا يريدها
s_cancel | لغي 312 سجلتها بالغلط
s_cancel | annule la 312 c'est une erreur
s_cancel | بطلي 312 و 313
s_delete | امسح 312 من البرنامج نهائيا لغيتها بالغلط
s_delivered | 312 رجعها مسلمة
s_delivered | حط 312 و 313 مسلمين
s_delivered | la 312 mets la livrée
s_undeliver | 312 ما داهاش الزبون رجعها جاهزة
s_undeliver | تراجع عن تسليم 312
o_pay | 312 خلصها كاش
o_pay | la 312 elle est payée maintenant
c_pay | Atlas Print خلص الدين تاعه كامل
debt | شحال دين Atlas Print
debts | شكون عندو كريدي
order | الطلبية 312 وين راهي
unpaid | الطلبيات المسلمة لي ما تخلصوش
orders | الطلبيات الملغاة
msg_debt | ذكر الزبون تاع 312 بالدين لي عليه
`.trim().split('\n').map(l=>{const [y,t]=l.split(' | ');return {y,t}});
