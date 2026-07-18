import { NextResponse } from "next/server";

/**
 * /api/analyze 응답 타입
 * public/index.html 의 UI 전체가 이 구조 하나로 그려진다.
 *
 * Phase A 추가 개편: 문서 내용에 따라 종류/개수가 들쭉날쭉한 항목(할 일, 주의사항,
 * 비용, 준비물, 용어)을 고정된 5개 필드에 억지로 나눠 담으면 AI가 항목을 합치거나
 * 버리는 경향이 있었다. 이를 하나의 순서 있는 "blocks" 배열로 바꿔서, 문서에 실제로
 * 있는 항목만큼만 kind별 블록을 자유롭게 늘어놓게 한다. summary/translation/privacy/
 * replies는 문서 내용의 종류에 의존하지 않는 필드라 그대로 유지.
 */
type TodoBlock = {
  kind: "todo";
  title: string;
  due: string | null;
  soon: boolean;
  confidence: "high" | "low";
  // 캘린더에 넣을 정확한 날짜를 모델이 못 잡으면 null로 옴 (실제로 관찰됨)
  calendar: { title: string; date: string } | null;
};

// 행동은 아니지만 부모가 반드시 알아야 하는 결과/불이익 (미납 시 재인출 등)
type WarningBlock = {
  kind: "warning";
  text: string;
  level: "high" | "normal";
};

// 비용 항목 하나 (예: 조식 6000). 같은 안내문에 여러 항목이 있으면 각각 별도 블록.
type MoneyBlock = {
  kind: "money";
  label: string;
  amount: number;
  dueDate: string | null;
  method: string | null;
  confidence: "high" | "low";
  // 계좌번호를 지어내지 말라는 규칙 때문에, 명확한 계좌 정보가 없으면 null
  // (원 계획에는 없던 필드지만, 계좌번호 복사 기능을 유지하기 위해 추가)
  detail: { bank: string | null; account: string | null; holder: string | null } | null;
};

type SupplyBlock = {
  kind: "supply";
  text: string;
};

type TermBlock = {
  kind: "term";
  term: string;
  ko: string;
  def: string;
  tip: string | null;
};

// 다른 kind에 안 맞지만 부모에게 중요한 맥락/배경 정보를 버리지 않기 위한 탈출구
type NoteBlock = {
  kind: "note";
  text: string;
};

type Block = TodoBlock | WarningBlock | MoneyBlock | SupplyBlock | TermBlock | NoteBlock;

type TranslationLine = {
  orig: string;
  out: string;
  confidence: "high" | "low";
};

/** 안내문 전체 성격 — 화면 뱃지용. 값은 한국어 고정(UI에서 번역). */
type DocType = "신청" | "납부" | "준비물" | "정보전달" | "행사";

const DOC_TYPES: readonly DocType[] = ["신청", "납부", "준비물", "정보전달", "행사"];

// 화면 최상단 고정 요약 — 아무것도 안 읽어도 이 세 줄만 보면 되도록
type Summary = {
  deadline: string | null;
  totalAmount: number | null;
  // 가장 중요한 단 하나의 행동, 동사구, 최대 20자
  headline: string;
};

// 개인정보 마스킹 결과
type Privacy = {
  hasPersonalInfo: boolean;
  maskedFields: string[];
};

// Phase E: 상황별 회신 — 한국어 본문 + 부모가 이해할 수 있는 의미(목표 언어)
type ReplyItem = {
  ko: string;
  meaning: string;
};

type Replies = {
  attend: ReplyItem; // ✅ 참가할게요
  decline: ReplyItem; // ❌ 못 가요
  paid: ReplyItem; // 💰 납부했어요
};

type AnalyzeResponse = {
  isSchoolDoc: boolean;
  docTitle: string;
  docType: DocType;
  summary: Summary;
  blocks: Block[];
  translation: TranslationLine[];
  privacy: Privacy;
  replies: Replies;
  // 요청한 언어를 안정적으로 만들 수 없을 때 true — 이 경우 나머지 텍스트는 영어로 온다
  langFallback: boolean;
};

// 품질이 가장 좋은 모델부터 순서대로. 사용량이 다 차면(429) 또는 이 API 키로 그
// 모델을 쓸 수 없으면(404) 다음 모델로 자동 전환한다.
const GEMINI_MODEL_CHAIN = [
  "gemini-3.5-flash",
  "gemini-3-flash-preview",
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
] as const;

// TODO: 배포 전에 이 값을 GEMINI_MODEL_CHAIN[0]으로 바꾸기
// (지금은 일일 사용량 제한 때문에 체인 중간의 lite 모델부터 시작하도록 개발 중)
const DEV_START_MODEL: (typeof GEMINI_MODEL_CHAIN)[number] = "gemini-3.1-flash-lite";
const START_INDEX = Math.max(0, GEMINI_MODEL_CHAIN.indexOf(DEV_START_MODEL));
const MODELS_TO_TRY = GEMINI_MODEL_CHAIN.slice(START_INDEX);

function geminiEndpointFor(model: string): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
}
const GEMINI_TIMEOUT_MS = 30000;

// 고정 언어 코드 -> 프롬프트에 넣을 언어 이름 (모델이 목표 언어를 명확히 인식하도록 매핑).
// 다문화 학생 부모 국적 통계(교육부 교육기본통계) 상위권 + 자모 표기가 크게 다른 언어 위주.
const LANG_NAMES: Record<string, string> = {
  ko: "Korean",
  en: "English",
  vi: "Vietnamese",
  "zh-CN": "Simplified Chinese",
  "zh-TW": "Traditional Chinese",
  tl: "Tagalog",
  ru: "Russian",
  km: "Khmer",
  mn: "Mongolian (Cyrillic script)",
  th: "Thai",
  ja: "Japanese",
};

/**
 * 목록에 없는 언어는 "직접 입력"으로 자유 텍스트가 그대로 온다 (예: "Nepali", "Kiswahili").
 * 프런트에서도 한 번 정제하지만, 여기서도 동일하게 다시 다듬어서 방어한다:
 * 개행 제거, 30자 제한, 그리고 이 문자열이 프롬프트의 나머지 지시문을 바꿔치기하지
 * 못하도록 "언어 이름"으로만 보일 수 있는 문자(문자/숫자/공백/하이픈/아포스트로피)만 허용.
 */
function sanitizeCustomLangName(raw: string): string {
  const collapsed = raw.replace(/[\r\n]+/g, " ").trim().slice(0, 30);
  const safe = collapsed.replace(/[^\p{L}\p{N} '-]/gu, "").trim();
  return safe.slice(0, 30);
}

function resolveLangName(lang: string): string {
  if (LANG_NAMES[lang]) return LANG_NAMES[lang];
  const custom = sanitizeCustomLangName(lang);
  return custom || LANG_NAMES.en;
}

/** 한국어 분석: 전문 번역 생략, 용어 설명도 한국어 */
function isKoreanTarget(lang: string): boolean {
  const l = lang.trim().toLowerCase();
  return l === "ko" || l === "korean" || l.startsWith("korean");
}

const KOREAN_TARGET_RULES = `
SPECIAL RULES when TARGET LANGUAGE is Korean:
- The parent chose Korean UI. Write EVERY user-facing field in clear, simple Korean
  (headline, todo titles, warnings, money labels/methods, supply text, notes,
  reply "meaning", and especially term "def"/"tip"). NEVER use English for these.
- kind "term": "ko" = the school term in Korean; "term" = short Korean label
  (same as ko or a plain paraphrase); "def" and "tip" MUST be Korean explanations
  a parent can understand — not English translations.
- Set "translation" to an empty array []. Do NOT produce Korean-to-Korean lines.
- Set "langFallback" to false.
`;

const PROMPT_TEMPLATE = `You are an expert at reading Korean school notices (가정통신문, 알림장)
for a foreign parent living in Korea who does not read Korean well.

{{MULTI_PAGE_NOTE}}
Read the attached image(s) and output ONLY valid JSON, no markdown, no
commentary.

TARGET LANGUAGE: {{LANG}}
Today's date: {{TODAY}}

{
  "isSchoolDoc": boolean,
  "docTitle": string,
  "docType": "신청"|"납부"|"준비물"|"정보전달"|"행사",
  "summary": {
    "deadline": "YYYY-MM-DD"|null,
    "totalAmount": number|null,
    "headline": string
  },
  "blocks": [
    { "kind": "todo", "title": string, "due": "YYYY-MM-DD"|null, "soon": boolean,
      "confidence": "high"|"low",
      "calendar": { "title": string, "date": "YYYY-MM-DD" }|null },
    { "kind": "warning", "text": string, "level": "high"|"normal" },
    { "kind": "money", "label": string, "amount": number,
      "dueDate": "YYYY-MM-DD"|null, "method": string|null,
      "confidence": "high"|"low",
      "detail": { "bank": string|null, "account": string|null, "holder": string|null }|null },
    { "kind": "supply", "text": string },
    { "kind": "term", "term": string, "ko": string, "def": string, "tip": string|null },
    { "kind": "note", "text": string }
  ],
  "translation": [{ "orig": string, "out": string, "confidence": "high"|"low" }],
  "privacy": { "hasPersonalInfo": boolean, "maskedFields": [string] },
  "replies": {
    "attend": { "ko": string, "meaning": string },
    "decline": { "ko": string, "meaning": string },
    "paid": { "ko": string, "meaning": string }
  },
  "langFallback": boolean
}

Rules:
- ALWAYS set "isSchoolDoc" to true and analyze the image. Parents only
  upload school-related photos (가정통신문, 알림장, handwritten notes,
  permission slips, fee notices). Messy child/teacher handwriting,
  notebook pages, and photos of photos all count — do your best.
  Prefer best-effort JSON with confidence "low" over refusing.
- Never refuse with isSchoolDoc false. If something is truly unreadable,
  still return a valid JSON shape with empty blocks and low-confidence
  translation guesses rather than rejecting.
- langFallback: if you cannot reliably produce fluent, natural text in
  TARGET LANGUAGE (e.g. it's a very low-resource language or you're
  not confident), set "langFallback" to true and write EVERY
  user-facing field in English instead (still keep "ko" and "orig"
  fields in Korean). Otherwise set it to false and write normally in
  TARGET LANGUAGE.
- "blocks" is a single ordered list. Emit however many blocks of
  whatever kinds actually appear in THIS document, in the order they
  matter most to the parent — usually todo/warning first, money next,
  then supply/term. Never emit a kind with no real content in this
  document, and never pad the array with placeholder blocks.
- Extract EVERY distinct action, warning, and amount as its OWN block.
  A real notice usually produces 4-10 blocks total, not 1-2. Never
  merge multiple distinct actions into one "todo" block, and never
  merge multiple distinct fees (e.g. 조식/석식 in the same notice) into
  one "money" block — each gets its own "money" block even if they
  share a due date or payment method.
- kind "todo": only actions the PARENT must personally take, not
  general info. If handwriting is unclear, still guess, but set
  confidence to "low".
- kind "warning": consequences/penalties the parent must know but that
  are NOT actions themselves (e.g. 미납 시 재인출, 기한 초과 시 신청
  불가). level "high" for serious consequences (money re-withdrawn,
  application becomes impossible), "normal" otherwise.
- kind "money": amount must be a NUMBER in won, never a string. NEVER
  invent an account number — if it is not clearly printed, set
  "detail" to null (or every field inside it to null). dueDate and
  method are per block; leave null if not specified for that item.
- kind "supply": one item the child must bring per block.
- kind "term": 2-4 max, concepts unique to Korean schools
  (현장체험학습, 동의서, 방과후학교, etc). Explain the concept, not the
  literal words.
- kind "note": escape hatch for anything that matters but doesn't fit
  the other kinds (context, background info, a date with no clear
  action). Use it instead of dropping information or forcing it into
  the wrong kind — but don't use it as filler.
- All dates in any block must be "YYYY-MM-DD".
- summary.deadline = the single most important date; summary.totalAmount
  = the sum of all "money" block amounts (or null); summary.headline =
  the single most important action as a short verb phrase, max 20
  characters (e.g. "계좌 잔액 확인하기").
- docType: classify the WHOLE notice into exactly ONE of these Korean
  labels based on its dominant purpose — "신청" (application/consent
  needed), "납부" (payment-focused, e.g. lunch fees), "준비물" (supplies
  to bring), "정보전달" (purely informational, no action needed, e.g.
  photo day announcement), "행사" (event/schedule). Pick the single
  best fit; do not invent other values.
- privacy: detect the child's name, phone numbers, student ID, and address.
  Set hasPersonalInfo true if any exist and list them in maskedFields
  (e.g. ["child name", "phone"]). In "docTitle" and every "translation" line,
  REPLACE such personal info with ○○○ for names and 010-****-**** for phones
  so it never reaches the screen.
- translation: split into 4-8 short lines from the actual Korean text in the image(s).
  Each line needs "confidence": "high" normally; set "low" when handwriting
  was unclear, a word was ambiguous, or you had to guess meaning from context.
- replies: three polite Korean messages (합니다체, 2-3 sentences each) the
  parent can send to the teacher, grounded in THIS notice's topic when
  possible. "attend" = confirming participation / agreement; "decline" =
  politely saying they cannot attend or join; "paid" = confirming they
  completed a payment. Each item needs "ko" (Korean to copy-send) and
  "meaning" (short paraphrase in TARGET LANGUAGE so the parent knows
  what they are about to send).
- All user-facing text in TARGET LANGUAGE except "ko" and "orig" fields,
  which stay in Korean.`;

function buildPrompt(lang: string, imageCount: number): string {
  const langName = resolveLangName(lang);
  const today = new Date().toISOString().slice(0, 10);
  const multiNote =
    imageCount > 1
      ? "These images are pages of the SAME notice. Analyze them together and return one combined result.\n"
      : "";
  let prompt = PROMPT_TEMPLATE.replace("{{MULTI_PAGE_NOTE}}", multiNote)
    .replace("{{LANG}}", langName)
    .replace("{{TODAY}}", today);
  if (isKoreanTarget(lang) || langName === "Korean") {
    prompt += KOREAN_TARGET_RULES;
  }
  return prompt;
}

/** data:image/xxx;base64,.... 형식을 mimeType과 base64 데이터로 분리 */
function parseDataUrl(dataUrl: string): { mimeType: string; base64Data: string } | null {
  const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl);
  if (!match) return null;
  return { mimeType: match[1], base64Data: match[2] };
}

/** 모델이 ```json 코드펜스를 붙여 보내는 경우를 방어적으로 제거 */
function stripCodeFence(text: string): string {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

/** 회신 항목 하나를 안전한 형태로 (비어 있어도 문자열로) */
function normalizeReplyItem(raw: unknown): ReplyItem {
  const r = (raw ?? {}) as Record<string, unknown>;
  return {
    ko: typeof r.ko === "string" ? r.ko : "",
    meaning: typeof r.meaning === "string" ? r.meaning : "",
  };
}

/** 프런트가 깨지지 않도록 필요한 최소한의 형태만 확인 */
function hasValidShape(value: unknown): value is AnalyzeResponse {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.docTitle === "string" &&
    Array.isArray(v.blocks) &&
    Array.isArray(v.translation) &&
    // replies가 없거나 일부만 와도 normalize에서 채우므로, 여기서는 배열/제목만 강제
    (v.replies === undefined || typeof v.replies === "object")
  );
}

/** calendar 필드 하나를 안전한 형태로 (없거나 일부만 채워지면 null) */
function normalizeCalendar(calendar: unknown): TodoBlock["calendar"] {
  if (
    calendar &&
    typeof calendar === "object" &&
    typeof (calendar as Record<string, unknown>).title === "string" &&
    typeof (calendar as Record<string, unknown>).date === "string"
  ) {
    return calendar as TodoBlock["calendar"];
  }
  return null;
}

/**
 * blocks 배열의 항목 하나를 kind별로 검증/보정한다.
 * 실제 내용이 없는(필수 텍스트가 비었거나 kind를 못 알아보는) 블록은 null을 반환해
 * 위쪽에서 걸러내고, 화면에 빈 블록이 그려지는 일이 없게 한다.
 */
function normalizeBlock(raw: unknown): Block | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;

  switch (r.kind) {
    case "todo": {
      if (typeof r.title !== "string" || r.title === "") return null;
      return {
        kind: "todo",
        title: r.title,
        due: typeof r.due === "string" ? r.due : null,
        soon: r.soon === true,
        confidence: r.confidence === "low" ? "low" : "high",
        calendar: normalizeCalendar(r.calendar),
      };
    }
    case "warning": {
      if (typeof r.text !== "string" || r.text === "") return null;
      return {
        kind: "warning",
        text: r.text,
        level: r.level === "high" ? "high" : "normal",
      };
    }
    case "money": {
      if (typeof r.label !== "string" || r.label === "" || typeof r.amount !== "number") return null;
      // 계좌 상세는 각 필드가 문자열이면 유지, 아니면 null (계좌번호는 절대 지어내지 않음).
      // 세 필드가 모두 비어 있으면 detail 전체를 null로 폴백.
      const rawDetail = r.detail as Record<string, unknown> | null | undefined;
      const detailCandidate =
        rawDetail && typeof rawDetail === "object"
          ? {
              bank: typeof rawDetail.bank === "string" ? rawDetail.bank : null,
              account: typeof rawDetail.account === "string" ? rawDetail.account : null,
              holder: typeof rawDetail.holder === "string" ? rawDetail.holder : null,
            }
          : null;
      const detail =
        detailCandidate && (detailCandidate.bank || detailCandidate.account || detailCandidate.holder)
          ? detailCandidate
          : null;
      return {
        kind: "money",
        label: r.label,
        amount: r.amount,
        dueDate: typeof r.dueDate === "string" ? r.dueDate : null,
        method: typeof r.method === "string" ? r.method : null,
        confidence: r.confidence === "low" ? "low" : "high",
        detail,
      };
    }
    case "supply": {
      if (typeof r.text !== "string" || r.text === "") return null;
      return { kind: "supply", text: r.text };
    }
    case "term": {
      if (typeof r.term !== "string" || r.term === "") return null;
      return {
        kind: "term",
        term: r.term,
        ko: typeof r.ko === "string" ? r.ko : "",
        def: typeof r.def === "string" ? r.def : "",
        tip: typeof r.tip === "string" ? r.tip : null,
      };
    }
    case "note": {
      if (typeof r.text !== "string" || r.text === "") return null;
      return { kind: "note", text: r.text };
    }
    default:
      // 모델이 지어낸 kind는 화면에 그릴 방법이 없으므로 버린다
      return null;
  }
}

/**
 * hasValidShape는 최상위 필드 존재만 확인하므로, 그 안쪽(blocks 항목 하나하나,
 * calendar/money.detail 등) 필드가 null이거나 일부만 채워진 상태로 오는 경우까지
 * 여기서 예측 가능한 형태로 통일한다.
 */
function normalizeAnalyzeResponse(
  value: AnalyzeResponse,
  lang: string = "",
): AnalyzeResponse {
  const blocks: Block[] = Array.isArray(value.blocks)
    ? value.blocks
        .map((b) => normalizeBlock(b))
        .filter((b): b is Block => b !== null)
    : [];

  const korean = isKoreanTarget(lang) || resolveLangName(lang) === "Korean";
  const translation: TranslationLine[] = korean
    ? []
    : Array.isArray(value.translation)
      ? value.translation.map((t) => {
          const raw = (t ?? {}) as Partial<TranslationLine>;
          return {
            orig: typeof raw.orig === "string" ? raw.orig : "",
            out: typeof raw.out === "string" ? raw.out : "",
            confidence: raw.confidence === "low" ? "low" : "high",
          };
        })
      : [];

  const rawSummary = (value.summary ?? {}) as Record<string, unknown>;
  const summary: Summary = {
    deadline: typeof rawSummary.deadline === "string" ? rawSummary.deadline : null,
    totalAmount: typeof rawSummary.totalAmount === "number" ? rawSummary.totalAmount : null,
    headline: typeof rawSummary.headline === "string" ? rawSummary.headline : "",
  };

  const rawDocType = typeof (value as { docType?: unknown }).docType === "string"
    ? ((value as { docType: string }).docType as string)
    : "";
  const docType: DocType = DOC_TYPES.includes(rawDocType as DocType)
    ? (rawDocType as DocType)
    : "정보전달";

  const rawPrivacy = (value.privacy ?? {}) as Record<string, unknown>;
  const privacy: Privacy = {
    hasPersonalInfo: rawPrivacy.hasPersonalInfo === true,
    maskedFields: Array.isArray(rawPrivacy.maskedFields)
      ? rawPrivacy.maskedFields.filter((f): f is string => typeof f === "string")
      : [],
  };

  // replies: 새 스키마. 예전 단일 reply 문자열만 오면 attend에 옮겨 담아 호환.
  const rawReplies = (value.replies ?? {}) as Record<string, unknown>;
  const legacyReply =
    typeof (value as unknown as Record<string, unknown>).reply === "string"
      ? ((value as unknown as Record<string, unknown>).reply as string)
      : "";
  const replies: Replies = {
    attend: normalizeReplyItem(rawReplies.attend),
    decline: normalizeReplyItem(rawReplies.decline),
    paid: normalizeReplyItem(rawReplies.paid),
  };
  if (!replies.attend.ko && legacyReply) {
    replies.attend = { ko: legacyReply, meaning: "" };
  }

  const normalized: AnalyzeResponse = {
    isSchoolDoc: true, // 서버에서 거절하지 않음 — 항상 분석 결과로 취급
    docTitle: typeof value.docTitle === "string" ? value.docTitle : "",
    docType,
    summary,
    blocks,
    translation,
    privacy,
    replies,
    langFallback: korean ? false : value.langFallback === true,
  };

  return applyDateConfidenceGuard(normalized);
}

/**
 * 날짜 정상성 가드 — 파싱 가능한 due/dueDate가 이미 지났거나
 * 오늘 기준 12개월을 넘는 미래면 confidence를 low로 강제.
 * 에러/거부는 하지 않는다.
 */
function parseIsoDateLocal(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!y || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  dt.setHours(0, 0, 0, 0);
  return dt;
}

function isDateOutOfSaneRange(iso: string, today: Date): boolean {
  const dt = parseIsoDateLocal(iso);
  if (!dt) return false;
  if (dt.getTime() < today.getTime()) return true;
  const limit = new Date(today);
  limit.setFullYear(limit.getFullYear() + 1);
  return dt.getTime() > limit.getTime();
}

function applyDateConfidenceGuard(res: AnalyzeResponse): AnalyzeResponse {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const blocks = res.blocks.map((b) => {
    if (b.kind === "todo" && b.due && isDateOutOfSaneRange(b.due, today)) {
      return { ...b, confidence: "low" as const };
    }
    if (b.kind === "money" && b.dueDate && isDateOutOfSaneRange(b.dueDate, today)) {
      return { ...b, confidence: "low" as const };
    }
    return b;
  });

  return { ...res, blocks };
}

/** body.images(배열) 또는 예전 body.image(단일)를 받아 최대 3장의 data URL로 정규화 */
function collectImageDataUrls(body: { image?: unknown; images?: unknown }): string[] {
  const fromArray = Array.isArray(body.images)
    ? body.images.filter((x): x is string => typeof x === "string" && x.length > 0)
    : [];
  if (fromArray.length > 0) return fromArray.slice(0, 3);
  if (typeof body.image === "string" && body.image.length > 0) return [body.image];
  return [];
}

export async function POST(req: Request) {
  let body: { image?: unknown; images?: unknown; lang?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "이미지가 없어요" }, { status: 400 });
  }

  const imageUrls = collectImageDataUrls(body);
  if (imageUrls.length === 0) {
    return NextResponse.json({ error: "이미지가 없어요" }, { status: 400 });
  }

  const parsedImages = imageUrls.map(parseDataUrl);
  if (parsedImages.some((p) => !p)) {
    return NextResponse.json({ error: "이미지 형식이 올바르지 않아요" }, { status: 400 });
  }

  const lang = typeof body.lang === "string" ? body.lang : "";

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "서버에 API 키가 설정되지 않았어요" }, { status: 500 });
  }

  const prompt = buildPrompt(lang, parsedImages.length);
  const imageParts = parsedImages.map((p) => ({
    inline_data: { mime_type: p!.mimeType, data: p!.base64Data },
  }));
  const requestBody = JSON.stringify({
    contents: [
      {
        parts: [{ text: prompt }, ...imageParts],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.2,
      // 필드가 늘어나 응답이 길어졌으므로, JSON이 중간에 잘리지 않도록 답변 예산을 넉넉히 확보
      // ("생각(thinking)" 토큰이 예산을 다 쓰는 문제는 thinkingBudget: 0으로 별도 방지)
      maxOutputTokens: 8192,
      thinkingConfig: { thinkingBudget: 0 },
    },
  });

  // 체인의 모델을 순서대로 시도한다. 사용량 초과(429)나 이 키로 못 쓰는 모델(404)이면
  // 다음 모델로 넘어가고, 그 외 에러(네트워크 예외 포함)는 모델을 바꿔도 똑같이 실패할
  // 가능성이 높으므로 즉시 반환한다.
  let geminiRes: Response | null = null;
  for (const model of MODELS_TO_TRY) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
    try {
      const res = await fetch(geminiEndpointFor(model), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: requestBody,
        signal: controller.signal,
      });
      if (res.ok || (res.status !== 429 && res.status !== 404)) {
        geminiRes = res;
        break;
      }
      // 429/404는 다음 모델로 계속 (이 모델은 지금 못 씀)
    } catch {
      return NextResponse.json(
        { error: "안내문을 분석하지 못했어요. 다시 시도해주세요." },
        { status: 502 },
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }

  if (!geminiRes) {
    // 체인의 모든 모델이 사용량 초과거나 이 키로 못 쓰는 상태
    return NextResponse.json({ error: "잠시 후 다시 시도해주세요" }, { status: 429 });
  }

  if (!geminiRes.ok) {
    if (geminiRes.status === 429) {
      return NextResponse.json({ error: "잠시 후 다시 시도해주세요" }, { status: 429 });
    }
    return NextResponse.json(
      { error: "안내문을 분석하지 못했어요. 다시 시도해주세요." },
      { status: 502 },
    );
  }

  let geminiJson: unknown;
  try {
    geminiJson = await geminiRes.json();
  } catch {
    return NextResponse.json(
      { error: "분석 결과를 이해하지 못했어요. 다시 시도해주세요." },
      { status: 502 },
    );
  }

  const text = (
    geminiJson as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    }
  )?.candidates?.[0]?.content?.parts?.[0]?.text;

  if (typeof text !== "string") {
    return NextResponse.json(
      { error: "분석 결과를 이해하지 못했어요. 다시 시도해주세요." },
      { status: 502 },
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripCodeFence(text));
  } catch {
    return NextResponse.json(
      { error: "분석 결과를 이해하지 못했어요. 다시 시도해주세요." },
      { status: 502 },
    );
  }

  // isSchoolDoc 거절은 하지 않음 — 자필 알림장까지 최대한 분석
  // (모델이 false를 줘도 응답을 정상화해 화면에 보여준다)

  if (!hasValidShape(parsed)) {
    return NextResponse.json(
      { error: "분석 결과를 이해하지 못했어요. 다시 시도해주세요." },
      { status: 502 },
    );
  }

  return NextResponse.json(normalizeAnalyzeResponse(parsed as AnalyzeResponse, lang), {
    status: 200,
  });
}
