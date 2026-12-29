# دليل النشر

الجزء 1 يكفي لتلعب مع أصدقائك. الجزء 2 يضيف الحسابات والتصنيف العالمي.

## 1. الموقع واللعب بالغرف (Cloudflare)

1. افتح حساباً مجانياً في https://dash.cloudflare.com/sign-up وأكّد بريدك.
2. افتح https://dash.cloudflare.com/?to=/:account/workers-and-pages/create واختر استيراد مستودع من GitHub (**Import a repository**).
3. اختر مستودع اللعبة، واكتب الاسم `xoyz`، واترك أمر النشر `npx wrangler deploy`، ثم اضغط النشر.
4. يظهر رابط الموقع، مثل `https://xoyz.اسمك.workers.dev`. كل تعديل يصل إلى `main` يُنشر وحده.

الإعداد في `wrangler.jsonc`. كل الغرف في كائن واحد في الذاكرة، فالنشر الجديد يقطع المباريات الجارية.
للتجربة محلياً: `npx wrangler dev`، ولاختبارها: `CF=1 npm run e2e`.

بديل: أي استضافة تشغّل Node (`npm start` أو `Dockerfile`). ملف `render.yaml` جاهز لـ Render، وقد يطلب بطاقة دفع.

## 2. الحسابات والتصنيف (Supabase)

### أ. قاعدة البيانات
1. في https://supabase.com أنشئ مشروعاً. كلمة مرور القاعدة: استعمل الزر الذي يولّدها، واحفظها عندك. اللعبة لا تحتاجها.
2. افتح **SQL Editor**، والصق محتوى `supabase/schema.sql` كاملاً، ثم **Run**.

### ب. روابط الدخول
في **Authentication** ثم **URL Configuration**:
- **Site URL:** رابط موقعك متبوعاً بـ `/play/`
- **Redirect URLs:** أضف الرابط نفسه، مثل `https://xoyz.اسمك.workers.dev/play/`

### ج. الدخول بحساب Google
1. في https://console.cloud.google.com أنشئ مشروعاً، ثم افتح **Google Auth Platform** واملأ اسم التطبيق وبريدك. رابط الخصوصية: موقعك متبوعاً بـ `/privacy.html`.
2. أنشئ **OAuth client** من نوع **Web application**.
3. في **Authorized redirect URIs** الصق عنوان Callback الظاهر في Supabase، داخل **Authentication** ثم **Providers** ثم **Google**.
4. انسخ **Client ID** و**Client Secret** إلى الصفحة نفسها في Supabase، وفعّل المزود.
5. انشر التطبيق من صفحة **Audience** في Google. ما دام في وضع Testing لا يدخل إلا من تضيفهم يدوياً.

### د. الدخول برابط البريد (اختياري)
البريد المدمج في Supabase يرسل إلى أعضاء مشروعك فقط، وبحد رسالتين في الساعة. ليصل إلى أصدقائك اربط خدمة SMTP من إعدادات البريد في **Authentication**. حتى ذلك الحين يدخلون بحساب Google.

### هـ. ربط الخادم
من **Project Settings** ثم **API Keys** في Supabase، انسخ المفتاح السري. في Cloudflare افتح `xoyz` ثم **Settings** ثم **Variables and Secrets**، وأضفه بنوع **Secret**. العنوان والمفتاح العام موجودان في `wrangler.jsonc`:

| المتغير | القيمة |
| --- | --- |
| `SUPABASE_URL` | عنوان المشروع، مثل `https://abcd.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | المفتاح العام، يبدأ بـ `sb_publishable_` |
| `SUPABASE_SECRET_KEY` | المفتاح السري، يبدأ بـ `sb_secret_` |

**المفتاح السري يفتح قاعدة البيانات كلها.** ضعه في صفحة Secrets فقط، ولا تكتبه في المستودع أو في أي محادثة.

بعد الحفظ يظهر زر **الأصدقاء** في الشاشة الرئيسية للعبة.

الخطة المجانية في Supabase توقف المشروع بعد 7 أيام من قلة النشاط، وتعيد تشغيله من لوحتها. الغرف تبقى تعمل أثناء ذلك.

## 3. جرّب بعد النشر

- افتح الموقع من هاتفين على شبكتين مختلفتين، وأكمل مباراة.
- ثبّت اللعبة على iPhone من Safari، وعلى Android من Chrome، ثم افتحها بلا إنترنت.
- سجّل الدخول من هاتفين، والعب مباراة تصنيف، وتأكد من تغيّر Payag.
