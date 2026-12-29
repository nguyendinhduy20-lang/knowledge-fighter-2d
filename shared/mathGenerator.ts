import { mulberry32 } from './rng';
import type { Difficulty, Question } from './types';

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

function shuffleInPlace<T>(rng: () => number, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Builds 4 strictly unique, realistic integer answer choices with plausible traps
 * (wrong operator precedence, sign-flip, same-last-digit ±10, near ±1/±2 misses)
 * so players must actually compute rather than guess by magnitude or last digit.
 */
function buildMathOptions(
  rng: () => number,
  ans: number,
  traps: number[] = [],
): { options: [string, string, string, string]; correctIndex: number } {
  const chosen = new Set<number>([ans]);
  const minAllowed = ans >= 0 ? 0 : ans - Math.max(20, Math.abs(ans));
  const maxSpan = Math.max(25, Math.round(Math.abs(ans) * 0.65) + 12);

  // 1) Prefer domain-specific plausible traps first (order-of-ops, sign flips, etc.)
  const cleanTraps = traps.filter(
    (v) =>
      Number.isInteger(v) &&
      v !== ans &&
      v >= minAllowed &&
      Math.abs(v - ans) <= maxSpan,
  );
  shuffleInPlace(rng, cleanTraps);
  for (const t of cleanTraps) {
    if (chosen.size >= 4) break;
    chosen.add(t);
  }

  // 2) Fill remaining slots with calibrated near-misses (mixing same-last-digit ±10 and ±1/±2/±3)
  const nearOffsets =
    Math.abs(ans) >= 40
      ? [-10, 10, -2, 2, -1, 1, -20, 20, -3, 3, -5, 5, -4, 4, -8, 8, -12, 12]
      : Math.abs(ans) >= 15
        ? [-1, 1, -2, 2, -10, 10, -3, 3, -4, 4, -5, 5, -6, 6]
        : [-1, 1, -2, 2, -3, 3, -4, 4, 5, -5, 6, 7];

  const pool = [...nearOffsets];
  shuffleInPlace(rng, pool);
  for (const d of pool) {
    if (chosen.size >= 4) break;
    const cand = ans + d;
    if (cand >= minAllowed && cand !== ans) chosen.add(cand);
  }

  // Deterministic fallback if needed
  let step = 1;
  while (chosen.size < 4) {
    if (ans + step >= minAllowed) chosen.add(ans + step);
    if (chosen.size < 4 && ans - step >= minAllowed) chosen.add(ans - step);
    step++;
  }

  const values = shuffleInPlace(rng, Array.from(chosen).slice(0, 4));
  const correctIndex = values.indexOf(ans);
  return {
    options: [String(values[0]), String(values[1]), String(values[2]), String(values[3])],
    correctIndex,
  };
}

interface GeneratedRaw {
  subjectId: string;
  subjectName: string;
  question: string;
  signature: string;
  answer: number;
  traps: number[];
  explanation: string;
}

function genEasy(rng: () => number): GeneratedRaw {
  const kind = randInt(rng, 0, 4);

  if (kind === 0) {
    // Cộng nhẩm 2 chữ số
    const a = randInt(rng, 14, 89);
    const b = randInt(rng, 9, 78);
    const ans = a + b;
    return {
      subjectId: 'cong_nham',
      subjectName: 'Cộng nhẩm',
      question: `Tính nhẩm nhanh: ${a} + ${b} = ?`,
      signature: `add:${a}:${b}`,
      answer: ans,
      traps: [ans - 10, ans + 10, ans - 1, ans + 1, ans + 2],
      explanation: `${a} + ${b} = ${ans}.`,
    };
  }

  if (kind === 1) {
    // Trừ nhẩm 2 số
    const a = randInt(rng, 38, 125);
    const b = randInt(rng, 12, Math.min(89, a - 7));
    const ans = a - b;
    return {
      subjectId: 'tru_nham',
      subjectName: 'Trừ nhẩm',
      question: `Tính nhẩm nhanh: ${a} − ${b} = ?`,
      signature: `sub:${a}:${b}`,
      answer: ans,
      traps: [ans - 10, ans + 10, ans - 1, ans + 1, ans - 2],
      explanation: `${a} − ${b} = ${ans}.`,
    };
  }

  if (kind === 2) {
    // Nhân nhẩm (bảng cửu chương mở rộng)
    const a = randInt(rng, 3, 14);
    const b = randInt(rng, 3, a <= 9 ? 12 : 9);
    const ans = a * b;
    return {
      subjectId: 'nhan_nham',
      subjectName: 'Nhân nhẩm',
      question: `Tính nhẩm nhanh: ${a} × ${b} = ?`,
      signature: `mul:${a}:${b}`,
      answer: ans,
      traps: [ans - a, ans + a, ans - b, ans + b, ans + 10, ans - 10],
      explanation: `${a} × ${b} = ${ans}.`,
    };
  }

  if (kind === 3) {
    // Chia hết gọn
    const d = randInt(rng, 3, 12);
    const q = randInt(rng, 4, 15);
    const dividend = d * q;
    return {
      subjectId: 'chia_nham',
      subjectName: 'Chia nhẩm',
      question: `Tính nhẩm nhanh: ${dividend} ÷ ${d} = ?`,
      signature: `div:${dividend}:${d}`,
      answer: q,
      traps: [q - 1, q + 1, q - 2, q + 2, q + 3],
      explanation: `${dividend} ÷ ${d} = ${q} (vì ${d} × ${q} = ${dividend}).`,
    };
  }

  // Cộng/trừ tròn chục nhanh
  const base = randInt(rng, 11, 35) * 10;
  const delta = randInt(rng, 3, 18) * 5;
  const isAdd = rng() < 0.55;
  const ans = isAdd ? base + delta : base - delta;
  const op = isAdd ? '+' : '−';
  return {
    subjectId: 'tinh_nhanh',
    subjectName: 'Tính nhẩm nhanh',
    question: `Tính nhẩm nhanh: ${base} ${op} ${delta} = ?`,
    signature: `rnd:${op}:${base}:${delta}`,
    answer: ans,
    traps: [ans + 10, ans - 10, ans + 5, ans - 5, ans + 20],
    explanation: `${base} ${op} ${delta} = ${ans}.`,
  };
}

function genMedium(rng: () => number): GeneratedRaw {
  const kind = randInt(rng, 0, 6);

  if (kind === 0) {
    // Cộng/trừ 3 chữ số
    const isAdd = rng() < 0.5;
    if (isAdd) {
      const a = randInt(rng, 115, 485);
      const b = randInt(rng, 68, 349);
      const ans = a + b;
      return {
        subjectId: 'tinh_nham_nang_cao',
        subjectName: 'Tính nhẩm nâng cao',
        question: `Tính kết quả: ${a} + ${b} = ?`,
        signature: `madd:${a}:${b}`,
        answer: ans,
        traps: [ans - 10, ans + 10, ans - 100, ans + 100, ans - 1, ans + 1],
        explanation: `${a} + ${b} = ${ans}.`,
      };
    }
    const a = randInt(rng, 240, 650);
    const b = randInt(rng, 75, a - 45);
    const ans = a - b;
    return {
      subjectId: 'tinh_nham_nang_cao',
      subjectName: 'Tính nhẩm nâng cao',
      question: `Tính kết quả: ${a} − ${b} = ?`,
      signature: `msub:${a}:${b}`,
      answer: ans,
      traps: [ans - 10, ans + 10, ans - 20, ans + 20, ans - 1, ans + 1],
      explanation: `${a} − ${b} = ${ans}.`,
    };
  }

  if (kind === 1) {
    // Nhân / chia số lớn hơn
    if (rng() < 0.55) {
      const a = randInt(rng, 13, 29);
      const b = randInt(rng, 4, 9);
      const ans = a * b;
      return {
        subjectId: 'nhan_chia_nham',
        subjectName: 'Nhân chia nhẩm',
        question: `Tính nhanh: ${a} × ${b} = ?`,
        signature: `mmul:${a}:${b}`,
        answer: ans,
        traps: [ans - a, ans + a, ans - b, ans + b, ans - 10, ans + 10],
        explanation: `${a} × ${b} = ${ans}.`,
      };
    }
    const d = randInt(rng, 6, 15);
    const q = randInt(rng, 11, 24);
    const dividend = d * q;
    return {
      subjectId: 'nhan_chia_nham',
      subjectName: 'Nhân chia nhẩm',
      question: `Tính nhanh: ${dividend} ÷ ${d} = ?`,
      signature: `mdiv:${dividend}:${d}`,
      answer: q,
      traps: [q - 1, q + 1, q - 2, q + 2, q + 10],
      explanation: `${dividend} ÷ ${d} = ${q}.`,
    };
  }

  if (kind === 2) {
    // Thứ tự phép tính: a + b × c (trap: (a + b) × c)
    const a = randInt(rng, 8, 45);
    const b = randInt(rng, 3, 12);
    const c = randInt(rng, 3, 9);
    const prod = b * c;
    const ans = a + prod;
    const wrongLeftToRight = (a + b) * c;
    return {
      subjectId: 'hon_hop_2',
      subjectName: 'Hỗn hợp phép tính',
      question: `Tính giá trị biểu thức: ${a} + ${b} × ${c} = ?`,
      signature: `m_addmul:${a}:${b}:${c}`,
      answer: ans,
      traps: [wrongLeftToRight, ans + c, ans - c, ans + 10, ans - 10],
      explanation: `Nhân trước, cộng sau: ${b} × ${c} = ${prod}, rồi ${a} + ${prod} = ${ans}.`,
    };
  }

  if (kind === 3) {
    // Thứ tự phép tính: a × b − c hoặc a − N ÷ d
    if (rng() < 0.5) {
      const a = randInt(rng, 6, 16);
      const b = randInt(rng, 4, 9);
      const prod = a * b;
      const c = randInt(rng, 7, Math.min(48, prod - 6));
      const ans = prod - c;
      return {
        subjectId: 'hon_hop_2',
        subjectName: 'Hỗn hợp phép tính',
        question: `Tính giá trị biểu thức: ${a} × ${b} − ${c} = ?`,
        signature: `m_mulsub:${a}:${b}:${c}`,
        answer: ans,
        traps: [prod + c, ans + 10, ans - 10, ans + a, ans - a],
        explanation: `${a} × ${b} = ${prod}, sau đó ${prod} − ${c} = ${ans}.`,
      };
    }
    const d = randInt(rng, 3, 9);
    const q = randInt(rng, 4, 14);
    const dividend = d * q;
    const a = randInt(rng, q + 15, q + 85);
    const ans = a - q;
    return {
      subjectId: 'hon_hop_2',
      subjectName: 'Hỗn hợp phép tính',
      question: `Tính giá trị biểu thức: ${a} − ${dividend} ÷ ${d} = ?`,
      signature: `m_subdiv:${a}:${dividend}:${d}`,
      answer: ans,
      traps: [a + q, ans - d, ans + d, ans - 10, ans + 10],
      explanation: `Chia trước, trừ sau: ${dividend} ÷ ${d} = ${q}, rồi ${a} − ${q} = ${ans}.`,
    };
  }

  if (kind === 4) {
    // Dấu ngoặc cơ bản: (a + b) × c hoặc (a − b) × c
    const isAdd = rng() < 0.5;
    const a = randInt(rng, 12, 35);
    const b = randInt(rng, 4, isAdd ? 24 : a - 4);
    const inner = isAdd ? a + b : a - b;
    const c = randInt(rng, 2, 7);
    const ans = inner * c;
    const op = isAdd ? '+' : '−';
    const noParenTrap = isAdd ? a + b * c : a - b * c;
    return {
      subjectId: 'hon_hop_2',
      subjectName: 'Hỗn hợp phép tính',
      question: `Tính giá trị biểu thức: (${a} ${op} ${b}) × ${c} = ?`,
      signature: `m_paren:${op}:${a}:${b}:${c}`,
      answer: ans,
      traps: [noParenTrap, ans + c, ans - c, ans + 10, ans - 10],
      explanation: `Tính trong ngoặc trước: ${a} ${op} ${b} = ${inner}, rồi ${inner} × ${c} = ${ans}.`,
    };
  }

  if (kind === 5) {
    // Tìm X cộng/trừ 1 bước
    const form = randInt(rng, 0, 2);
    if (form === 0) {
      const x = randInt(rng, 18, 95);
      const b = randInt(rng, 15, 85);
      const rhs = x + b;
      return {
        subjectId: 'tim_x_co_ban',
        subjectName: 'Tìm ẩn số X',
        question: `Tìm x biết: x + ${b} = ${rhs}`,
        signature: `fx_add:${b}:${rhs}`,
        answer: x,
        traps: [rhs + b, x - 10, x + 10, x - 1, x + 1],
        explanation: `x = ${rhs} − ${b} = ${x}.`,
      };
    }
    if (form === 1) {
      const x = randInt(rng, 16, 85);
      const r = randInt(rng, 14, 75);
      const a = x + r;
      return {
        subjectId: 'tim_x_co_ban',
        subjectName: 'Tìm ẩn số X',
        question: `Tìm x biết: ${a} − x = ${r}`,
        signature: `fx_sub1:${a}:${r}`,
        answer: x,
        traps: [a + r, x - 10, x + 10, x - 2, x + 2],
        explanation: `x = ${a} − ${r} = ${x}.`,
      };
    }
    const b = randInt(rng, 17, 79);
    const r = randInt(rng, 19, 88);
    const x = b + r;
    return {
      subjectId: 'tim_x_co_ban',
      subjectName: 'Tìm ẩn số X',
      question: `Tìm x biết: x − ${b} = ${r}`,
      signature: `fx_sub2:${b}:${r}`,
      answer: x,
      traps: [Math.abs(r - b), x - 10, x + 10, x - 1, x + 1],
      explanation: `x = ${r} + ${b} = ${x}.`,
    };
  }

  // Tìm X nhân/chia 1 bước
  const form = randInt(rng, 0, 2);
  if (form === 0) {
    const a = randInt(rng, 4, 12);
    const x = randInt(rng, 5, 19);
    const p = a * x;
    return {
      subjectId: 'tim_x_co_ban',
      subjectName: 'Tìm ẩn số X',
      question: `Tìm x biết: x × ${a} = ${p}`,
      signature: `fx_mul:${a}:${p}`,
      answer: x,
      traps: [x - 1, x + 1, x - 2, x + 2, p - a],
      explanation: `x = ${p} ÷ ${a} = ${x}.`,
    };
  }
  if (form === 1) {
    const d = randInt(rng, 4, 11);
    const q = randInt(rng, 6, 18);
    const x = d * q;
    return {
      subjectId: 'tim_x_co_ban',
      subjectName: 'Tìm ẩn số X',
      question: `Tìm x biết: x ÷ ${d} = ${q}`,
      signature: `fx_div1:${d}:${q}`,
      answer: x,
      traps: [x - d, x + d, x - q, x + q, d + q],
      explanation: `x = ${q} × ${d} = ${x}.`,
    };
  }
  const x = randInt(rng, 4, 14);
  const q = randInt(rng, 4, 14);
  const N = x * q;
  return {
    subjectId: 'tim_x_co_ban',
    subjectName: 'Tìm ẩn số X',
    question: `Tìm x biết: ${N} ÷ x = ${q}`,
    signature: `fx_div2:${N}:${q}`,
    answer: x,
    traps: [x - 1, x + 1, x - 2, x + 2, q],
    explanation: `x = ${N} ÷ ${q} = ${x}.`,
  };
}

function genHard(rng: () => number): GeneratedRaw {
  const kind = randInt(rng, 0, 7);

  if (kind === 0) {
    // Biểu thức hỗn hợp 3 phép tính có ngoặc: (a + b) × c − d
    const a = randInt(rng, 12, 34);
    const b = randInt(rng, 8, 26);
    const c = randInt(rng, 3, 8);
    const prod = (a + b) * c;
    const d = randInt(rng, 11, Math.min(75, prod - 10));
    const ans = prod - d;
    return {
      subjectId: 'bieu_thuc_hon_hop',
      subjectName: 'Biểu thức hỗn hợp',
      question: `Tính giá trị biểu thức: (${a} + ${b}) × ${c} − ${d} = ?`,
      signature: `h_p1:${a}:${b}:${c}:${d}`,
      answer: ans,
      traps: [a + b * c - d, prod + d, ans + 10, ans - 10, ans + c],
      explanation: `(${a} + ${b}) = ${a + b}; ${a + b} × ${c} = ${prod}; ${prod} − ${d} = ${ans}.`,
    };
  }

  if (kind === 1) {
    // Trộn nhân, chia, cộng, trừ: a × b − (q×k) ÷ k + e
    const a = randInt(rng, 7, 19);
    const b = randInt(rng, 4, 9);
    const k = randInt(rng, 3, 9);
    const q = randInt(rng, 4, 14);
    const divN = k * q;
    const e = randInt(rng, 7, 36);
    const ans = a * b - q + e;
    return {
      subjectId: 'bieu_thuc_hon_hop',
      subjectName: 'Biểu thức hỗn hợp',
      question: `Tính giá trị biểu thức: ${a} × ${b} − ${divN} ÷ ${k} + ${e} = ?`,
      signature: `h_mix4:${a}:${b}:${divN}:${k}:${e}`,
      answer: ans,
      traps: [a * b - q - e, a * b + q + e, ans + 10, ans - 10, ans + k],
      explanation: `${a} × ${b} = ${a * b}; ${divN} ÷ ${k} = ${q}; kết quả = ${a * b} − ${q} + ${e} = ${ans}.`,
    };
  }

  if (kind === 2) {
    // Chia chia ngoặc nhân: N ÷ (a + b) × c
    const a = randInt(rng, 3, 9);
    const b = randInt(rng, 3, 9);
    const sum = a + b;
    const q = randInt(rng, 4, 14);
    const N = sum * q;
    const c = randInt(rng, 3, 9);
    const ans = q * c;
    return {
      subjectId: 'bieu_thuc_hon_hop',
      subjectName: 'Biểu thức hỗn hợp',
      question: `Tính giá trị biểu thức: ${N} ÷ (${a} + ${b}) × ${c} = ?`,
      signature: `h_divp:${N}:${a}:${b}:${c}`,
      answer: ans,
      traps: [ans + c, ans - c, ans + q, ans - q, ans + 10],
      explanation: `(${a} + ${b}) = ${sum}; ${N} ÷ ${sum} = ${q}; ${q} × ${c} = ${ans}.`,
    };
  }

  if (kind === 3) {
    // Tính nhanh phân phối: k × a + k × b (với a + b tròn chục 10/20/25/50)
    const targetSum = pick(rng, [10, 20, 25, 30, 50]);
    const a = randInt(rng, 2, targetSum - 2);
    const b = targetSum - a;
    const k = randInt(rng, 6, 24);
    const ans = k * targetSum;
    return {
      subjectId: 'tinh_nhanh_thong_minh',
      subjectName: 'Tính nhanh thông minh',
      question: `Tính nhanh: ${k} × ${a} + ${k} × ${b} = ?`,
      signature: `h_dist:${k}:${a}:${b}`,
      answer: ans,
      traps: [ans + k, ans - k, ans + 10, ans - 10, ans + targetSum],
      explanation: `Đặt thừa số chung: ${k} × (${a} + ${b}) = ${k} × ${targetSum} = ${ans}.`,
    };
  }

  if (kind === 4) {
    // Tìm X 2 bước: a × x + b = rhs hoặc a × x − b = rhs
    const a = randInt(rng, 3, 9);
    const x = randInt(rng, 4, 22);
    const b = randInt(rng, 7, 45);
    const isAdd = rng() < 0.5;
    const rhs = isAdd ? a * x + b : a * x - b;
    const op = isAdd ? '+' : '−';
    const signTrap = Math.round((isAdd ? rhs + b : rhs - b) / a);
    return {
      subjectId: 'tim_x_nang_cao',
      subjectName: 'Tìm X nâng cao',
      question: `Tìm x biết: ${a} × x ${op} ${b} = ${rhs}`,
      signature: `hx_lin:${a}:${op}:${b}:${rhs}`,
      answer: x,
      traps: [signTrap, x - 1, x + 1, x - 2, x + 2, x + 3],
      explanation: `${a} × x = ${rhs} ${isAdd ? '−' : '+'} ${b} = ${a * x} ⇒ x = ${a * x} ÷ ${a} = ${x}.`,
    };
  }

  if (kind === 5) {
    // Tìm X có ngoặc: (x + b) × a = rhs hoặc (x − b) ÷ d = q
    if (rng() < 0.55) {
      const a = randInt(rng, 3, 8);
      const x = randInt(rng, 5, 24);
      const b = randInt(rng, 4, 19);
      const rhs = (x + b) * a;
      return {
        subjectId: 'tim_x_nang_cao',
        subjectName: 'Tìm X nâng cao',
        question: `Tìm x biết: (x + ${b}) × ${a} = ${rhs}`,
        signature: `hx_pmul:${b}:${a}:${rhs}`,
        answer: x,
        traps: [x + b, x + 2 * b, x - 1, x + 1, x + 2],
        explanation: `x + ${b} = ${rhs} ÷ ${a} = ${x + b} ⇒ x = ${x + b} − ${b} = ${x}.`,
      };
    }
    const d = randInt(rng, 3, 8);
    const q = randInt(rng, 5, 16);
    const b = randInt(rng, 4, 24);
    const x = q * d + b;
    return {
      subjectId: 'tim_x_nang_cao',
      subjectName: 'Tìm X nâng cao',
      question: `Tìm x biết: (x − ${b}) ÷ ${d} = ${q}`,
      signature: `hx_pdiv:${b}:${d}:${q}`,
      answer: x,
      traps: [q * d - b, q * d, x + d, x - d, x + 10],
      explanation: `x − ${b} = ${q} × ${d} = ${q * d} ⇒ x = ${q * d} + ${b} = ${x}.`,
    };
  }

  if (kind === 6) {
    // Tìm X gộp hệ số hoặc trừ ẩn: a × x + b × x = rhs hoặc M − a × x = r
    if (rng() < 0.5) {
      const a = randInt(rng, 2, 7);
      const b = randInt(rng, 2, 7);
      const x = randInt(rng, 4, 18);
      const rhs = (a + b) * x;
      return {
        subjectId: 'tim_x_nang_cao',
        subjectName: 'Tìm X nâng cao',
        question: `Tìm x biết: ${a} × x + ${b} × x = ${rhs}`,
        signature: `hx_comb:${a}:${b}:${rhs}`,
        answer: x,
        traps: [x - 1, x + 1, x - 2, x + 2, x + 3],
        explanation: `(${a} + ${b}) × x = ${rhs} ⇒ ${a + b} × x = ${rhs} ⇒ x = ${x}.`,
      };
    }
    const a = randInt(rng, 3, 8);
    const x = randInt(rng, 4, 16);
    const r = randInt(rng, 12, 48);
    const M = a * x + r;
    return {
      subjectId: 'tim_x_nang_cao',
      subjectName: 'Tìm X nâng cao',
      question: `Tìm x biết: ${M} − ${a} × x = ${r}`,
      signature: `hx_rev:${M}:${a}:${r}`,
      answer: x,
      traps: [Math.round((M + r) / a), x - 1, x + 1, x - 2, x + 2],
      explanation: `${a} × x = ${M} − ${r} = ${a * x} ⇒ x = ${a * x} ÷ ${a} = ${x}.`,
    };
  }

  // Lũy thừa & Tìm X bậc 2 dương gọn
  if (rng() < 0.5) {
    const a = randInt(rng, 5, 13);
    const b = randInt(rng, 3, 9);
    const c = randInt(rng, 3, 9);
    const ans = a * a + b * c;
    return {
      subjectId: 'luy_thua_nham',
      subjectName: 'Lũy thừa & Biểu thức',
      question: `Tính giá trị biểu thức: ${a}² + ${b} × ${c} = ?`,
      signature: `h_sq:${a}:${b}:${c}`,
      answer: ans,
      traps: [a * 2 + b * c, a * a - b * c, ans + 10, ans - 10, ans + a],
      explanation: `${a}² = ${a * a}; ${b} × ${c} = ${b * c}; tổng = ${a * a} + ${b * c} = ${ans}.`,
    };
  }
  const x = randInt(rng, 4, 14);
  const b = randInt(rng, 8, 45);
  const rhs = x * x + b;
  return {
    subjectId: 'luy_thua_nham',
    subjectName: 'Lũy thừa & Tìm X',
    question: `Tìm số tự nhiên x biết: x² + ${b} = ${rhs}`,
    signature: `hx_sq:${b}:${rhs}`,
    answer: x,
    traps: [x - 1, x + 1, x - 2, x + 2, x * 2],
    explanation: `x² = ${rhs} − ${b} = ${x * x} ⇒ x = ${x} (vì ${x} × ${x} = ${x * x}).`,
  };
}

/**
 * Generates a fresh, guaranteed-valid, non-repeating procedural Math question
 * for the requested combat difficulty (`easy` | `medium` | `hard`).
 */
export function generateMathQuestion(
  difficulty: Difficulty,
  rng: () => number,
  usedSignatures: Set<string>,
  seq: number,
): Question {
  let raw: GeneratedRaw | null = null;
  for (let tries = 0; tries < 40; tries++) {
    const candidate =
      difficulty === 'hard'
        ? genHard(rng)
        : difficulty === 'medium'
          ? genMedium(rng)
          : genEasy(rng);
    if (!usedSignatures.has(candidate.signature)) {
      usedSignatures.add(candidate.signature);
      raw = candidate;
      break;
    }
  }
  if (!raw) {
    // Guaranteed fallback if ever exhausted
    const a = randInt(rng, 10, 99);
    const b = randInt(rng, 10, 99);
    raw = {
      subjectId: 'tinh_nham',
      subjectName: 'Tính nhẩm',
      question: `Tính nhẩm: ${a} + ${b} = ?`,
      signature: `fb:${seq}:${a}:${b}`,
      answer: a + b,
      traps: [a + b - 10, a + b + 10, a + b + 1],
      explanation: `${a} + ${b} = ${a + b}.`,
    };
    usedSignatures.add(raw.signature);
  }

  const { options, correctIndex } = buildMathOptions(rng, raw.answer, raw.traps);
  return {
    id: `math_${difficulty}_${seq}_${raw.signature.replace(/[^a-z0-9]/gi, '_')}`,
    theme: 'math',
    subject_id: raw.subjectId,
    subject_name: raw.subjectName,
    region: null,
    difficulty,
    question: raw.question,
    options,
    correct_index: correctIndex,
    explanation: raw.explanation,
  };
}

/** Utility helper to generate a deterministic batch of Math questions (e.g. for tests/previews). */
export function generateMathBatch(count: number, seed = Date.now()): Question[] {
  const rng = mulberry32(seed);
  const used = new Set<string>();
  const diffs: Difficulty[] = ['easy', 'medium', 'hard'];
  const out: Question[] = [];
  for (let i = 0; i < count; i++) {
    out.push(generateMathQuestion(diffs[i % diffs.length], rng, used, i + 1));
  }
  return out;
}
