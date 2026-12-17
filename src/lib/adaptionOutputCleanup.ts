/**
* Adaptionモデル出力の表示前整形。
*
* 学習データ由来で簡体字や見出しの誤記が混ざる場合に備え、
* 画面へ出す文字列だけを日本語寄りへ寄せる。完全な中国語→日本語変換では
* なく、アプリでよく使う語と、簡体字として判別しやすい文字だけを扱う。
* 日本語でも使う字（属・疑・体など）は置換表に入れず、IDにも適用しない。
*/

const PHRASE_REPLACEMENTS: ReadonlyArray<readonly [string, string]> = [
// アプリの核になる語。単漢字置換より先に語として直す。
['归属', '帰属'],
['怀疑', '懐疑'],
['体验', '体験'],
['经验', '経験'],
['关系', '関係'],
['发现', '発見'],
['变化', '変化'],
['不确定性', '不確実性'],
['确信度', '確信度'],
['确信', '確信'],
['确定', '確定'],
['实际', '実際'],
['实现', '実現'],
['认识', '認識'],
['学习', '学習'],
['选择', '選択'],
['适合', '適する'],
['应该', 'すべき'],
['构成', '構成'],
['结构', '構造'],
['连接', 'つながり'],
['联系', 'つながり'],
['倾向', '傾向'],
['证据', '根拠'],
['根据', '根拠'],
['理由', '理由'],
['想法', 'アイデア'],
['创意', 'アイデア'],
['行动', '行動'],
['开始', '開始'],
['继续', '継続'],
['尝试', '試す'],
['记录', '記録'],
['过去', '過去'],
['未来', '未来'],
['现在', '現在'],
['时间', '時間'],
['他们', '彼ら'],
['她们', '彼女たち'],
['我们', '私たち'],
['你们', 'あなたたち'],
['这个', 'これ'],
['那个', 'あれ'],
['这些', 'これら'],
['那些', 'あれら'],
['什么', '何'],
['为什么', 'なぜ'],
['怎么', 'どう'],
['可以', 'できる'],
['没有', 'ない'],
['不是', 'ではない'],
['但是', 'しかし'],
['因为', 'なぜなら'],
['所以', 'そのため'],
['如果', 'もし'],
['已经', 'すでに'],
['还是', 'やはり'],
['还有', 'さらに'],
['这样', 'このように'],
['那样', 'そのように'],
];

const CHARACTER_REPLACEMENTS: Readonly<Record<string, string>> = {
归: '帰',
怀: '懐',
验: '験',
关: '関',
现: '現',
变: '変',
确: '確',
实: '実',
应: '応',
该: '該',
这: 'これ',
个: '個',
们: 'たち',
时: '時',
间: '間',
还: 'まだ',
过: '過',
进: '進',
远: '遠',
运: '運',
达: '達',
选: '選',
适: '適',
构: '構',
认: '認',
识: '識',
说: '説',
语: '語',
读: '読',
写: '書',
听: '聴',
见: '見',
觉: '覚',
学: '学',
习: '習',
乐: '楽',
爱: '愛',
国: '国',
图: '図',
书: '書',
电: '電',
话: '話',
车: '車',
马: '馬',
龙: '竜',
难: '難',
易: '易',
简单: '簡単',
复杂: '複雑',
杂: '雑',
续: '続',
试: '試',
记: '記',
录: '録',
来: '来',
去: '去',
对: '対',
从: '従',
为: '為',
与: '与',
产: '産',
业: '業',
务: '務',
员: '員',
责: '責',
质: '質',
资: '資',
源: '源',
环: '環',
境: '境',
价: '価',
值: '値',
势: '勢',
态: '態',
观: '観',
点: '点',
线: '線',
网: '網',
络: '絡',
团: '団',
队: '隊',
协: '協',
帮: '助',
助: '助',
让: 'させる',
给: '与える',
讲: '話',
谈: '談',
问: '問',
题: '題',
答: '答',
错: '誤',
误: '誤',
真: '真',
假: '偽',
强: '強',
弱: '弱',
长: '長',
短: '短',
高: '高',
低: '低',
新: '新',
旧: '旧',
轻: '軽',
重: '重',
快: '速',
慢: '遅',
早: '早',
晚: '遅',
近: '近',
内: '内',
外: '外',
前: '前',
后: '後',
上: '上',
下: '下',
左: '左',
右: '右',
};

/**
* 簡体字混入を表示用文字列から取り除く。
* 失敗しても元の文字列を返す前提で、呼び出し側は例外処理を増やさなくてよい。
*/
export function cleanupAdaptionText(value: string): string {
try {
let result = value;
for (const [from, to] of PHRASE_REPLACEMENTS) {
result = result.split(from).join(to);
}
result = Array.from(result, (char) => CHARACTER_REPLACEMENTS[char]?? char).join('');
return result;
} catch {
return value;
}
}

const HEADING_ALIASES: Readonly<Record<string, string>> = {
つながりの全体像: 'overview',
全体像: 'overview',
リンク一覧: 'links',
つながり一覧: 'links',
関係一覧: 'links',
結ばなかった記録と理由: 'unlinked',
結ばなかった記録: 'unlinked',
背景にある傾向: 'tendency',
背景にある傾向仮説: 'tendency',
傾向仮説: 'tendency',
発見: 'discovery',
新しい体験から見えたこと: 'newExperience',
新しい経験から見えたこと: 'newExperience',
昔のアイデアとの関係: 'ideaRelation',
過去のアイデアとの関係: 'ideaRelation',
発展した新しいアイデア: 'idea',
新しいアイデア: 'idea',
アイデア: 'idea',
確信度と不確実性: 'uncertainty',
変化度と不変化性: 'uncertainty',
確信度: 'uncertainty',
不確実性: 'uncertainty',
根拠: 'evidence',
理由: 'reason',
最初の一歩: 'firstStep',
次の一歩: 'firstStep',
その他: 'other',
};

function normalizeHeadingKey(value: string): string {
return cleanupAdaptionText(value)
.replace(/^[\s#>*\-・●○■□]+/, '')
.replace(/^\d+\s*[.)．、:：-]\s*/, '')
.replace(/^[］\]]$/, '')
.replace(/[（(]仮説[）)]$/, '仮説')
.replace(/[\s\u3000:：。．.、,，\-ー―]/g, '')
.trim();
}

/** 見出しの表記ゆれ・誤記を、内部で扱うセクション名へ寄せる。 */
export function normalizeAdaptionHeading(value: string): string | undefined {
const key = normalizeHeadingKey(value);
if (!key) return undefined;
if (HEADING_ALIASES[key]) return HEADING_ALIASES[key];

// 「変化度と不変化性」のような近い誤記や、番号・補足付き見出しを吸収する。
if (/不変化性|不確実性|確信度/.test(key)) return 'uncertainty';
if (/発展.*アイデア|新しいアイデア/.test(key)) return 'idea';
if (/アイデアとの関係/.test(key)) return 'ideaRelation';
if (/新しい.*から見えたこと/.test(key)) return 'newExperience';
if (/結ばなかった/.test(key)) return 'unlinked';
if (/背景.*傾向|傾向.*仮説/.test(key)) return 'tendency';
if (/リンク一覧|つながり一覧/.test(key)) return 'links';
if (/全体像/.test(key)) return 'overview';
if (/最初の一歩|次の一歩/.test(key)) return 'firstStep';
return undefined;
}

export interface AdaptionHeadingSection {
key: string;
heading: string;
body: string;
}

/**
* 見出し文章形式をセクションへ分ける。
* 認識できない見出しや前文は `other` として残し、内容を落とさない。
*/
export function parseAdaptionHeadingSections(text: string): AdaptionHeadingSection[] {
const cleaned = cleanupAdaptionText(text).replace(/\r\n?/g, '\n');
const sections: AdaptionHeadingSection[] = [];
let current: AdaptionHeadingSection = { key: 'other', heading: 'その他', body: ''};

const pushCurrent = () => {
const body = current.body.trim();
if (body || current.key!== 'other') {
sections.push({...current, body});
}
};

for (const rawLine of cleaned.split('\n')) {
const line = rawLine.trim();
const headingCandidate = line
.replace(/^#{1,6}\s*/, '')
.replace(/^\*\*(.+)\*\*$/, '$1')
.trim();
const inlineMatch = headingCandidate.match(/^([^:：]{2,40})[:：]\s*(.*)$/);
const headingText = inlineMatch ? inlineMatch[1] : headingCandidate;
const normalizedKey = normalizeHeadingKey(headingText);
const headingLike =
  /^#{1,6}\s/.test(line) ||
  /^\*\*.+\*\*$/.test(line) ||
  /^\d+\s*[.)．、:：-]/.test(headingCandidate) ||
  /^[【［[]/.test(headingCandidate) ||
  Boolean(inlineMatch) ||
  Boolean(HEADING_ALIASES[normalizedKey]);
const key = headingLike ? normalizeAdaptionHeading(headingText) : undefined;

if (key) {
pushCurrent();
current = {
key,
heading: cleanupAdaptionText(headingText),
body: inlineMatch?.[2]? `${inlineMatch[2]}\n`: '',
};
continue;
}

current.body += `${rawLine}\n`;
}
pushCurrent();
return sections.filter((section) => section.body.trim() || section.key!== 'other');
}
