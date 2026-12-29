// يبني صفحات الموقع الإنجليزية والفارسية من الصفحات العربية وهذا الجدول. يعمل مع npm run stamp.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const PUB = new URL('../public/', import.meta.url);
export const PAGES = ['index.html', 'privacy.html'];
// [العربية، English، فارسی]
const TABLE = [
  ['X·O·Y·Z، لعبة لوحة استراتيجية', 'X·O·Y·Z, a strategy board game', 'X·O·Y·Z، بازی استراتژی روی صفحه'],
  ['لعبة لوحة لشخصين إلى أربعة. اربط ثلاثة ثم زدها حتى الخمسة. العب مع أصدقائك أونلاين أو على جهاز واحد، من المتصفح مباشرة.', 'A board game for two to four. Connect three, then stretch it to five. Play with friends online or on one device, right in the browser.', 'بازی روی صفحه برای دو تا چهار نفر. سه‌تایی بسازید و تا پنج‌تایی ادامه دهید. با دوستان، آنلاین یا روی یک دستگاه، مستقیم در مرورگر بازی کنید.'],
  ['اربط ثلاثة، ثم زدها حتى الخمسة.', 'Connect three, then stretch it to five.', 'سه‌تایی بسازید و تا پنج‌تایی ادامه دهید.'],
  ['الأهداف', 'Goals', 'گل‌ها'], ['الأوضاع', 'Modes', 'انواع بازی'], ['التثبيت', 'Install', 'نصب'],
  ['لعبة لوحة لشخصين إلى أربعة. العب مع أصدقائك أونلاين أو على جهاز واحد، من المتصفح مباشرة.', 'A board game for two to four. Play with friends online or on one device, right in the browser.', 'بازی روی صفحه برای دو تا چهار نفر. با دوستان، آنلاین یا روی یک دستگاه، مستقیم در مرورگر بازی کنید.'],
  ['العب الآن', 'Play now', 'شروع بازی'],
  ['كل إطالة تُسجَّل فوق ما قبلها', 'Every extension adds to what you scored', 'هر بار که خط بلندتر شود، گل‌ها جمع می‌شود'],
  ['الثلاثي هدفان', 'Three in a row, 2 goals', 'سه‌تایی 2 گل دارد'], ['صار رباعياً، فالمجموع 6', 'Now it is four, total 6', 'چهارتایی شد، جمع 6'], ['صار خماسياً، فالمجموع 13', 'Now it is five, total 13', 'پنج‌تایی شد، جمع 13'],
  ['الجولة تستمر حتى تمتلئ اللوحة، وحركة واحدة قد تسجل في أربعة اتجاهات معاً. لديك 40 ثانية لكل دور، والبداية تنتقل بين اللاعبين مع كل جولة.', 'A round goes on until the board is full, and one move can score in four directions at once. You have 40 seconds per turn, and a different player starts each round.', 'هر راند تا پر شدن صفحه ادامه دارد و یک حرکت می‌تواند هم‌زمان در چهار جهت گل بزند. برای هر نوبت 40 ثانیه وقت دارید و هر راند را بازیکن دیگری شروع می‌کند.'],
  ['العب بحرفك أو ناديك أو علمك أو شخصيتك', 'Play as a letter, a club, a flag or a character', 'با حرف، باشگاه، پرچم یا شخصیت خودتان بازی کنید'],
  ['اختر شكل القطع قبل المباراة: الحروف الأربعة، أو 24 نادياً، أو 29 علماً، أو 20 شخصية كرتونية. لكل لاعب قطعته، ولا تتكرر قطعة في الغرفة نفسها.', 'Choose the pieces before the match: the four letters, 24 clubs, 29 flags or 20 cartoon characters. Every player has their own piece, and no piece appears twice in a room.', 'پیش از بازی شکل مهره‌ها را انتخاب کنید: چهار حرف، 24 باشگاه، 29 پرچم یا 20 شخصیت کارتونی. هر بازیکن مهرهٔ خودش را دارد و هیچ مهره‌ای در یک اتاق تکرار نمی‌شود.'],
  ['من لاعبين إلى أربعة', 'Two to four players', 'از دو تا چهار بازیکن'],
  ['لاعبان', '2 players', '2 بازیکن'], ['لوحة 5×5، ثلاث جولات', '5×5 board, three rounds', 'صفحهٔ 5×5، سه راند'],
  ['نظام الكلاسيكي الثنائي', 'Classic Duo', 'کلاسیک دو نفره'], ['اللعبة القديمة على لوحة 3×3', 'The old game on a 3×3 board', 'همان بازی قدیمی روی صفحهٔ 3×3'],
  ['3 لاعبين', '3 players', '3 بازیکن'], ['لوحة 5×5 أو 6×6، ثلاث جولات', '5×5 or 6×6 board, three rounds', 'صفحهٔ 5×5 یا 6×6، سه راند'],
  ['4 لاعبين', '4 players', '4 بازیکن'], ['لوحة 5×5 أو 6×6، أربع جولات', '5×5 or 6×6 board, four rounds', 'صفحهٔ 5×5 یا 6×6، چهار راند'],
  ['فريقان', 'Teams', 'تیمی'], ['اثنان ضد اثنين، أربع جولات', 'Two against two, four rounds', 'دو به دو، چهار راند'],
  ['دوري البطولة', 'Championship league', 'لیگ قهرمانی'], ['3 أو 4 لاعبين، أونلاين أو على جهاز واحد', '3 or 4 players, online or on one device', '3 یا 4 بازیکن، آنلاین یا روی یک دستگاه'],
  ['ضد الروبوت', 'Against bots', 'در برابر ربات'], ['أربعة مستويات، بلا إنترنت', 'Four levels, no internet needed', 'چهار سطح، بدون اینترنت'],
  ['أونلاين تنشئ غرفة وترسل رابطها أو رمز QR، أو تجعلها عامة لينضم إليها أي لاعب.', 'Online, you create a room and send its link or QR code, or make it public so anyone can join.', 'در بازی آنلاین اتاق می‌سازید و لینک یا کد QR آن را می‌فرستید، یا آن را عمومی می‌کنید تا هر کسی بپیوندد.'],
  ['أضفها إلى شاشتك الرئيسية', 'Add it to your home screen', 'آن را به صفحهٔ اصلی گوشی اضافه کنید'],
  ['افتح صفحة اللعبة في Safari.', 'Open the game page in Safari.', 'صفحهٔ بازی را در Safari باز کنید.'], ['اضغط زر المشاركة. إن لم تره، اضغط النقاط الثلاث أولاً.', 'Tap the Share button. If you do not see it, tap the three dots first.', 'دکمهٔ اشتراک‌گذاری را بزنید. اگر آن را نمی‌بینید، اول سه‌نقطه را بزنید.'],
  ['اختر «إضافة إلى الشاشة الرئيسية».', 'Choose “Add to Home Screen”.', '«افزودن به صفحهٔ اصلی» (Add to Home Screen) را انتخاب کنید.'],
  ['افتح صفحة اللعبة في Chrome.', 'Open the game page in Chrome.', 'صفحهٔ بازی را در Chrome باز کنید.'], ['افتح قائمة النقاط الثلاث.', 'Open the three-dot menu.', 'منوی سه‌نقطه را باز کنید.'],
  ['اختر «تثبيت التطبيق».', 'Choose “Install app”.', '«نصب برنامه» (Install app) را انتخاب کنید.'],
  ['بعد أول فتح، يعمل اللعب على الجهاز والدوري بلا إنترنت.', 'After you open it once, playing on the device and the league work without internet.', 'پس از نخستین باز کردن، بازی روی دستگاه و لیگ بدون اینترنت کار می‌کند.'],
  ['الخصوصية', 'Privacy', 'حریم خصوصی'], ['الخصوصية، X·O·Y·Z', 'Privacy, X·O·Y·Z', 'حریم خصوصی، X·O·Y·Z'],
  ['اللعب بلا حساب', 'Playing without an account', 'بازی بدون حساب'],
  ['يُحفظ اسمك وأرقامك ومباراتك الجارية على جهازك. عند اللعب أونلاين يمر اسمك وحركاتك عبر خادم اللعبة، ولا تُحفظ فيه بعد إغلاق الغرفة. إن جعلت غرفتك عامة، يظهر اسمك لمن يتصفح الغرف العامة.', 'Your name, your numbers and your current match are stored on your device. When you play online, your name and moves pass through the game server and are not kept there after the room closes. If you make your room public, your name is shown to people browsing public rooms.', 'نام، آمار و بازی جاری شما روی دستگاه خودتان ذخیره می‌شود. در بازی آنلاین، نام و حرکت‌های شما از سرور بازی می‌گذرد و پس از بسته شدن اتاق در آن نمی‌ماند. اگر اتاق خود را عمومی کنید، نام شما به کسانی که اتاق‌های عمومی را می‌بینند نشان داده می‌شود.'],
  ['الكاميرا تُستخدم لقراءة رمز QR فقط، والصورة لا تغادر جهازك.', 'The camera is used only to read QR codes, and the picture never leaves your device.', 'دوربین فقط برای خواندن کد QR به کار می‌رود و تصویر از دستگاه شما خارج نمی‌شود.'],
  ['اللعب بحساب', 'Playing with an account', 'بازی با حساب'],
  ['إن سجّلت الدخول، تُحفظ لدى Supabase، مزود قاعدة البيانات: اسمك في اللعبة ومعرّفك، ورصيد Payag، ونتائج مباريات التصنيف، وعدد مبارياتك وجولاتك وأهدافك ونتائجها في كل نوع لعب، وأوسمتك، وقائمة أصدقائك ومن حظرتهم، ورسائلك مع اللاعبين. ومنها ما لعبته على جهازك قبل الدخول أو بلا إنترنت. كلمة السر ورمز الاسترجاع يُحفظان مشفّرين ولا يستطيع أحد قراءتهما. لا نطلب بريدك. إن دخلت بحساب Google، يُحفظ أيضاً بريدك وما يرسله Google من بيانات ملفك الأساسية.', 'If you sign in, our database provider Supabase stores: your game name and ID, your Payag, ranked match results, the number of your matches, rounds and goals and how they ended for each type of play, your medals, your friends list and the players you blocked, and your messages with other players. This includes what you played on your device before signing in or without internet. Your password and recovery code are stored encrypted and nobody can read them. We do not ask for your email. If you sign in with Google, your email and the basic profile data Google sends are stored too.', 'اگر وارد حساب شوید، این اطلاعات نزد Supabase، ارائه‌دهندهٔ پایگاه داده، ذخیره می‌شود: نام بازی و شناسهٔ شما، پایَگ، نتایج بازی‌های رتبه‌ای، تعداد بازی‌ها، راندها و گل‌ها و نتیجهٔ آن‌ها در هر نوع بازی، مدال‌ها، فهرست دوستان و مسدودشده‌ها و پیام‌های شما با بازیکنان. بازی‌هایی که پیش از ورود یا بدون اینترنت روی دستگاه خود انجام داده‌اید نیز در آن است. رمز عبور و کد بازیابی رمزنگاری‌شده ذخیره می‌شوند و کسی نمی‌تواند آن‌ها را بخواند. ایمیل شما را نمی‌پرسیم. اگر با حساب Google وارد شوید، ایمیل و اطلاعات پایهٔ پروفایلی که Google می‌فرستد نیز ذخیره می‌شود.'],
  ['يرى اللاعبون الآخرون اسمك ومعرّفك ورصيدك وترتيبك وعدد مبارياتك وفوزك أونلاين. لا يرون اسم الدخول ولا البريد. رسائلك يراها من أرسلتها إليه، وليست مشفّرة من طرف إلى طرف. تُحذف الرسائل بعد 90 يوماً، ومع حذف حساب أي من الطرفين.', 'Other players see your name, ID, Payag, rank and how many online matches you played and won. They do not see your username or email. Your messages are seen by the player you send them to and are not end-to-end encrypted. Messages are deleted after 90 days, or when either player deletes their account.', 'بازیکنان دیگر نام، شناسه، پایَگ، رتبه و شمار بازی‌ها و بردهای آنلاین شما را می‌بینند. نام کاربری و ایمیل شما را نمی‌بینند. پیام‌های شما را کسی که برایش فرستاده‌اید می‌بیند و رمزنگاری سرتاسری ندارند. پیام‌ها پس از 90 روز، یا با حذف حساب یکی از دو طرف، پاک می‌شوند.'],
  ['حذف بياناتك', 'Deleting your data', 'حذف اطلاعات شما'],
  ['افتح ملفك الشخصي داخل اللعبة واختر «حذف الحساب». يُحذف حسابك وأرقامك وأصدقاؤك فوراً، وتبقى نتائج مباريات التصنيف السابقة بلا اسم.', 'Open your profile in the game and choose “Delete account”. Your account, numbers and friends are deleted at once. Past ranked results stay without a name.', 'پروفایل خود را در بازی باز کنید و «حذف حساب» را بزنید. حساب، آمار و دوستان شما بی‌درنگ حذف می‌شود و نتایج بازی‌های رتبه‌ای گذشته بدون نام می‌ماند.'],
  ['التتبع والإعلانات', 'Tracking and ads', 'ردیابی و تبلیغات'], ['لا توجد في اللعبة إعلانات ولا أدوات تتبع.', 'The game has no ads and no tracking tools.', 'بازی نه تبلیغ دارد و نه ابزار ردیابی.'],
  ['العودة إلى الموقع', 'Back to the site', 'بازگشت به سایت'],
  ['اللغة', 'Language', 'زبان'],
];
export function build(page, lang) {
  const at = new Map(TABLE.map((r) => [r[0], r[lang === 'en' ? 1 : 2]]));
  const say = (s) => { const k = s.trim(); if (!at.has(k)) throw new Error('بلا ترجمة: ' + k); return s.replace(k, () => at.get(k)); };
  const [head, langs, tail] = readFileSync(new URL(page, PUB), 'utf8').split(/(<nav class="langs".*?<\/nav>)/s);
  const part = (s) => s.replace(/>([^<>]*[\u0600-\u06FF][^<>]*)</g, (_, x) => `>${say(x)}<`).replace(/(content|aria-label)="([^"]*[\u0600-\u06FF][^"]*)"/g, (_, k, x) => `${k}="${say(x)}"`)
    .replace('lang="ar" dir="rtl"', `lang="${lang}" dir="${lang === 'en' ? 'ltr' : 'rtl'}"`).replaceAll('href="/privacy.html"', `href="/${lang}/privacy.html"`).replaceAll('href="/"', `href="/${lang}/"`);
  return part(head) + langs.replace(/aria-label="[^"]*"/, () => `aria-label="${at.get('اللغة')}"`).replace(' aria-current="page"', '').replace(`data-lang="${lang}"`, `data-lang="${lang}" aria-current="page"`) + part(tail);
}
export function write() {
  for (const l of ['en', 'fa']) { mkdirSync(new URL(l + '/', PUB), { recursive: true }); for (const p of PAGES) writeFileSync(new URL(`${l}/${p}`, PUB), build(p, l)); }
}
