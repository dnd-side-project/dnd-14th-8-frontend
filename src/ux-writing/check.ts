import type { Copy, Where } from "./collect";
import { missingGlyphs, toastWidth } from "./toast-width";

interface AvoidCheck {
  type: "avoid";
  patterns: string[];
  where: string[];
  /** 이 예외의 allow에 적힌 문구는 통과시킨다. */
  exceptRef?: string;
}
interface MustMatchCheck {
  type: "mustMatch";
  pattern: string;
  where: string[];
}
interface AttachedAuxiliaryCheck {
  type: "attachedAuxiliary";
  where: string[];
}
interface MaxToastWidthCheck {
  type: "maxToastWidth";
  px: number;
  where: string[];
}
interface AddEditDoneCheck {
  type: "addEditDone";
  titlePattern: string;
  buttonPattern: string;
}
/** 고칠 말. find를 replace로 바꾸거나(정규식, $1 사용 가능), 띄어 쓴 "주세요", "보세요"를 붙인다. */
export type Fix = { find: string; replace: string } | { type: "joinAuxiliary" };

export type Check =
  | AvoidCheck
  | MustMatchCheck
  | AttachedAuxiliaryCheck
  | MaxToastWidthCheck
  | AddEditDoneCheck;

export interface Rule {
  id: string;
  group: string;
  rule?: string;
  use?: string;
  avoid?: string;
  why: string;
  source: string[];
  auto: "full" | "position" | "partial" | "none";
  example?: string;
  note?: string;
  check?: Check;
  fixes?: Fix[];
  examples?: {
    bad: { text: string; where: Where }[];
    good: { text: string; where: Where }[];
  };
}

export interface RuleException {
  id: string;
  text: string;
  why: string;
  source: string[];
  note?: string;
  allow?: { file: string; text: string }[];
}

export interface Violation {
  rule: string;
  file: string;
  line: number;
  text: string;
  start?: number;
  end?: number;
  /** 규칙 파일의 fixes를 적용한 문구. 고칠 말이 없거나 바뀌지 않으면 없다. */
  fix?: string;
}

const inWhere = (copy: Copy, where: string[]) =>
  where.includes("*") || where.includes(copy.where);

const SPACED_AUXILIARY = /([가-힣]+) (주세요|보세요)/g;

/** 연결어미 "-아/-어"가 붙은 꼴로만 쓰이는 끝 글자. */
const CONNECTIVE_ENDINGS = new Set(["해", "돼", "봐", "놔", "써"]);

/** "해"로 끝나지만 동사가 아닌 시간 명사. */
const YEAR_NOUNS = new Set([
  "올해",
  "새해",
  "지난해",
  "이듬해",
  "그해",
  "첫해",
  "매해",
]);

/**
 * 끝 글자를 보고 "-아/-어"가 붙은 본용언인지 정한다.
 * 해, 돼, 봐, 놔, 써와 받침 없이 ㅕ, ㅝ로 끝나는 글자(려, 쳐, 줘, 워 등)만 본용언으로 본다.
 * 대명사 "뭐"와 올해, 새해처럼 "해"로 끝나는 시간 명사는 뺀다("뭐 보세요", "올해 주세요").
 * 가, 와, 게, 께, 테, 서, 화, 개처럼 조사(친구가, 친구와, 친구에게, 친구한테, 여기서)나
 * 명사(영화, 개)의 끝 글자와 같은 글자는 구분할 수 없으므로 잡지도 고치지도 않는다.
 * 그래서 "찾아 보세요", "골라 주세요", "보내 주세요"는 놓친다.
 */
function endsWithConnective(word: string): boolean {
  if (word === "뭐" || YEAR_NOUNS.has(word)) return false;
  const syllable = word.slice(-1);
  if (CONNECTIVE_ENDINGS.has(syllable)) return true;
  const code = syllable.charCodeAt(0) - 0xac00;
  const hasFinal = code % 28 !== 0;
  const vowel = Math.floor(code / 28) % 21;
  return !hasFinal && (vowel === 6 || vowel === 14);
}

/** "해 주세요", "기다려 보세요"처럼 본용언과 "주세요", "보세요"를 띄어 쓴 곳을 찾는다. */
function hasSpacedAuxiliary(text: string): boolean {
  for (const match of text.matchAll(SPACED_AUXILIARY)) {
    if (endsWithConnective(match[1])) return true;
  }
  return false;
}

/** 규칙의 fixes를 차례로 적용한다. 바뀌지 않으면 null이다. */
export function suggestFix(rule: Rule, text: string): string | null {
  if (!rule.fixes) return null;
  let next = text;
  for (const fix of rule.fixes) {
    if ("type" in fix) {
      next = next.replace(SPACED_AUXILIARY, (all, word: string, aux: string) =>
        hasSpacedAuxiliary(all) ? `${word}${aux}` : all,
      );
    } else {
      next = next.replace(new RegExp(fix.find, "g"), fix.replace);
    }
  }
  return next === text ? null : next;
}

/** 변수 자리가 있는 문구는 들어갈 값을 몰라 너비를 계산할 수 없다. */
export const hasPlaceholder = (text: string) => /\{[^}]*\}/.test(text);

/** 변수 자리를 뺀 고정 부분. 고정 부분의 글자는 Pretendard에 있는지 확인할 수 있다. */
export const withoutPlaceholders = (text: string) =>
  text.replace(/\{[^}]*\}/g, "");

/** 규칙 하나로 문구들을 검사한다. */
export function checkRule(
  rule: Rule,
  copies: Copy[],
  exceptions: RuleException[],
  root: string,
): Violation[] {
  const check = rule.check;
  if (!check) return [];
  const violation = (copy: Copy): Violation => {
    const fix = suggestFix(rule, copy.text);
    return {
      rule: rule.id,
      file: copy.file,
      line: copy.line,
      text: copy.text,
      ...(copy.start !== undefined ? { start: copy.start, end: copy.end } : {}),
      ...(fix ? { fix } : {}),
    };
  };

  if (check.type === "addEditDone") {
    const title = new RegExp(check.titlePattern);
    const button = new RegExp(check.buttonPattern);
    const addEditFiles = new Set(
      copies
        .filter((copy) => copy.screenTitle && title.test(copy.text))
        .map((copy) => copy.file),
    );
    return copies
      .filter(
        (copy) =>
          copy.where === "bottomButton" &&
          addEditFiles.has(copy.file) &&
          button.test(copy.text),
      )
      .map(violation);
  }

  const targets = copies.filter((copy) => inWhere(copy, check.where));

  if (check.type === "avoid") {
    const patterns = check.patterns.map((pattern) => new RegExp(pattern));
    const allowed =
      exceptions.find((item) => item.id === check.exceptRef)?.allow ?? [];
    return targets
      .filter((copy) => patterns.some((pattern) => pattern.test(copy.text)))
      .filter(
        (copy) =>
          !allowed.some(
            (allow) => allow.file === copy.file && allow.text === copy.text,
          ),
      )
      .map(violation);
  }
  if (check.type === "mustMatch") {
    const pattern = new RegExp(check.pattern);
    return targets.filter((copy) => !pattern.test(copy.text)).map(violation);
  }
  if (check.type === "attachedAuxiliary") {
    return targets
      .filter((copy) => hasSpacedAuxiliary(copy.text))
      .map(violation);
  }
  return targets
    .filter(
      (copy) =>
        missingGlyphs(root, withoutPlaceholders(copy.text)).length > 0 ||
        (!hasPlaceholder(copy.text) &&
          toastWidth(root, copy.text, copy.where !== "toast.message") >
            check.px),
    )
    .map(violation);
}

/** 모든 규칙으로 문구들을 검사한다. */
export function checkCopies(
  rules: Rule[],
  copies: Copy[],
  exceptions: RuleException[],
  root: string,
): Violation[] {
  return rules.flatMap((rule) => checkRule(rule, copies, exceptions, root));
}

/** 예전 위반 목록과 비교할 때 쓰는 열쇠. 줄 번호는 코드가 움직이면 바뀌므로 넣지 않는다. */
export const violationKey = (item: Omit<Violation, "line">) =>
  `${item.rule}\t${item.file}\t${item.text}`;
