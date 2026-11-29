import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, of, shareReplay } from 'rxjs';
import { RubySegment } from './grammar.service';

// Một câu trong phần 言語知識（文字・語彙）của đề thi thật (dựng bởi convert_exam_quiz.py)
export interface ExamOption {
  text: string;
  note: string;          // nghĩa / lý do đúng sai
  ruby?: RubySegment[];
}

export interface ExamQuestion {
  id: string;
  exam: string;          // '2019-07'
  examLabel: string;     // 'Tháng 7/2019'
  mondai: number;        // 1..5
  no: number;
  question: string;
  questionRuby: RubySegment[];
  questionRubyRevealed?: RubySegment[]; // 問題1: có cả cách đọc của phần gạch chân
  options: ExamOption[];
  answer: number;        // 0-based
  word: string;
  reading: string;
  translation: string;
  explanation: string;
  paraphrase?: string;
}

export interface ExamPaper {
  exam: string;
  label: string;
  year: number;
  questions: ExamQuestion[];
}

// Tên phần thi, lời dẫn như đề JLPT, và thời gian làm bài chuẩn của phần 文字・語彙 N3
export const MONDAI_INFO: { [m: number]: { label: string; vi: string; instruction: string } } = {
  1: { label: '問題１　漢字読み', vi: 'Đọc Kanji', instruction: '＿＿＿のことばの読み方として最もよいものを、１・２・３・４から一つえらびなさい。' },
  2: { label: '問題２　表記', vi: 'Viết Kanji', instruction: '＿＿＿のことばを漢字で書くとき、最もよいものを、１・２・３・４から一つえらびなさい。' },
  3: { label: '問題３　文脈規定', vi: 'Điền từ', instruction: '（　　）に入れるのに最もよいものを、１・２・３・４から一つえらびなさい。' },
  4: { label: '問題４　言い換え類義', vi: 'Từ gần nghĩa', instruction: '＿＿＿に意味が最も近いものを、１・２・３・４から一つえらびなさい。' },
  5: { label: '問題５　用法', vi: 'Cách dùng từ', instruction: 'つぎのことばの使い方として最もよいものを、１・２・３・４から一つえらびなさい。' }
};
export const EXAM_MINUTES = 30;

@Injectable({
  providedIn: 'root'
})
export class ExamService {
  private http = inject(HttpClient);

  private questions$ = this.http.get<ExamQuestion[]>('assets/n3_exam_vocab.json').pipe(
    catchError(err => {
      console.error('Không tải được đề thi:', err);
      return of([] as ExamQuestion[]);
    }),
    shareReplay(1)
  );

  // Hiện chỉ có đề N3; cấp độ khác trả về rỗng
  getPapers(level: string): Observable<ExamPaper[]> {
    return this.questions$.pipe(map(questions => {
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
}
