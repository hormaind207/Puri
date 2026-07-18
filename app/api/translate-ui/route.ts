import { NextResponse } from "next/server";

/**
 * /api/translate-ui — 직접 입력 언어로 메인 화면 UI 문자열 묶음을 번역.
 * MyMemory 병렬 호출 + NDJSON 스트림으로 진행률을 내려보낸다.
 */

/** 영어 기준 메인 UI — 프론트 UI_EN과 키를 맞춤 */
const UI_EN: Record<string, string> = {
  headline1: "School news,",
  headline2: "done with one photo",
  subcopy: "We'll tell you what it says and what to do",
  langLabel: "Which language should we use?",
  emptyHint: "Add a photo",
  btnCamera: "Take a photo",
  btnAlbum: "Choose from album",
  btnAnalyze: "Analyze these photos",
  btnAddMore: "Add another photo",
  addMoreTitle: "Add another photo",
  addMoreSub: "Take a photo or choose from album",
  photoHint: "{n}/3",
  customPlaceholder: "e.g. Nepali, Burmese…",
  customApply: "Apply",
  typeLangNeedName: "Please enter a language name",
  typeLangLoading: "Translating the screen…",
  loadingMsg: "Reading the notice…",
  loadingSlow: "Just a little longer…",
  loadingStep0: "Reading text",
  loadingStep1: "Translating",
  loadingStep2: "Listing to-dos",
  cardTodo: "To-do",
  cardWarning: "Warnings",
  cardMoney: "Fees",
  cardSupply: "What to bring",
  cardNote: "Notes",
  emptyTodos: "Nothing to do for this notice.",
  privacyNotice: "Personal info is hidden on screen",
  privacyDetail: "We hid content that looked like personal information.",
  glossTitle: "Unfamiliar words?",
  glossIntro: "Korean school terms that don't exist in your country, explained.",
  transTitle: "Full translation",
  replyTitle: "Reply to teacher",
  replyIntro: "Pick a situation, copy the Korean message, and send it.",
  replyAttend: "I will attend",
  replyDecline: "I can't go",
  replyPaid: "I paid",
  replyAsk: "I have a question",
  replySheetSub: "Pick a situation to get a Korean message. Copy and send via text or KakaoTalk.",
  replyAskPlaceholder: "Type your question in your language",
  replyAskBtn: "Make it Korean",
  replyAskLoading: "Making…",
  replyAskHint: "Type your question, then tap “Make it Korean”.",
  replyAskConverting: "Turning your question into Korean…",
  replyPreviewHint: "Pick a situation",
  replyCopy: "Copy",
  replyNeedQuestion: "Please write your question first",
  replyFail: "Couldn't make a reply",
  replyRetry: "Please try again",
  replyNone: "Couldn't make a reply for this situation",
  replyMeaningLabel: "This means:",
  replyCopied: "Reply copied",
  replyNothingToCopy: "Nothing to copy",
  copyFail: "Copy failed",
  retake: "Scan another notice",
  errorFallback: "Analysis failed. Please try again.",
  errorRetry: "Try again",
  needPhotoFirst: "Please add a photo first",
  speakLabel: "Read aloud",
  dueUntil: "Until {date}",
  addToCalendar: "Add to calendar",
  totalLabel: "Total",
  needsConfirm: "Needs check",
  dateUnknown: "Unknown",
  wonSuffix: " won",
  copyAccount: "Copy account number",
  tipLabel: "Tip",
  overdue: "Past due",
  calNoInfo: "No calendar info",
  calSaved: "Calendar file saved",
  calEventTitle: "Event",
  accountNoInfo: "No account info",
  accountCopied: "Account number copied",
  saveImage: "Save summary image",
  saveImageSaving: "Saving…",
  saveImageSaved: "Summary image saved",
  saveImageFail: "Couldn't save the image",
  saveImageEmpty: "Nothing to save yet",
  saveImageWatermark: "Puri",
  installApp: "Install app",
  installBanner: "Add to your home screen for quicker access",
  installDone: "App installed",
  installIosHint: "Tap Share, then “Add to Home Screen”",
  installUnavailable: "Install is not available in this browser",
  supplyProgress: "{done} of {total} done",
  contrastToggle: "High contrast",
  contrastOn: "High contrast on",
  contrastOff: "High contrast off",
  docTypeApply: "Application",
  docTypePay: "Payment",
  docTypeSupply: "Supplies",
  docTypeInfo: "Info",
  docTypeEvent: "Event",
  tabGlance: "At a glance",
  tabDetail: "Details",
  tabGlanceEmpty: "No urgent to-dos or warnings in this notice.",
  tabDetailEmpty: "No fees, supplies, or extra details here.",
  photoMax: "You can add up to 3 photos",
  photoPartialAdd: "Max {max} photos — added {n}",
  photoLoadFail: "Couldn't load some photos",
  translateFail: "Translation failed",
  translateApplying: "Applying…",
  translateFallback: "Showing English UI (translation limit or unknown language)",
  langFallbackNotice: "We couldn't reliably translate into your requested language, so this is shown in English instead.",
  typeLangTrigger: "Type your language",
  customLangPrefix: "Custom: {lang}",
  errRateLimit: "Please try again in a moment",
  errNoImage: "Please add a photo first",
  errBadImage: "That image format is not supported",
  errServer: "Server error. Please try again.",
};

/** 언어 이름 / 별칭 → ISO 639-1 + flagcdn 국가코드(flagCc) */
const LANG_ALIASES: Record<
  string,
  { code: string; label: string; flag?: string; flagCc?: string }
> = {
  nepali: { code: "ne", label: "Nepali", flag: "🇳🇵", flagCc: "np" },
  nepal: { code: "ne", label: "Nepali", flag: "🇳🇵", flagCc: "np" },
  burmese: { code: "my", label: "Burmese", flag: "🇲🇲", flagCc: "mm" },
  myanmar: { code: "my", label: "Burmese", flag: "🇲🇲", flagCc: "mm" },
  myanma: { code: "my", label: "Burmese", flag: "🇲🇲", flagCc: "mm" },
  swahili: { code: "sw", label: "Swahili", flag: "🇰🇪", flagCc: "ke" },
  kiswahili: { code: "sw", label: "Swahili", flag: "🇰🇪", flagCc: "ke" },
  uzbek: { code: "uz", label: "Uzbek", flag: "🇺🇿", flagCc: "uz" },
  "o'zbek": { code: "uz", label: "Uzbek", flag: "🇺🇿", flagCc: "uz" },
  russian: { code: "ru", label: "Russian", flag: "🇷🇺", flagCc: "ru" },
  tagalog: { code: "tl", label: "Tagalog", flag: "🇵🇭", flagCc: "ph" },
  filipino: { code: "tl", label: "Filipino", flag: "🇵🇭", flagCc: "ph" },
  philippines: { code: "tl", label: "Filipino", flag: "🇵🇭", flagCc: "ph" },
  indonesian: { code: "id", label: "Indonesian", flag: "🇮🇩", flagCc: "id" },
  bahasa: { code: "id", label: "Indonesian", flag: "🇮🇩", flagCc: "id" },
  malay: { code: "ms", label: "Malay", flag: "🇲🇾", flagCc: "my" },
  arabic: { code: "ar", label: "Arabic", flag: "🇸🇦", flagCc: "sa" },
  hindi: { code: "hi", label: "Hindi", flag: "🇮🇳", flagCc: "in" },
  bengali: { code: "bn", label: "Bengali", flag: "🇧🇩", flagCc: "bd" },
  bangla: { code: "bn", label: "Bengali", flag: "🇧🇩", flagCc: "bd" },
  urdu: { code: "ur", label: "Urdu", flag: "🇵🇰", flagCc: "pk" },
  persian: { code: "fa", label: "Persian", flag: "🇮🇷", flagCc: "ir" },
  farsi: { code: "fa", label: "Persian", flag: "🇮🇷", flagCc: "ir" },
  turkish: { code: "tr", label: "Turkish", flag: "🇹🇷", flagCc: "tr" },
  french: { code: "fr", label: "French", flag: "🇫🇷", flagCc: "fr" },
  german: { code: "de", label: "German", flag: "🇩🇪", flagCc: "de" },
  spanish: { code: "es", label: "Spanish", flag: "🇪🇸", flagCc: "es" },
  portuguese: { code: "pt", label: "Portuguese", flag: "🇵🇹", flagCc: "pt" },
  italian: { code: "it", label: "Italian", flag: "🇮🇹", flagCc: "it" },
  polish: { code: "pl", label: "Polish", flag: "🇵🇱", flagCc: "pl" },
  ukrainian: { code: "uk", label: "Ukrainian", flag: "🇺🇦", flagCc: "ua" },
  romanian: { code: "ro", label: "Romanian", flag: "🇷🇴", flagCc: "ro" },
  sinhala: { code: "si", label: "Sinhala", flag: "🇱🇰", flagCc: "lk" },
  tamil: { code: "ta", label: "Tamil", flag: "🇮🇳", flagCc: "in" },
  lao: { code: "lo", label: "Lao", flag: "🇱🇦", flagCc: "la" },
  laos: { code: "lo", label: "Lao", flag: "🇱🇦", flagCc: "la" },
  kazakh: { code: "kk", label: "Kazakh", flag: "🇰🇿", flagCc: "kz" },
  kyrgyz: { code: "ky", label: "Kyrgyz", flag: "🇰🇬", flagCc: "kg" },
  pashto: { code: "ps", label: "Pashto", flag: "🇦🇫", flagCc: "af" },
  amharic: { code: "am", label: "Amharic", flag: "🇪🇹", flagCc: "et" },
  somali: { code: "so", label: "Somali", flag: "🇸🇴", flagCc: "so" },
  dutch: { code: "nl", label: "Dutch", flag: "🇳🇱", flagCc: "nl" },
  greek: { code: "el", label: "Greek", flag: "🇬🇷", flagCc: "gr" },
  hebrew: { code: "he", label: "Hebrew", flag: "🇮🇱", flagCc: "il" },
  czech: { code: "cs", label: "Czech", flag: "🇨🇿", flagCc: "cz" },
  swedish: { code: "sv", label: "Swedish", flag: "🇸🇪", flagCc: "se" },
  finnish: { code: "fi", label: "Finnish", flag: "🇫🇮", flagCc: "fi" },
  norwegian: { code: "no", label: "Norwegian", flag: "🇳🇴", flagCc: "no" },
  danish: { code: "da", label: "Danish", flag: "🇩🇰", flagCc: "dk" },
  hungarian: { code: "hu", label: "Hungarian", flag: "🇭🇺", flagCc: "hu" },
  vietnamese: { code: "vi", label: "Vietnamese", flag: "🇻🇳", flagCc: "vn" },
  korean: { code: "ko", label: "Korean", flag: "🇰🇷", flagCc: "kr" },
  japanese: { code: "ja", label: "Japanese", flag: "🇯🇵", flagCc: "jp" },
  english: { code: "en", label: "English", flag: "🇺🇸", flagCc: "us" },
  chinese: { code: "zh-CN", label: "Chinese", flag: "🇨🇳", flagCc: "cn" },
  "chinese simplified": { code: "zh-CN", label: "Chinese", flag: "🇨🇳", flagCc: "cn" },
  "chinese traditional": { code: "zh-TW", label: "Chinese(TW)", flag: "🇹🇼", flagCc: "tw" },
  thai: { code: "th", label: "Thai", flag: "🇹🇭", flagCc: "th" },
  khmer: { code: "km", label: "Khmer", flag: "🇰🇭", flagCc: "kh" },
  cambodian: { code: "km", label: "Khmer", flag: "🇰🇭", flagCc: "kh" },
  mongolian: { code: "mn", label: "Mongolia", flag: "🇲🇳", flagCc: "mn" },
};

/** 언어 코드 → flagcdn 국가 코드 (ISO만 입력했을 때) */
const LANG_CODE_TO_FLAG_CC: Record<string, string> = {
  ne: "np",
  my: "mm",
  sw: "ke",
  uz: "uz",
  ru: "ru",
  tl: "ph",
  id: "id",
  ms: "my",
  ar: "sa",
  hi: "in",
  bn: "bd",
  ur: "pk",
  fa: "ir",
  tr: "tr",
  fr: "fr",
  de: "de",
  es: "es",
  pt: "pt",
  it: "it",
  pl: "pl",
  uk: "ua",
  ro: "ro",
  si: "lk",
  ta: "in",
  lo: "la",
  kk: "kz",
  ky: "kg",
  ps: "af",
  am: "et",
  so: "so",
  nl: "nl",
  el: "gr",
  he: "il",
  cs: "cz",
  sv: "se",
  fi: "fi",
  no: "no",
  da: "dk",
  hu: "hu",
  vi: "vn",
  ko: "kr",
  ja: "jp",
  en: "us",
  "zh-CN": "cn",
  "zh-TW": "tw",
  th: "th",
  km: "kh",
  mn: "mn",
};

function sanitizeLangName(raw: string): string {
  const collapsed = raw.replace(/[\r\n]+/g, " ").trim().slice(0, 30);
  return collapsed.replace(/[^\p{L}\p{N} '-]/gu, "").trim().slice(0, 30);
}

function resolveLang(
  langName: string
): { code: string; label: string; flag: string; flagCc: string | null } | null {
  const key = langName.toLowerCase().trim();
  if (LANG_ALIASES[key]) {
    const a = LANG_ALIASES[key];
    return {
      code: a.code,
      label: a.label,
      flag: a.flag || "🌐",
      flagCc: a.flagCc || LANG_CODE_TO_FLAG_CC[a.code] || null,
    };
  }
  if (/^[a-z]{2}(-[a-z]{2})?$/i.test(key)) {
    const code = key;
    return {
      code,
      label: langName,
      flag: "🌐",
      flagCc: LANG_CODE_TO_FLAG_CC[code] || LANG_CODE_TO_FLAG_CC[code.split("-")[0]] || null,
    };
  }
  return null;
}

async function translateOne(
  text: string,
  targetCode: string,
  email: string | undefined
): Promise<string | null> {
  const params = new URLSearchParams({
    q: text,
    langpair: `en|${targetCode}`,
  });
  if (email) params.set("de", email);

  const url = `https://api.mymemory.translated.net/get?${params.toString()}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      responseData?: { translatedText?: string };
      responseStatus?: number | string;
    };
    const status = Number(data.responseStatus);
    if (status !== 200) return null;
    const out = data.responseData?.translatedText;
    if (!out || typeof out !== "string") return null;
    if (/quota|limit exceeded/i.test(out)) return null;
    return out.trim();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** MyMemory langpair용 — zh-CN → zh-CN 유지, 일부는 축약 */
function mymemoryCode(code: string): string {
  if (code === "zh-CN" || code === "zh-cn") return "zh-CN";
  if (code === "zh-TW" || code === "zh-tw") return "zh-TW";
  return code.split("-")[0];
}

/** 동시 요청 수를 제한한 Promise.all */
async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  }
  const n = Math.min(Math.max(1, concurrency), items.length || 1);
  await Promise.all(Array.from({ length: n }, () => worker()));
  return results;
}

/** 번역 후에도 플레이스홀더가 살아 있는지 확인하고, 깨졌으면 영어로 복구 */
function ensurePlaceholders(ui: Record<string, string>) {
  const checks: [string, string[]][] = [
    ["dueUntil", ["{date}"]],
    ["photoPartialAdd", ["{max}", "{n}"]],
    ["customLangPrefix", ["{lang}"]],
    ["supplyProgress", ["{done}", "{total}"]],
  ];
  for (const [key, needs] of checks) {
    const val = String(ui[key] || "");
    if (!needs.every((p) => val.includes(p))) {
      ui[key] = UI_EN[key];
    }
  }
  ui.photoHint = "{n}/3";
  ui.wonSuffix = " won";
}

export async function POST(req: Request) {
  let body: { langName?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Please enter a language name" }, { status: 400 });
  }

  const langName = typeof body.langName === "string" ? sanitizeLangName(body.langName) : "";
  if (!langName) {
    return NextResponse.json({ error: "Please enter a language name" }, { status: 400 });
  }

  const resolved = resolveLang(langName);
  if (!resolved) {
    return NextResponse.json(
      {
        error:
          "Unknown language. Try an English name like Nepali, Burmese, Swahili, or an ISO code (ne, my, sw).",
      },
      { status: 400 }
    );
  }

  // 영어면 즉시 JSON (스트림 아님)
  if (resolved.code === "en" || resolved.code.startsWith("en")) {
    return NextResponse.json({
      code: "en",
      label: resolved.label,
      flag: resolved.flag,
      flagCc: resolved.flagCc || "us",
      ui: UI_EN,
      fallback: false,
    });
  }

  const email = process.env.MYMEMORY_EMAIL?.trim() || undefined;
  const target = mymemoryCode(resolved.code);
  const entries = Object.entries(UI_EN).filter(
    ([key]) => key !== "photoHint" && key !== "wonSuffix"
  );
  const total = entries.length;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      };

      send({
        type: "meta",
        code: resolved.code,
        label: resolved.label,
        flag: resolved.flag,
        flagCc: resolved.flagCc,
        total,
      });

      const ui: Record<string, string> = {
        ...UI_EN,
        photoHint: "{n}/3",
        wonSuffix: " won",
      };
      let anyFail = false;
      let done = 0;

      // 동시성 제한 병렬 번역 — 끝나는 족족 진행률 이벤트
      await mapPool(entries, 6, async ([key, text]) => {
        const translated = await translateOne(text, target, email);
        if (translated) {
          ui[key] = translated;
        } else {
          anyFail = true;
          ui[key] = text;
        }
        done += 1;
        send({
          type: "progress",
          done,
          total,
          key,
          ok: Boolean(translated),
        });
      });

      ensurePlaceholders(ui);

      send({
        type: "done",
        code: resolved.code,
        label: resolved.label,
        flag: resolved.flag,
        flagCc: resolved.flagCc,
        ui,
        fallback: anyFail,
      });
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
