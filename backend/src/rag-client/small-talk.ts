/* Salutations et remerciements : réponse immédiate, sans recherche ni modèle (comme ASK, src/retrieval.py). */

const GREETINGS = [
  'hi', 'hello', 'hey', 'yo', 'salut', 'bonjour', 'bonsoir', 'coucou', 'salam', 'aslema', 'ahla', 'sup',
  'good morning', 'good evening', 'good afternoon', 'hello there', 'hi there',
  'bonjour à toi', 'bonjour a toi', 'bonjour ask', 'hello ask', 'hi ask', 'salut ask',
  'bonjour supbuddy', "bonjour sup'buddy", 'salut supbuddy', "salut sup'buddy", 'hello supbuddy', "hello sup'buddy",
];
const HOW_ARE_YOU = [
  'how are you', 'how are you doing', "what's up", 'whats up', 'ça va', 'ca va', 'comment ça va', 'comment ca va',
  'salut ça va', 'salut ca va', 'bonjour ça va', 'bonjour ca va', 'cv',
  'comment vas-tu', 'comment tu vas', 'comment allez-vous', 'bonjour comment vas-tu', 'salut comment vas-tu', 'bonjour comment allez-vous', 'hello how are you', 'hi how are you',
];
const THANKS = ['merci', 'thanks', 'thank you', 'thx', 'merci beaucoup', 'thanks a lot', 'thank you so much', 'merci bien', 'cool merci', 'super merci', 'parfait merci', 'top merci'];
const GOODBYES = ['bye', 'au revoir', 'good night', 'bonne journée', 'bonne journee', 'bonne soirée', 'bonne soiree', 'bonne nuit', 'à plus', 'a plus', 'à bientôt', 'a bientot'];
const OK = ['ok', 'okay', 'cool', 'super', 'nice', 'great', 'good', 'parfait', 'top', "d'accord", 'dac', 'très bien', 'tres bien'];

const REPLIES: Array<[string[], string]> = [
  [GREETINGS, 'Bonjour ! Posez-moi une question sur vos cours, demandez un résumé de chapitre, ou joignez une image d’exercice.'],
  [HOW_ARE_YOU, 'Très bien, merci ! Prêt à vous aider à réviser : quelle est votre question ?'],
  [THANKS, 'Avec plaisir ! N’hésitez pas si vous avez une autre question.'],
  [GOODBYES, 'À bientôt, et bonnes révisions !'],
  [OK, 'Très bien. Une autre question sur vos cours ?'],
];

const ANSWERS = new Map(REPLIES.flatMap(([phrases, reply]) => phrases.map(p => [p, reply] as const)));

/** La réponse toute faite si le message n'est qu'une salutation ou un remerciement ; sinon undefined. */
export function smallTalk(message: string): string | undefined {
  const clean = message
    .toLowerCase()
    .replace(/[!.?,;:…'’]+$/g, '')
    .replace(/[!.?,;:…]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return ANSWERS.get(clean) ?? ANSWERS.get(clean.replace(/’/g, "'"));
}
