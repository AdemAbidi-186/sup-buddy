"""Matière d'un cours importé : une matière existante, ou le nom d'une nouvelle."""
from __future__ import annotations

from app import llm
from app.schemas.documents import ClassifyRequest

# Le début d'un cours (titre, sommaire) suffit à reconnaître sa matière
SAMPLE = 2500
NONE = "aucune"
UNKNOWN = "inconnue"

# La matière idéale est nommée avant de regarder les existantes : sinon la première créée attire tout.
# « aucune » et « inconnue » sont des choix explicites : le modèle laisse rarement un champ vide.
_RULES = (
    "Tu ranges les documents d'une école d'ingénieurs par matière. Réponds dans cet ordre.\n"
    "« theme » : le sujet précis du document, en quelques mots.\n"
    "« ideal » : le nom de la matière d'un programme d'études qui enseigne ce sujet, en français, en 1 à 4 mots. "
    "Ni trop précis (« Traitement du signal », pas « Transformée de Fourier rapide »), ni un domaine entier "
    "(jamais « Télécommunications », « Informatique » ou « Sciences »). Jamais un type de document (examen, TD, "
    f"résumé) ni un nom de personne. « {UNKNOWN} » si le document ne permet pas de savoir.\n"
    "« existing » : la matière de la liste dont le cours traite ce sujet, qu'elle porte le même nom ou un nom voisin. "
    f"« {NONE} » si le document parle d'autre chose que ces matières."
)


def _schema(names: list[str]) -> dict:
    return {
        "type": "object",
        "required": ["theme", "ideal", "existing"],
        "properties": {
            "theme": {"type": "string"},
            "ideal": {"type": "string"},
            "existing": {"type": "string", "enum": [*names, NONE]},
        },
    }


async def classify(request: ClassifyRequest) -> str:
    """Nom de la matière, ou une chaîne vide si le document ne permet pas de savoir."""
    listing = "\n".join(
        f"- {s.name}" + (f" (contient : {' ; '.join(s.examples)})" if s.examples else "") for s in request.subjects
    )
    reply = await llm.ask_json(
        [
            {"role": "system", "content": _RULES},
            {
                "role": "user",
                "content": f"Document : {request.title}\nDébut du texte :\n{request.text[:SAMPLE] or '(non lu)'}\n\n"
                f"Matières de la liste :\n{listing or '(liste vide)'}",
            },
        ],
        _schema([s.name for s in request.subjects]),
        temperature=0,
    )
    if not reply or reply["ideal"].strip().lower() == UNKNOWN:
        return ""
    if reply["existing"] != NONE:
        return reply["existing"]
    # Un titre seul (« Examen 2024 ») peut désigner une matière connue, pas en faire naître une
    return reply["ideal"].strip(" .\"'«»\n") if request.text.strip() else ""
