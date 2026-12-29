// Cinquième examen : la façon de parler du gérant au quotidien, ثمن الساعات compris. Écrit avant l'entraînement, passé une seule fois.
export const EXAM5=`hcost | شحال سعر كل الساعات هذو
hcost | قداش تكلفني اليد العاملة هذا الشهر
hcost | هذ الساعات كامل شحال تجيني بالدينار
hcost | combien me coutent les ouvriers aujourd'hui
hcost | شحال نخسر على الخدامين في النهار
hcost | c'est quoi le cout des heures de cette semaine
whcost | شحال سعر الساعات تاع هشام
whcost | هشام شحال كلفني اليوم
whcost | combien vaut la journée de farid
whcost | شحال تسوى خدمة لطفي البارح
whcost | بشحال نهار وليد
thours | شحال خدمو العمال من ساعة اليوم
whours | فريد شحال دار سوايع اليوم
present | شكون راه في الخدمة درك
present | واش من خدام جا اليوم
absent | شكون ما جاش اليوم من الخدامين
wday | هشام راه هنا ولا راح
wday | على شحال بدا فريد الصباح
wday | l'heure de départ de lotfi hier soir
wsalary | شحال لازم نعطي لهشام الشهر هذا
wsalary | الصالير تاع فريد شحال
wsalary | فريد شحال باقيلو عندي
salaries | شحال لازم نخلص الخدامين كامل
salaries | قداش يخرجو الشهريات هذا الشهر
debt | أطلس شحال يسالني
debt | شحال باقي لي عند نادية
debts | شحال من دراهم عندي عند الناس
debts | شكون الكليان لي ما خلصونيش
unpaid | واش هي لي كوموند لي ما تخلصوش
order | 214 وقتاش توجد
order | وين راها الكوموند 214
order | واش كملت 214
orders | شحال باقي من كوموند ما خرجتش
orders | واش عندنا خدمة للطباعة
newo | شحال دخلتلنا من كوموند هذا الأسبوع
newo | cb de commandes reçues aujourd'hui
corders | واش طلب أطلس هذا الشهر
late | كاش طلبية تعطلت
cash | شحال راه في لاكيس
cash | combien de cash on a
moves | وين راحو الدراهم هذا الشهر
moves | شحال صرفت هذا الأسبوع
suppliers | شحال نسالو للفورنيسور
yalidine | ياليدين شحال مازال تسالنا
profit | شحال يبقالي في الجيب هذا الشهر
profit | واش رانا رابحين ولا خاسرين
best | شكون الزبون لي يخدم معانا بزاف
prices | بشحال المتر تاع uv dtf
prices | 6 متر بشحال نحسبها
production | شحال من ميترو خرجنا البارح
overview | واش كاين اليوم
overview | لخصلي نهار اليوم
machines | الماشينات راهم يخدمو
stock | مازال الحبر ولا خلاص
stock | شحال باقي من رولو
s_start | لانسي الطباعة تاع 214
s_printed | 214 كملت الطباعة
s_press | فوت 214 للبريس
s_confirm | فاليدي لا كوموند 214
s_designer | دي 214 عند الديزاينر
s_delivered | 214 جا الكليون وداها
s_toprint | 214 راهي بريت للامبريسيون
s_queue | 214 زربوها لازم تخرج اليوم
s_cancel | 214 نحيها مولاها ما بغاهاش
s_release | نحي 214 من عند المصمم
o_pay | 214 خلصها كاش
o_unpay | 214 رجعها كريدي غلطت
o_price | 214 ديرها بـ 5500 دج
o_length | 214 المتراج تاعها ولات 3.5 متر
o_service | 214 ماشي dtf حولها uv dtf
o_copies | 214 زيد في النسخ تاعها يوليو 20 نسخة
c_pay | نادية خلصتني 4000 دج من الكريدي
c_price | دير لأطلس السومة 1200 دج للمتر
m_price | طلع سعر المتر 100 دج
w_adv | هشام دا 3000 دج تسبيق
w_adv | سلفت لفريد 2000 دج من الشهرية
w_advx | غلطت في التسبيق تاع هشام نحيه
w_bad | لطفي يكثر من التلفون سجلها عليه
w_gift | عطي هشام ساعتين هدية خدم مليح
p_in | هشام دخل على 8:30 ماشي 9 صححها
p_out | فريد نسى يبصم خرج على 17:00
w_rate | الساعة تاع هشام ردها 320 دج
w_pay | خلصت هشام الشهرية تاعو
exp | شرينا مازوط بـ 2500 دج
expx | المصروف تاع الكهرباء غالط نحيه
cash_move | دي 20000 دج من الصندوق للخزنة 1
issue | 214 فيها مشكل الألوان خرجت باهتة
msg_debt | فكر أطلس بالكريدي تاعو بميساج
msg_ready | قل لمول 214 يجي يدي سلعتو
msg_free | ابعث لنادية بلي غدوة ما نخدموش
t_best | شكون يخدم مليح على لخرين هذا الشهر
t_late | شكون ديما يجي روطار
t_idle | الماشينة عند من تحبس بزاف
goal | شحال لازم نطبع باش ندخل 30 مليون
help | واش تعرف تدير
other | واش رايك في الماتش تاع البارح`.split('\n').map(l=>{const [y,t]=l.split(' | ');return {y,t}});
