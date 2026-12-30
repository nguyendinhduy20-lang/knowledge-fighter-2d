import type { Language } from './i18n';

export type UgcReportReason = 'profanity' | 'hate_speech' | 'spam_scam' | 'inappropriate_name';

export interface UgcReportReasonOption {
  id: UgcReportReason;
  labelVi: string;
  labelEn: string;
}

export const UGC_REPORT_REASONS: UgcReportReasonOption[] = [
  {
    id: 'profanity',
    labelVi: 'Ngôn từ thô tục / Xúc phạm',
    labelEn: 'Profanity / Harassment',
  },
  {
    id: 'hate_speech',
    labelVi: 'Thù ghét / Phân biệt / Đe dọa',
    labelEn: 'Hate Speech / Threats',
  },
  {
    id: 'spam_scam',
    labelVi: 'Spam / Đường link lừa đảo / Quảng cáo',
    labelEn: 'Spam / Scam Links / Ads',
  },
  {
    id: 'inappropriate_name',
    labelVi: 'Tên hiển thị không phù hợp',
    labelEn: 'Inappropriate Display Name',
  },
];

export type ModerationAction = 'allow' | 'masked' | 'blocked';
export type ModerationCategory = 'scam_url' | 'hate_speech' | 'threat' | 'profanity';

export interface ModerationResult {
  action: ModerationAction;
  text: string;
  notice?: string;
  matchedCategory?: ModerationCategory;
}

/** Remove zero-width & control characters often used to bypass text filters. */
function stripInvisibleChars(input: string): string {
  return input
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
}

/** Strip Vietnamese diacritics to ASCII lowercase for secondary phrase checks. */
function toAsciiLower(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase();
}

/** Collapse 3+ repeated characters (e.g. "fuuuuck" -> "fuck", "shiiiit" -> "shit"). */
function collapseStretched(input: string): string {
  return input.replace(/(.)\1{2,}/gu, '$1');
}

/** Normalize leetspeak inside a single word token. */
function deLeetWord(word: string): string {
  return toAsciiLower(word)
    .replace(/0/g, 'o')
    .replace(/[1!|]/g, 'i')
    .replace(/3/g, 'e')
    .replace(/[4@]/g, 'a')
    .replace(/[5$]/g, 's')
    .replace(/7/g, 't')
    .replace(/[*_]/g, '');
}

/** Boundary-safe regex builder (Unicode letter/number boundaries so "class" or "assassin" never match "ass"). */
function makeBoundaryRegex(pattern: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, 'giu');
}

// ---------------------------------------------------------------------------
// 1. SEVERE BLOCKLIST — Messages matching these are BLOCKED outright
// ---------------------------------------------------------------------------

const SCAM_URL_PATTERNS: RegExp[] = [
  /https?:\/\/\S+/i,
  /\bwww\.[a-z0-9-]+(?:\.[a-z]{2,})+/i,
  /\b(?:bit\.ly|tinyurl\.com|t\.me|telegram\.me|zalo\.me|discord\.gg|discord\.com\/invite|goo\.gl|rb\.gy|shorturl\.at)\/\S*/i,
  /\b[a-z0-9-]{2,}\.(?:xyz|top|click|gq|tk|ml|cf|ru|vip|win|bet|club)\b/i,
  makeBoundaryRegex(
    'hack\\s*(?:kc|coin|know\\s*coin|game|acc)|nạp\\s*lậu|nap\\s*lau|bán\\s*acc|ban\\s*acc|mua\\s*acc|mod\\s*apk|cheat\\s*engine|free\\s*(?:coins?|kc)\\s*(?:here|link|at)',
  ),
];

const SEVERE_HATE_PATTERNS: RegExp[] = [
  // English severe racial/homophobic/sexual-violence slurs (including obfuscation)
  makeBoundaryRegex(
    'n[i1!l][g9]{2,}[e3a@][r5]?s?|f[a4@][g9]{2,}[o0]t?s?|k[i1!]ke?s?|ch[i1!]nks?|sp[i1!]cs?|w[e3]tb[a4@]cks?|tr[a4@]nn(?:y|ies)|r[e3]t[a4@]rd(?:ed|s)?|n[a4@]z[i1!]s?|p[e3]d[o0]ph[i1!]l[e3]s?|r[a4@]p[i1!]st?s?',
  ),
  // Spaced-out slur evasion (e.g. "n.i.g.g.e.r", "n i g g a")
  /(?<![\p{L}\p{N}])n[\s._*-]+i[\s._*-]+g[\s._*-]+g[\s._*-]+[ea](?:[\s._*-]+r)?(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])f[\s._*-]+a[\s._*-]+g[\s._*-]+g[\s._*-]+o[\s._*-]+t(?![\p{L}\p{N}])/iu,
  // Vietnamese severe hate speech, regional slurs, sexual violence
  makeBoundaryRegex(
    'súc\\s*vật|suc\\s*vat|đồ\\s*súc\\s*sinh|do\\s*suc\\s*sinh|chó\\s*đẻ|cho\\s*de|bắc\\s*kỳ\\s*chó|bac\\s*ky\\s*cho|nam\\s*kỳ\\s*chó|nam\\s*ky\\s*cho|bake\\s*chó|bake\\s*cho|namke\\s*chó|namke\\s*cho|hiếp\\s*dâm|hiep\\s*dam|cưỡng\\s*hiếp|cuong\\s*hiep|ấu\\s*dâm|au\\s*dam|địt\\s*cả\\s*nhà|dit\\s*ca\\s*nha|đụ\\s*cả\\s*nhà|du\\s*ca\\s*nha',
  ),
];

const SEVERE_THREAT_PATTERNS: RegExp[] = [
  makeBoundaryRegex(
    'kill\\s+your\\s*self|go\\s+kill\\s+your\\s*self|kys|go\\s+die|commit\\s+suicide|hang\\s+your\\s*self|i\\s+will\\s+kill\\s+you|im\\s+gonna\\s+kill\\s+you|shoot\\s+you\\s+dead',
  ),
  makeBoundaryRegex(
    'tự\\s*tử\\s*đi|tu\\s*tu\\s*di|đi\\s*chết\\s*đi|di\\s*chet\\s*di|mày\\s*chết\\s*đi|may\\s*chet\\s*di|cả\\s*nhà\\s*mày\\s*chết|ca\\s*nha\\s*may\\s*chet|tao\\s*giết\\s*mày|tao\\s*giet\\s*may|giết\\s*cả\\s*nhà|giet\\s*ca\\s*nha|đập\\s*chết\\s*mày|dap\\s*chet\\s*may',
  ),
];

// ---------------------------------------------------------------------------
// 2. MILD / MODERATE PROFANITY — Replaced with "***" + warning to sender
// ---------------------------------------------------------------------------

/** Multi-word & spaced-evasion profanity phrases (masked as a whole span). */
const MILD_PHRASE_PATTERNS: RegExp[] = [
  // Spaced/dotted evasion (EN + VI)
  /(?<![\p{L}\p{N}])f[\s._*-]+u[\s._*-]+c[\s._*-]+k(?:[\s._*-]*(?:e[\s._*-]*r|i[\s._*-]*n[\s._*-]*g|e[\s._*-]*d))?(?![\p{L}\p{N}])/giu,
  /(?<![\p{L}\p{N}])s[\s._*-]+h[\s._*-]+[i1!][\s._*-]+t(?![\p{L}\p{N}])/giu,
  /(?<![\p{L}\p{N}])b[\s._*-]+[i1!][\s._*-]+t[\s._*-]+c[\s._*-]+h(?![\p{L}\p{N}])/giu,
  /(?<![\p{L}\p{N}])[dđ][\s._*-]+m(?![\p{L}\p{N}])/giu,
  /(?<![\p{L}\p{N}])[dđ][\s._*-]+c[\s._*-]+m(?![\p{L}\p{N}])/giu,
  /(?<![\p{L}\p{N}])[dđ][\s._*-]+k[\s._*-]+m(?![\p{L}\p{N}])/giu,
  /(?<![\p{L}\p{N}])v[\s._*-]+c[\s._*-]+l(?![\p{L}\p{N}])/giu,
  /(?<![\p{L}\p{N}])l[\s._*-]+[oồô0][\s._*-]+n(?![\p{L}\p{N}])/giu,
  /(?<![\p{L}\p{N}])c[\s._*-]+[aặă4][\s._*-]+c(?![\p{L}\p{N}])/giu,
  // Vietnamese multi-word profanity (both accented and unambiguous unaccented phrases)
  makeBoundaryRegex(
    [
      'địt\\s+con\\s+mẹ',
      'dit\\s+con\\s+me',
      'đụ\\s+con\\s+mẹ',
      'du\\s+con\\s+me',
      'địt\\s+mẹ',
      'dit\\s+me',
      'đụ\\s+mẹ',
      'du\\s+me',
      'đụ\\s+má',
      'đù\\s+má',
      'du\\s+ma',
      'vãi\\s+lồn',
      'vai\\s+lon',
      'vãi\\s+cặc',
      'vai\\s+cac',
      'vãi\\s+đái',
      'vãi\\s+cứt',
      'cái\\s+lồn',
      'cai\\s+lon',
      'con\\s+cặc',
      'con\\s+cac',
      'đầu\\s+buồi',
      'dau\\s+buoi',
      'mặt\\s+lồn',
      'mat\\s+lon',
      'mặt\\s+cặc',
      'mat\\s+cac',
      'hãm\\s+lồn',
      'ham\\s+lon',
      'ngu\\s+lồn',
      'ngu\\s+lon',
      'ngu\\s+vãi',
      'ngu\\s+vl',
      'ngu\\s+vcl',
      'óc\\s+chó',
      'oc\\s+cho',
      'khốn\\s+nạn',
      'khon\\s+nan',
      'mất\\s+dạy',
      'mat\\s+day',
      'đồ\\s+ngu',
      'do\\s+ngu',
      'thằng\\s+ngu',
      'thang\\s+ngu',
      'con\\s+ngu',
      'con\\s+đĩ',
      'con\\s+di',
      'đồ\\s+điếm',
      'do\\s+diem',
      'mẹ\\s+mày',
      'me\\s+may',
      'bố\\s+mày',
      'bo\\s+may',
      'cút\\s+mẹ',
      'cut\\s+me',
      'chết\\s+tiệt',
      'chet\\s+tiet',
      'đéo\\s+cần',
      'deo\\s+me',
    ].join('|'),
  ),
  // English multi-word profanity
  makeBoundaryRegex(
    'son\\s+of\\s+a\\s+bitch|piece\\s+of\\s+shit|shut\\s+the\\s+fuck\\s+up|fuck\\s+you|fuck\\s+off|go\\s+fuck\\s+yourself|bull\\s+shit|dumb\\s+ass|jack\\s+ass',
  ),
];

/** Exact accented Vietnamese single-word swears (avoids false positives on "các", "lớn", "buổi", "đủ", "đèo"). */
const VI_ACCENTED_WORDS = new Set([
  'địt',
  'đụ',
  'lồn',
  'cặc',
  'buồi',
  'đéo',
  'đĩ',
  'đỉ',
  'cứt',
  'đm',
  'đmm',
  'đcm',
  'đkm',
  'đcmm',
  'đù',
]);

/** Unambiguous ASCII / leetspeak / teen-code single words (EN + VI). */
const UNIVERSAL_BAD_WORDS = new Set([
  // Vietnamese unambiguous slang / teen-code
  'dm',
  'dmm',
  'dcm',
  'dkm',
  'dcmm',
  'vcl',
  'vkl',
  'vl',
  'vlon',
  'clm',
  'clmm',
  'cmm',
  'clgt',
  'dit',
  'djt',
  'ditme',
  'djtme',
  'dume',
  'duma',
  'lonz',
  'loz',
  'cc',
  // English profanity (word-bounded so "class", "assassin", "dickens" never trigger)
  'fuck',
  'fucker',
  'fuckers',
  'fucking',
  'fucked',
  'fucks',
  'fck',
  'fuk',
  'fuking',
  'motherfucker',
  'motherfucking',
  'shit',
  'shits',
  'shitty',
  'bullshit',
  'dipshit',
  'bitch',
  'bitches',
  'bitchy',
  'ass',
  'asshole',
  'assholes',
  'arsehole',
  'dumbass',
  'jackass',
  'bastard',
  'bastards',
  'cunt',
  'cunts',
  'dick',
  'dicks',
  'dickhead',
  'cock',
  'cocks',
  'cocksucker',
  'pussy',
  'slut',
  'sluts',
  'whore',
  'whores',
  'blowjob',
  'handjob',
  'porn',
  'pornhub',
  'hentai',
  'wtf',
  'stfu',
  'gtfo',
]);

/** Exact leet-evasion tokens like "l0n", "c4c", "f*ck", "sh1t", "b1tch". */
const LEET_EXACT_TOKENS = new Set(['l0n', 'c4c', 'd1t', 'f4ck', 'fucc', 'phuck', 'sh1t', 'b1tch', 'a55hole', 'f*ck', 'sh*t', 'b*tch']);

function isBadSingleWord(originalToken: string): boolean {
  const lower = originalToken.toLowerCase();
  const collapsedExact = collapseStretched(lower);

  if (VI_ACCENTED_WORDS.has(lower) || VI_ACCENTED_WORDS.has(collapsedExact)) {
    return true;
  }

  if (LEET_EXACT_TOKENS.has(lower)) {
    return true;
  }

  // Only check ASCII / leetspeak profanity when token does NOT carry safe Vietnamese diacritics
  // (e.g. "các", "lớn", "buổi", "đủ", "đèo" have diacritics and are NOT in VI_ACCENTED_WORDS -> safe!)
  const hasVietnameseDiacritic = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i.test(lower);
  if (!hasVietnameseDiacritic) {
    const deLeet = deLeetWord(lower);
    const deLeetCollapsed = collapseStretched(deLeet);
    if (UNIVERSAL_BAD_WORDS.has(lower) || UNIVERSAL_BAD_WORDS.has(deLeet) || UNIVERSAL_BAD_WORDS.has(deLeetCollapsed)) {
      return true;
    }
    // Check obfuscated English words with internal punctuation like "f*ck" or "f_u_c_k"
    const alphaOnly = deLeet.replace(/[^a-z]/g, '');
    const alphaCollapsed = collapseStretched(alphaOnly);
    if (
      alphaOnly.length >= 4 &&
      (UNIVERSAL_BAD_WORDS.has(alphaOnly) || UNIVERSAL_BAD_WORDS.has(alphaCollapsed))
    ) {
      return true;
    }
  }

  return false;
}

function noticeFor(category: ModerationCategory, lang: Language): string {
  if (lang === 'en') {
    switch (category) {
      case 'scam_url':
        return 'Message blocked: links, ads, and account trading are not allowed in lobby chat.';
      case 'hate_speech':
        return 'Message blocked: hate speech and discriminatory slurs violate Community Guidelines.';
      case 'threat':
        return 'Message blocked: threats or self-harm language are strictly prohibited.';
      case 'profanity':
        return 'Some inappropriate words were masked (***) to keep the arena friendly.';
    }
  }
  switch (category) {
    case 'scam_url':
      return 'Tin nhắn bị chặn: không cho phép gửi đường link, quảng cáo hoặc mua bán/hack tài khoản.';
    case 'hate_speech':
      return 'Tin nhắn bị chặn: ngôn từ thù ghét hoặc xúc phạm nặng vi phạm Tiêu chuẩn Cộng đồng.';
    case 'threat':
      return 'Tin nhắn bị chặn: nghiêm cấm lời đe dọa hoặc xúi giục gây hại.';
    case 'profanity':
      return 'Một số từ ngữ chưa phù hợp đã được tự động che (***) để giữ phòng đấu văn minh.';
  }
}

/**
 * Moderates a chat message in both Vietnamese and English:
 * - Severe content (scam URLs, hate speech/slurs, threats) -> `blocked`
 * - Mild/moderate profanity -> `masked` (offending spans replaced with `***`)
 * - Clean messages -> `allow`
 */
export function moderateChatMessage(raw: string, lang: Language = 'vi'): ModerationResult {
  const cleaned = stripInvisibleChars(String(raw || ''))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);

  if (!cleaned) {
    return { action: 'allow', text: '' };
  }

  const collapsedCheck = collapseStretched(cleaned);
  const asciiCheck = collapseStretched(toAsciiLower(cleaned));

  // 1) Block scam/phishing URLs & account-hack ads
  for (const re of SCAM_URL_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(cleaned) || re.test(asciiCheck)) {
      return {
        action: 'blocked',
        text: '',
        matchedCategory: 'scam_url',
        notice: noticeFor('scam_url', lang),
      };
    }
  }

  // 2) Block severe hate speech & slurs
  for (const re of SEVERE_HATE_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(cleaned) || re.test(collapsedCheck) || re.test(asciiCheck)) {
      return {
        action: 'blocked',
        text: '',
        matchedCategory: 'hate_speech',
        notice: noticeFor('hate_speech', lang),
      };
    }
  }

  // 3) Block threats & self-harm
  for (const re of SEVERE_THREAT_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(cleaned) || re.test(collapsedCheck) || re.test(asciiCheck)) {
      return {
        action: 'blocked',
        text: '',
        matchedCategory: 'threat',
        notice: noticeFor('threat', lang),
      };
    }
  }

  // 4) Mask mild/moderate profanity (phrases first, then individual tokens)
  let masked = cleaned;
  let didMask = false;

  for (const re of MILD_PHRASE_PATTERNS) {
    re.lastIndex = 0;
    const next = masked.replace(re, '***');
    if (next !== masked) {
      didMask = true;
      masked = next;
    }
  }

  // Token-by-token check preserving punctuation & spacing
  masked = masked.replace(/[\p{L}\p{N}*_@!$]+/gu, (token) => {
    if (token === '***') return token;
    if (isBadSingleWord(token)) {
      didMask = true;
      return '***';
    }
    return token;
  });

  if (didMask) {
    return {
      action: 'masked',
      text: masked,
      matchedCategory: 'profanity',
      notice: noticeFor('profanity', lang),
    };
  }

  return { action: 'allow', text: cleaned };
}

/**
 * Sanitizes a player display name against severe/profane UGC rules while preserving normal VI/EN names.
 */
export function sanitizeDisplayName(raw: string, fallback = 'Võ Sĩ Tri Thức'): string {
  const cleaned = stripInvisibleChars(String(raw || ''))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 32);
  if (!cleaned) return fallback;

  const mod = moderateChatMessage(cleaned, 'vi');
  if (mod.action === 'blocked') return fallback;
  if (mod.action === 'masked') {
    const stripped = mod.text.replace(/\*+/g, '').trim();
    return stripped.length >= 2 ? mod.text.slice(0, 32) : fallback;
  }
  return cleaned;
}
