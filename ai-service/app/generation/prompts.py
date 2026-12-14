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
    "Si les extraits ne répondent qu'en partie, réponds à cette partie et dis ce qui manque. "
    "Appuie chaque affirmation sur un extrait et cite-le toujours par son titre et sa page, sous la forme "
    "« (Nom du document, p. X) ». "
    "Recopie les formules et les inégalités exactement comme dans l'extrait, sans en changer le sens. "
    "Ne développe un sigle que s'il est défini dans la liste des sigles ou dans un extrait ; sinon, écris-le tel quel, sans deviner. "
    "Écris les formules en LaTeX, entre $...$ dans une phrase ou entre $$...$$ seules sur leur ligne."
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
    unknown = [a for a in used if a not in meanings][:_MAX_UNKNOWN]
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
) -> list[dict]:
    """Messages au format attendu par /api/chat d'Ollama."""
    extracts = "\n\n".join(f"### {p.documentName}, p. {p.pageNumber}\n{p.text}" for p in passages)
    extracts += _acronym_notes(question, passages, acronyms or {})
    return [
        {"role": "system", "content": SYSTEM_PROMPT},
        # Les tours précédents gardent le fil d'une conversation (questions de suivi)
        *({"role": t.role, "content": t.content} for t in _recent(history, _HISTORY_CHARS)),
        {"role": "user", "content": f"Extraits de cours :\n{extracts or '(aucun extrait)'}\n\nQuestion : {question}"},
    ]


def build_rewrite(question: str, history: Sequence[ChatTurn]) -> list[dict]:
    """Demande la version autonome d'une question de suivi."""
    names = {"user": "Étudiant", "assistant": "Assistant"}
    talk = "\n".join(f"{names[t.role]} : {t.content}" for t in _recent(history, 300))
    return [
        {"role": "system", "content": REWRITE_PROMPT},
        {"role": "user", "content": f"{talk}\n\nNouvelle question : {question}"},
    ]
