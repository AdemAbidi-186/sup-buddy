import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { tokenize } from '../../rag-client/rag-client.service';
import { DbService } from '../../storage/db.service';
import { DocumentRecord, SubjectRecord } from '../../storage/db.types';

/* Matière provisoire d'un cours que personne n'a encore su classer ; elle n'est pas dans la liste */
export const UNSORTED = 'À classer';

const PALETTE = ['#2f5d8a', '#3f7d4e', '#8a5a2f', '#6b3f8a', '#a33b3b', '#2f8a86', '#8a7a2f', '#8a2f6b', '#4a5568', '#5a8a2f'];
const LINK_WORDS = new Set(['de', 'des', 'du', 'la', 'le', 'les', 'et', 'en', 'a', 'au', 'aux', 'd', 'l']);

/* Sans l'IA : part minimale des mots du cours reconnus, et avance exigée sur la deuxième matière */
const MIN_SCORE = 0.25;
const MIN_LEAD = 2;
/* Mots de titre qui disent le type du document, pas sa matière */
const KIND_WORDS = new Set('resume examen exam correction corrige serie chapitre chap cours partie devoir enonce solution lecture formule rattrapage session janvier juin decembre octobre copie finale final complet'.split(' '));

/** « Réseaux cellulaires », « reseau cellulaire » et « Réseaux  Cellulaires » désignent la même matière. */
export function subjectKey(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(word => word && !LINK_WORDS.has(word))
    .map(word => (word.length > 3 ? word.replace(/[sx]$/, '') : word))
    .join(' ');
}

@Injectable()
export class SubjectsService {
  constructor(private readonly db: DbService) {}

  list() {
    const { documents, subjects } = this.db.data;
    return subjects.map(({ auto: _, ...s }) => ({ ...s, documentCount: documents.filter(d => d.subject === s.name).length }));
  }

  find(name: string): SubjectRecord | undefined {
    const key = subjectKey(name);
    return this.db.data.subjects.find(s => s.name === name) ?? this.db.data.subjects.find(s => subjectKey(s.name) === key);
  }

  create(name: string, color?: string) {
    if (this.find(name)) throw new ConflictException('Cette matière existe déjà');
    return { ...this.add(name, color), documentCount: 0 };
  }

  /** Matière de ce nom, créée si elle n'existe pas. `auto` : proposée par l'IA, elle disparaît si plus rien n'y est rangé. */
  findOrCreate(name: string, auto = false): SubjectRecord {
    const found = this.find(name);
    /* Choisie par quelqu'un : elle n'est plus seulement une proposition */
    if (found && !auto) delete found.auto;
    return found ?? this.add(name, undefined, auto);
  }

  private add(rawName: string, color?: string, auto = false): SubjectRecord {
    const name = rawName.replace(/\s+/g, ' ').trim();
    if (name.length < 2 || name.length > 60 || !subjectKey(name)) {
      throw new BadRequestException('Le nom de la matière doit faire entre 2 et 60 caractères');
    }
    if (subjectKey(name) === subjectKey(UNSORTED)) throw new BadRequestException(`« ${UNSORTED} » est réservé aux cours sans matière`);
    const { subjects } = this.db.data;
    const free = PALETTE.find(c => !subjects.some(s => s.color === c));
    const subject: SubjectRecord = {
      id: randomUUID(),
      name,
      color: color ?? free ?? PALETTE[subjects.length % PALETTE.length],
      ...(auto && { auto }),
    };
    subjects.push(subject);
    this.db.save();
    return subject;
  }

  /** Renomme une matière et tout ce qui y est rangé. Si le nouveau nom existe déjà, les deux sont fusionnées. */
  rename(id: string, rawName: string) {
    const subject = this.get(id);
    const name = rawName.replace(/\s+/g, ' ').trim();
    if (subjectKey(name) === subjectKey(UNSORTED)) throw new BadRequestException(`« ${UNSORTED} » est réservé aux cours sans matière`);
    const target = this.db.data.subjects.find(s => s !== subject && subjectKey(s.name) === subjectKey(name));
    const { documents, quizQuestions, flashcards, conversations } = this.db.data;
    const old = subject.name;
    const next = target?.name ?? name;
    for (const item of [...documents, ...quizQuestions, ...flashcards]) if (item.subject === old) item.subject = next;
    for (const conversation of conversations) if (conversation.scope === old) conversation.scope = next;
    if (target) this.db.data.subjects = this.db.data.subjects.filter(s => s !== subject);
    else subject.name = next;
    delete (target ?? subject).auto;
    this.db.save();
    return this.list().find(s => s.name === next)!;
  }

  remove(id: string) {
    const subject = this.get(id);
    this.db.data.subjects = this.db.data.subjects.filter(s => s !== subject);
    this.db.save();
  }

  private get(id: string): SubjectRecord {
    const subject = this.db.data.subjects.find(s => s.id === id);
    if (!subject) throw new NotFoundException('Matière introuvable');
    return subject;
  }

  /** Range un cours dans une matière, avec les exercices qui en sont tirés. */
  move(doc: DocumentRecord, name: string) {
    const old = doc.subject;
    if (old === name) return;
    doc.subject = name;
    const { quizQuestions, flashcards } = this.db.data;
    for (const item of [...quizQuestions, ...flashcards]) if (item.documentId === doc.id) item.subject = name;
    this.dropIfUnused(old);
    this.db.save();
  }

  /** Efface une matière proposée par l'IA quand son dernier cours s'en va. Celles choisies par quelqu'un restent. */
  dropIfUnused(name: string) {
    const { quizQuestions, flashcards, documents, subjects } = this.db.data;
    if ([...documents, ...quizQuestions, ...flashcards].some(item => item.subject === name)) return;
    this.db.data.subjects = subjects.filter(s => s.name !== name || !s.auto);
  }

  /** Matières décrites pour l'IA : leur nom et quelques titres de cours. */
  described() {
    return this.db.data.subjects.slice(0, 100).map(s => ({
      name: s.name,
      examples: this.db.data.documents
        .filter(d => d.subject === s.name)
        .slice(0, 3)
        .map(d => d.title),
    }));
  }

  /**
   * Sans l'IA : matière dont les cours emploient les mêmes mots, ou undefined si rien ne se détache.
   * Les mots viennent de la bibliothèque elle-même, aucune liste n'est à tenir à jour.
   */
  guess(title: string, text: string): string | undefined {
    const { subjects, documents, passages } = this.db.data;
    const subjectOf = new Map(documents.map(d => [d.id, d.subject]));
    const words = new Map(subjects.map(s => [s.name, new Set(stems(s.name))]));
    for (const d of documents) for (const w of stems(d.title)) words.get(d.subject)?.add(w);
    for (const p of passages) for (const w of stems(p.text)) words.get(subjectOf.get(p.documentId) ?? '')?.add(w);

    /* Un mot présent dans toutes les matières ne dit rien ; le titre compte plus que le texte */
    const weight = new Map<string, number>();
    for (const w of stems(text.slice(0, 6000))) weight.set(w, 1);
    for (const w of stems(title)) weight.set(w, 4);
    const rarity = (w: string) => Math.log((1 + subjects.length) / (1 + [...words.values()].filter(set => set.has(w)).length));
    const total = [...weight].reduce((sum, [w, n]) => sum + n * rarity(w), 0);
    if (!total) return undefined;

    const scores = [...words]
      .map(([name, set]) => ({ name, score: [...weight].reduce((sum, [w, n]) => sum + (set.has(w) ? n * rarity(w) : 0), 0) / total }))
      .sort((a, b) => b.score - a.score);
    const [first, second] = scores;
    return first && first.score >= MIN_SCORE && first.score >= MIN_LEAD * (second?.score ?? 0) ? first.name : undefined;
  }
}

/* Mots sans pluriel, sans nombres ni mots trop courts ou sans rapport avec la matière */
const stems = (text: string) =>
  tokenize(text.replace(/\.\w{2,4}$/, '').replace(/([a-zà-ÿ])([A-Z])/g, '$1 $2'))
    .filter(w => w.length > 3 && !/\d/.test(w))
    .map(w => w.replace(/[sx]$/, ''))
    .filter(w => !KIND_WORDS.has(w));
