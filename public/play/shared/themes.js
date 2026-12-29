// الرموز التي يلعب بها اللاعبون. تُعرَّف هنا المعرّفات فقط ليعرفها الخادم أيضاً، والرسم في emblems.js.
import { SYMBOLS } from './engine.js';

export const THEMES = {
  classic: { name: 'الحروف', list: SYMBOLS.map((s) => [s, s]) },
  clubs: {
    name: 'أندية',
    list: [['rma', 'ريال مدريد'], ['juv', 'يوفنتوس'], ['bar', 'برشلونة'], ['atm', 'أتلتيكو مدريد'], ['psg', 'باريس سان جيرمان'], ['bay', 'بايرن ميونخ'],
      ['bvb', 'دورتموند'], ['che', 'تشيلسي'], ['liv', 'ليفربول'], ['ars', 'أرسنال'], ['mci', 'مانشستر سيتي'], ['mun', 'مانشستر يونايتد'],
      ['int', 'إنتر ميلان'], ['mil', 'ميلان'], ['nap', 'نابولي'], ['rom', 'روما'], ['aja', 'أياكس'], ['por', 'بورتو'], ['ben', 'بنفيكا'],
      ['spo', 'سبورتينغ'], ['tot', 'توتنهام'], ['new', 'نيوكاسل'], ['gal', 'غلطة سراي'], ['fen', 'فنربخشة']],
  },
  nations: {
    name: 'أعلام',
    list: [['kurdistan', 'كردستان'], ['us', 'أمريكا'], ['ir', 'إيران'], ['tr', 'تركيا'], ['iq', 'العراق'], ['sy', 'سوريا'], ['cn', 'الصين'], ['ru', 'روسيا'],
      ['fr', 'فرنسا'], ['de', 'ألمانيا'], ['il', 'إسرائيل'], ['jp', 'اليابان'], ['es', 'إسبانيا'], ['br', 'البرازيل'], ['ar', 'الأرجنتين'], ['pt', 'البرتغال'],
      ['it', 'إيطاليا'], ['eng', 'إنجلترا'], ['nl', 'هولندا'], ['be', 'بلجيكا'], ['hr', 'كرواتيا'], ['sa', 'السعودية'], ['eg', 'مصر'], ['ma', 'المغرب'],
      ['qa', 'قطر'], ['ae', 'الإمارات'], ['jo', 'الأردن'], ['dz', 'الجزائر'], ['kr', 'كوريا']],
  },
  // الأسماء باللغات الثلاث في data/characters.json، والمعرّفات ثابتة مهما كانت اللغة.
  people: {
    name: 'شخصيات',
    list: [['p-azad', 'آزاد'], ['p-kourosh', 'كوروش'], ['p-qobad', 'قباد'], ['p-darius', 'داريوش'], ['p-ardeshir', 'أردشير'], ['p-bahram', 'بهرام'], ['p-siavash', 'سياوش'],
      ['p-rostam', 'رستم'], ['p-jamshid', 'جمشيد'], ['p-fereydoun', 'فريدون'], ['p-keykhosrow', 'كيخسرو'], ['p-arash', 'آرش'], ['p-esfandiar', 'إسفنديار'], ['p-houshang', 'هوشنك'],
      ['p-shapur', 'شاپور'], ['p-anahita', 'آناهیتا'], ['p-rudabeh', 'رودابه'], ['p-tahmineh', 'تهمينة'], ['p-farangis', 'فرنگيس'], ['p-katayoun', 'كتايون']],
  },
};
export const EMBLEMS = Object.fromEntries(Object.values(THEMES).flatMap((t) => t.list));
export const isTheme = (t) => typeof t === 'string' && Object.hasOwn(THEMES, t);
export const inTheme = (theme, id) => THEMES[theme].list.some((e) => e[0] === id);

// يعطي كل لاعب رمزاً من الطقم بلا تكرار، ويُبقي اختياره إن كان صالحاً. الحروف ثابتة حسب المقعد.
export function dress(theme, ems) {
  if (theme === 'classic') return ems.map((_, i) => SYMBOLS[i]);
  const used = new Set();
  const kept = ems.map((e) => (e && inTheme(theme, e) && !used.has(e) ? (used.add(e), e) : null));
  return kept.map((e) => {
    if (e) return e;
    const [free] = THEMES[theme].list.find(([id]) => !used.has(id));
    used.add(free);
    return free;
  });
}
