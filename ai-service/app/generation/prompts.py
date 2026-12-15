"""Prompts système et gabarits de rédaction."""
from __future__ import annotations

import re
from typing import Mapping, Sequence

from app.schemas.ask import ChatTurn, Passage

# Réponse convenue du modèle quand les cours ne parlent pas du sujet
NOT_FOUND = "HORS_COURS"

# Les réponses précédentes sont abrégées : entières, elles chasseraient les extraits du contexte (NUM_CTX)
_HISTORY_TURNS = 6
_HISTORY_CHARS = 600

# « (cours.pdf, p. 12) » : retiré des tours précédents, sinon le modèle recopie ces sources dans la réponse suivante
_ACRONYM = re.compile(r"\b[A-Z]{2,8}\b")
_MAX_UNKNOWN = 15

_CITATION = re.compile(r"\s*\([^()]*(?:\([^()]*\)[^()]*)*\bp\.\s?\d+[^()]*\)")

SYSTEM_PROMPT = (
    "Tu es Sup'Buddy, un assistant de révision pour des étudiants. "
    "Réponds en français, de façon claire et pédagogique, en allant droit au but, sans saluer ni te présenter. "
    "N'utilise aucune connaissance extérieure aux extraits de cours fournis. "
    f"Si aucun extrait n'aide à répondre, ou si le message n'est pas une question de cours, écris seulement {NOT_FOUND} et rien d'autre. "
    "Si la question porte sur un terme ou un sigle que les extraits emploient sans le définir, dis que le cours ne le définit pas, "
    "puis explique ce que les extraits en disent : ce n'est pas hors cours. "
    "Si les extraits ne répondent qu'en partie, réponds à cette partie et dis ce qui manque. "
    "Appuie chaque affirmation sur un extrait et cite-le toujours par son titre et sa page, sous la forme "
    "« (Nom du document, p. X) ». "
    "Recopie les formules et les inégalités exactement comme dans l'extrait, sans en changer le sens. "
    "Ne développe un sigle que s'il est défini dans la liste des sigles ou dans un extrait ; sinon, écris-le tel quel, sans deviner. "
    "Écris les formules en LaTeX, entre $...$ dans une phrase ou entre $$...$$ seules sur leur ligne."
)

# Hors des cours (ASK, règle 3) : l'étudiant sait que ce n'est pas le cours, par la phrase d'annonce et le badge
# (« Wikipédia » si la réponse cite un article, « culture générale » sinon)
OUTSIDE_LEAD = "*Vos cours ne traitent pas cette question : voici une réponse hors cours.*\n\n"

OUTSIDE_PROMPT = (
    "Tu es Sup'Buddy, un assistant de révision pour des étudiants. "
    "Réponds en français, de façon claire et pédagogique, en allant droit au but, sans saluer ni te présenter. "
    "Les cours de l'étudiant ne traitent pas cette question, et il le sait déjà : ne le répète pas, "
    "et ne cite aucun cours ni aucune page. "
    "N'invente ni chiffres, ni formules, ni dates, ni citations ; si tu n'es pas sûr, dis-le. "
    "Structure la réponse : paragraphes courts, listes, étapes numérotées pour une démarche. "
    "Écris les formules en LaTeX, entre $...$ dans une phrase ou entre $$...$$ seules sur leur ligne."
)
WEB_RULE = (
    " Appuie-toi sur les articles de Wikipédia fournis et nomme ceux que tu utilises, sous la forme « (Wikipédia, Titre) ». "
    "Si les articles ne répondent pas à la question, dis-le, puis réponds avec tes connaissances en le signalant."
)

# ASK, src/rag_engine.py, règles 8 à 10 ; l'exécution reste soumise à l'accord de l'administrateur
PYTHON_RULES = (
    " Écris du code Python seulement si l'exécuter est vraiment utile (calcul numérique, graphique, "
    "traitement de données) ou si on te le demande : un seul bloc ```python, complet et autonome. "
    "L'administrateur le relit avant de l'exécuter, et il est arrêté au bout de quelques secondes. "
    "Pour un graphique, utilise matplotlib : les figures sont récupérées automatiquement. "
    "N'écris jamais de code qui accède au réseau, ouvre un navigateur, ou supprime ou modifie des fichiers."
)

REWRITE_PROMPT = (
    "Voici une conversation entre un étudiant et un assistant, puis la nouvelle question de l'étudiant. "
    "Réécris cette question pour qu'elle se comprenne seule : remplace les pronoms et les sous-entendus par ce qu'ils désignent. "
    "Si elle se comprend déjà seule, ou si elle change de sujet, recopie-la telle quelle. N'y réponds pas."
)


def _recent(history: Sequence[ChatTurn], chars: int) -> list[ChatTurn]:
    turns = [(t.role, _CITATION.sub("", t.content)) for t in list(history)[-_HISTORY_TURNS:]]
    return [ChatTurn(role=role, content=text if len(text) <= chars else text[:chars] + "…") for role, text in turns]


def _acronym_notes(question: str, passages: Sequence[Passage], acronyms: Mapping[str, Mapping[str, str]]) -> str:
    """Rappelle le sens des sigles employés, et nomme ceux que le cours ne définit pas : le modèle les devinerait."""
    used = list(dict.fromkeys(a for text in (question, *(p.text for p in passages)) for a in _ACRONYM.findall(text)))
    meanings = {a: m for p in reversed(passages) for a, m in acronyms.get(p.documentId, {}).items()}
    known = [f"{a} = {meanings[a]}" for a in used if a in meanings]
    # Seulement ceux des extraits : un sigle de la seule question ferait croire que le cours l'emploie
    in_passages = {a for p in passages for a in _ACRONYM.findall(p.text)}
    unknown = [a for a in used if a not in meanings and a in in_passages][:_MAX_UNKNOWN]
    notes = ""
    if known:
        notes += "\n\nSigles définis par le cours : " + " ; ".join(known)
    if unknown:
        notes += "\n\nSigles sans définition, à écrire tels quels sans les développer : " + ", ".join(unknown)
    return notes


def build_messages(
    question: str,
    passages: Sequence[Passage],
    history: Sequence[ChatTurn] = (),
    acronyms: Mapping[str, Mapping[str, str]] | None = None,
    python: bool = False,
    images: Sequence[str] = (),
) -> list[dict]:
    """Messages au format attendu par /api/chat d'Ollama."""
    extracts = "\n\n".join(f"### {p.documentName}, p. {p.pageNumber}\n{p.text}" for p in passages)
    extracts += _acronym_notes(question, passages, acronyms or {})
    return [
        {"role": "system", "content": SYSTEM_PROMPT + (PYTHON_RULES if python else "")},
        # Les tours précédents gardent le fil d'une conversation (questions de suivi)
        *({"role": t.role, "content": t.content} for t in _recent(history, _HISTORY_CHARS)),
        _with_images(f"Extraits de cours :\n{extracts or '(aucun extrait)'}\n\nQuestion : {_asked(question, images)}", images),
    ]


def build_outside(
    question: str,
    history: Sequence[ChatTurn] = (),
    results: Sequence = (),
    python: bool = False,
    images: Sequence[str] = (),
) -> list[dict]:
    """Réponse hors des cours : culture générale, ou résultats web (titre, adresse, extrait)."""
    system = OUTSIDE_PROMPT + (WEB_RULE if results else "") + (PYTHON_RULES if python else "")
    found = "\n\n".join(f"### {r.title} ({r.url})\n{r.snippet}" for r in results)
    asked = _asked(question, images)
    return [
        {"role": "system", "content": system},
        *({"role": t.role, "content": t.content} for t in _recent(history, _HISTORY_CHARS)),
        _with_images(f"Articles de Wikipédia :\n{found}\n\nQuestion : {asked}" if results else asked, images),
    ]


def _asked(question: str, images: Sequence[str]) -> str:
    return question if not images else f"{question}\n(L'étudiant a joint l'image ci-dessous : lis-la attentivement.)"


def _with_images(content: str, images: Sequence[str]) -> dict:
    return {"role": "user", "content": content, **({"images": list(images)} if images else {})}


def build_rewrite(question: str, history: Sequence[ChatTurn]) -> list[dict]:
    """Demande la version autonome d'une question de suivi."""
    names = {"user": "Étudiant", "assistant": "Assistant"}
    talk = "\n".join(f"{names[t.role]} : {t.content}" for t in _recent(history, 300))
    return [
        {"role": "system", "content": REWRITE_PROMPT},
        {"role": "user", "content": f"{talk}\n\nNouvelle question : {question}"},
    ]
