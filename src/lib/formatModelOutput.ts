/**
 * モデル出力の生テキストを表示用に整形する純粋関数。
 *
 * モデルは簡体字や見出しのゆれを含むことがあるため、表示前に必ず
 * formatModelOutput を通す。整形に失敗した場合は null を返し、
 * 呼び出し側が元のテキストをそのまま表示する（try/catchで守る）。
 */

/** 語単位の置換表（先に適用する） */
const WORD_REPLACEMENTS: Array<[string, string]> = [
  ['发现', '発見'],
  ['关系', '関係'],
  ['倾向', '傾向'],
  ['价值', '価値'],
  ['观察', '観察'],
  ['记录', '記録'],
  ['经验', '経験'], ['确信', '確信'],
  ['活动', '活動'],
  ['机会', '機会'],
  ['朋友', '友達'],
  ['学习', '学習'],
  ['邻居', '近所の人'],
  ['笔记', 'ノート'],
];

/** 文字単位の置換表（語単位で置けなかった残りを拾う） */
const CHAR_REPLACEMENTS: Record<string, string> = {
  习: '習',
  乐: '楽',
  观: '観',
  录: '録',
  经: '経',
  验: '験',
  动: '動',
  机: '機',
  关: '関',
  倾: '傾',
  值: '値',
  现: '現',
  发: '発',
  邻: '隣',
};

/** 正式な4見出し */
export const IDEA_LINK_SECTIONS = [
  '新しい体験から見えたこと',
  '昔のアイデアとの関係',
  '発展した新しいアイデア',
  '確信度と不確実性',
] as const;

export type IdeaLinkSectionKey = (typeof IDEA_LINK_SECTIONS)[number];

export interface FormattedIdeaLinkSections {
  '新しい体験から見えたこと': string;
  '昔のアイデアとの関係': string;
  '発展した新しいアイデア': string;
  '確信度と不確実性': string;
}

/** 見出しのゆれを正式見出しへ吸収する対応表 */
const HEADING_ALIASES: Array<{ pattern: RegExp; canonical: IdeaLinkSectionKey }> = [
  {
    pattern: /^気づき$|^体験から見えたこと$|^新しい体験から見えたこと$/,
    canonical: '新しい体験から見えたこと',
  },
  {
    pattern: /^過去のアイデアとの関係$|^昔のアイデアとの関係$|^つながり$|^関係$/,
    canonical: '昔のアイデアとの関係',
  },
  {
    pattern: /^新しいアイデア$|^新しいアイデア（提案）$|^発展した新しいアイデア$|^提案$/,
    canonical: '発展した新しいアイデア',
  },
  {
    pattern: /^確信度$|^不確実性$|^確信度と不確実性$/,
    canonical: '確信度と不確実性',
  },
];

/** 見出し行の装飾（#, ##, 番号、【】, コロン等）を除去した見出し候補を返す */
function headingCandidate(line: string): string | null {
  const stripped = line
    .replace(/^#{1,6}\s*/, '')
    .replace(/^[【（(]?[0-9０-９①-⑩一二三四]+\s*[)）]?\s*[.．、]?\s*/, '')
    .replace(/【\s*|\s*】/g, '')
    .replace(/\s*[：:]\s*$/, '')
    .trim();
  if (!stripped || stripped.length > 40) return null;
  return stripped;
}

function replaceSimplified(text: string): string {
  let result = text;
  for (const [from, to] of WORD_REPLACEMENTS) {
    result = result.split(from).join(to);
  }
  result = result.replace(
    /[习乐观录经验动机关倾值现发邻]/g,
    (ch) => CHAR_REPLACEMENTS[ch] ?? ch,
  );
  return result;
}

/**
 * モデルの生テキストを4見出しへ整形する。
 * 4見出しのどれかが見つからない・例外が出た場合は null を返し、
 * 呼び出し側に元のテキスト表示へフォールバックさせる。
 */
export function formatModelOutput(
  rawText: string,
): FormattedIdeaLinkSections | null {
  try {
    const normalized = replaceSimplified(rawText);
    const lines = normalized
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const sections: Partial<FormattedIdeaLinkSections> = {};
    let current: IdeaLinkSectionKey | null = null;

    for (const line of lines) {
      const candidate = headingCandidate(line);
      if (candidate) {
        const alias = HEADING_ALIASES.find((entry) =>
          entry.pattern.test(candidate),
        );
        if (alias) {
          current = alias.canonical;
          continue;
        }
      }
      if (current) {
        sections[current] = sections[current]
          ? `${sections[current]}\n${line}`
          : line;
      }
    }

    const complete = IDEA_LINK_SECTIONS.every(
      (key) => (sections[key] ?? '').trim().length > 0,
    );
    if (!complete) return null;
    return sections as FormattedIdeaLinkSections;
  } catch {
    return null;
  }
}

/** 整形済み本文を行ごとの配列にして返す。表示用。 */
export function sectionLines(section: string): string[] {
  return section
    .split('\n')
    .map((line) => line.replace(/^-\s*/, '').trim())
    .filter(Boolean);
}
