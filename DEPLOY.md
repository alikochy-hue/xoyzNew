# دليل النشر

الجزء 1 يكفي لتلعب مع أصدقائك. الجزء 2 يضيف الحسابات والتصنيف العالمي.

## 1. الموقع واللعب بالغرف (Cloudflare)

1. افتح حساباً مجانياً في https://dash.cloudflare.com/sign-up وأكّد بريدك.
2. افتح https://dash.cloudflare.com/?to=/:account/workers-and-pages/create واختر استيراد مستودع من GitHub (**Import a repository**).
3. اختر مستودع اللعبة، واكتب الاسم `xoyz`، واترك أمر النشر `npx wrangler deploy`، ثم اضغط النشر.
4. يظهر رابط الموقع، مثل `https://xoyz.اسمك.workers.dev`. كل تعديل يصل إلى `main` يُنشر وحده.

الإعداد في `wrangler.jsonc`. كل الغرف في كائن واحد في الذاكرة، ونسخة منها في تخزينه، فالمباريات الجارية تعود بعد النشر الجديد أو إعادة التشغيل.
للتجربة محلياً: `npx wrangler dev`، ولاختبارها: `CF=1 npm run e2e`.

بديل: أي استضافة تشغّل Node (`npm start` أو `Dockerfile`). ملف `render.yaml` جاهز لـ Render، وقد يطلب بطاقة دفع.

## 2. الحسابات والتصنيف (Supabase)

### أ. قاعدة البيانات
1. في https://supabase.com أنشئ مشروعاً. كلمة مرور القاعدة: استعمل الزر الذي يولّدها، واحفظها عندك. اللعبة لا تحتاجها.
2. افتح **SQL Editor**، والصق محتوى `supabase/schema.sql` كاملاً، ثم **Run**.

### ب. ربط الخادم (Cloudflare)
لا يلزم مفتاح سري. الخادم يولّد مفتاح توقيع بنفسه وينشر نصفه العام في `/api/key`، ودالة Supabase لا تقبل إلا الطلبات الموقّعة به.

1. انشر الدالة `supabase/functions/xoyz` بلا تحقق JWT، لأنها تتحقق من التوقيع بنفسها: `supabase functions deploy xoyz --no-verify-jwt`. إن كان موقعك على عنوان آخر فغيّر `keyUrl` في `index.ts` أولاً.
2. اكتب `SUPABASE_URL` و`SUPABASE_PUBLISHABLE_KEY` في `wrangler.jsonc`. كلاهما عام.
3. عنوان Supabase مذكور أيضاً في `public/_headers`.

خادم Node (`npm start` أو Docker) يتصل بالقاعدة مباشرة، فيحتاج فوقهما `SUPABASE_SECRET_KEY` في متغيرات البيئة. **هذا المفتاح يفتح قاعدة البيانات كلها**، فلا تكتبه في المستودع أو في أي محادثة.

### ج. الدخول
اللاعب ينشئ حسابه باسم وكلمة سر، بلا بريد. عند الإنشاء يظهر له رمز استرجاع يحفظه، وبه يضع كلمة سر جديدة إن نسيها. تُحفظ بصمة الرمز وحدها في `xoyz_recovery`، وخمس محاولات خاطئة توقف الاسترجاع ساعة.

### د. الدخول بحساب Google (اختياري)
يظهر زره في اللعبة وحده بعد تفعيله في Supabase.
1. في Supabase، داخل **Authentication** ثم **URL Configuration**، ضع رابط موقعك متبوعاً بـ `/play/` في **Site URL** و**Redirect URLs**.
2. في https://console.cloud.google.com أنشئ مشروعاً، ثم افتح **Google Auth Platform** واملأ اسم التطبيق وبريدك. رابط الخصوصية: موقعك متبوعاً بـ `/privacy.html`.
3. أنشئ **OAuth client** من نوع **Web application**، وفي **Authorized redirect URIs** الصق عنوان Callback الظاهر في Supabase، داخل **Authentication** ثم **Providers** ثم **Google**.
4. انسخ **Client ID** و**Client Secret** إلى الصفحة نفسها في Supabase، وفعّل المزود.
5. انشر التطبيق من صفحة **Audience** في Google. ما دام في وضع Testing لا يدخل إلا من تضيفهم يدوياً.

الخطة المجانية في Supabase توقف المشروع بعد 7 أيام من قلة النشاط، وتعيد تشغيله من لوحتها. الغرف تبقى تعمل أثناء ذلك.

## 3. جرّب بعد النشر

- افتح الموقع من هاتفين على شبكتين مختلفتين، وأكمل مباراة.
- ثبّت اللعبة على iPhone من Safari، وعلى Android من Chrome، ثم افتحها بلا إنترنت.
- سجّل الدخول من هاتفين، والعب مباراة تصنيف، وتأكد من تغيّر Payag.
