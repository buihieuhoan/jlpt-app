// Tiện ích cho giao diện "tờ đề JLPT" (class .jlpt-* trong styles.scss), dùng chung cho mọi màn làm bài

export type PaperOptionState = 'idle' | 'chosen' | 'correct' | 'wrong' | 'dim';

/** '問題１　漢字読み' -> '問題１' (nhãn đóng khung như đề in) */
export function mondaiTag(label: string): string {
  return label.split('　')[0];
}

/** Phương án ngắn (≤4 ký tự, không bị xuống dòng) xếp 4 cột như đề thật, vừa thì 2 cột, dài thì 1 cột */
export function optionCols(texts: string[]): string {
  const longest = Math.max(0, ...texts.map(t => t.length));
  if (longest <= 4) return 'grid-cols-2 sm:grid-cols-4';
  if (longest <= 16) return 'sm:grid-cols-2';
  return '';
}

/** Vòng tròn số: tô đen khi chọn (như phiếu trả lời), xanh/đỏ khi đã xem đáp án */
export function bubbleClass(state: PaperOptionState | string): string {
  switch (state) {
    case 'chosen': return 'is-marked';
    case 'correct': return 'is-correct';
    case 'wrong': return 'is-wrong';
    default: return '';
  }
}
