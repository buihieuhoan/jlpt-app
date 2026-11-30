import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, combineLatest, map, of, shareReplay } from 'rxjs';
import { RubySegment } from './grammar.service';

export type ExamSection = 'vocab' | 'grammar';

// Một câu trong đề thi thật (dựng bởi convert_exam_quiz.py / convert_exam_grammar.py)
export interface ExamOption {
  text: string;
  note: string;          // nghĩa / lý do đúng sai
  ruby?: RubySegment[];
}

// Đoạn văn của 問題3 phần 文法 (chỗ trống là segment có `gap`)
export interface ExamPassage {
  intro: string;
  title: string;
  author: string;
  ruby: RubySegment[];
  translation: string;
}

export interface ExamQuestion {
  id: string;
  section: ExamSection;  // gán khi tải
  exam: string;          // '2019-07'
  examLabel: string;     // 'Tháng 7/2019'
  mondai: number;
  no: number;
  question: string;
  questionRuby: RubySegment[];
  questionRubyRevealed?: RubySegment[]; // 文字・語彙 問題1: có cả cách đọc của phần gạch chân
  options: ExamOption[];
  answer: number;        // 0-based
  translation: string;
  explanation: string;
  // 文字・語彙
  word?: string;
  reading?: string;
  paraphrase?: string;
  // 文法
  grammar?: string;
  grammarVi?: string;
  lesson?: string;       // buổi tương ứng trong mục Ngữ pháp của app
  full?: string;         // câu hoàn chỉnh (để đọc / xem lại)
  order?: number[];      // 問題2: chỉ số phương án theo thứ tự ô 1-4
  gapFill?: { [gap: string]: string }; // 問題3: chữ điền vào chỗ trống khi đã trả lời
  passage?: ExamPassage; // 問題3: gán khi tải
}

export interface ExamPaper {
  exam: string;
  label: string;
  year: number;
  questions: ExamQuestion[];
}

export interface MondaiInfo {
  label: string;
  vi: string;
  instruction: string;
}

export interface ExamSectionInfo {
  key: ExamSection;
  label: string;
  vi: string;
  minutes: number;       // thời gian thi thử
  mondai: number[];
  info: { [m: number]: MondaiInfo };
}

// Tên phần thi, lời dẫn như đề JLPT, thời gian làm bài
export const EXAM_SECTIONS: { [s in ExamSection]: ExamSectionInfo } = {
  vocab: {
    key: 'vocab', label: '文字・語彙', vi: 'Từ vựng – Kanji', minutes: 30, mondai: [1, 2, 3, 4, 5],
    info: {
      1: { label: '問題１　漢字読み', vi: 'Đọc Kanji', instruction: '＿＿＿のことばの読み方として最もよいものを、１・２・３・４から一つえらびなさい。' },
      2: { label: '問題２　表記', vi: 'Viết Kanji', instruction: '＿＿＿のことばを漢字で書くとき、最もよいものを、１・２・３・４から一つえらびなさい。' },
      3: { label: '問題３　文脈規定', vi: 'Điền từ', instruction: '（　　）に入れるのに最もよいものを、１・２・３・４から一つえらびなさい。' },
      4: { label: '問題４　言い換え類義', vi: 'Từ gần nghĩa', instruction: '＿＿＿に意味が最も近いものを、１・２・３・４から一つえらびなさい。' },
      5: { label: '問題５　用法', vi: 'Cách dùng từ', instruction: 'つぎのことばの使い方として最もよいものを、１・２・３・４から一つえらびなさい。' }
    }
  },
  grammar: {
    key: 'grammar', label: '文法', vi: 'Ngữ pháp', minutes: 20, mondai: [1, 2, 3],
    info: {
      1: { label: '問題１　文法形式の判断', vi: 'Chọn ngữ pháp', instruction: 'つぎの文の（　　）に入れるのに最もよいものを、１・２・３・４から一つえらびなさい。' },
      2: { label: '問題２　文の組み立て', vi: 'Sắp xếp câu', instruction: 'つぎの文の　★　に入る最もよいものを、１・２・３・４から一つえらびなさい。' },
      3: { label: '問題３　文章の文法', vi: 'Ngữ pháp đoạn văn', instruction: 'つぎの文章を読んで、文章全体の内容を考えて、（　）の中に入る最もよいものを、１・２・３・４から一つえらびなさい。' }
    }
  }
};

export function mondaiInfo(q: ExamQuestion): MondaiInfo {
  return EXAM_SECTIONS[q.section].info[q.mondai];
}

interface GrammarAsset {
  questions: ExamQuestion[];
  passages: { [exam: string]: ExamPassage };
}

@Injectable({
  providedIn: 'root'
})
export class ExamService {
  private http = inject(HttpClient);

  private vocab$ = this.http.get<ExamQuestion[]>('assets/n3_exam_vocab.json').pipe(
    map(qs => qs.map(q => ({ ...q, section: 'vocab' as const }))),
    catchError(err => {
      console.error('Không tải được đề thi 文字・語彙:', err);
      return of([] as ExamQuestion[]);
    }),
    shareReplay(1)
  );

  private grammar$ = this.http.get<GrammarAsset>('assets/n3_exam_grammar.json').pipe(
    map(data => data.questions.map(q => ({
      ...q,
      section: 'grammar' as const,
      passage: q.mondai === 3 ? data.passages[q.exam] : undefined
    }))),
    catchError(err => {
      console.error('Không tải được đề thi 文法:', err);
      return of([] as ExamQuestion[]);
    }),
    shareReplay(1)
  );

  // Hiện chỉ có đề N3; cấp độ khác trả về rỗng
  getPapers(level: string, section: ExamSection = 'vocab'): Observable<ExamPaper[]> {
    return (section === 'grammar' ? this.grammar$ : this.vocab$).pipe(map(questions => {
      if (level !== 'N3') return [];
      const byExam = new Map<string, ExamQuestion[]>();
      questions.forEach(q => {
        if (!byExam.has(q.exam)) byExam.set(q.exam, []);
        byExam.get(q.exam)!.push(q);
      });
      return Array.from(byExam.entries())
        .sort(([a], [b]) => b.localeCompare(a)) // mới nhất trước
        .map(([exam, qs]) => ({
          exam,
          label: qs[0].examLabel,
          year: +exam.slice(0, 4),
          questions: qs.sort((a, b) => a.no - b.no)
        }));
    }));
  }

  // Số đề / số câu của mọi phần thi (hiện trên thẻ danh mục)
  getStats(level: string): Observable<{ papers: number; questions: number }> {
    return combineLatest([this.getPapers(level, 'vocab'), this.getPapers(level, 'grammar')]).pipe(
      map(([v, g]) => ({
        papers: new Set([...v, ...g].map(p => p.exam)).size,
        questions: [...v, ...g].reduce((sum, p) => sum + p.questions.length, 0)
      }))
    );
  }
}
