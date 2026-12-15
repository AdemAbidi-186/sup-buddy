"""Recherche hors des cours, quand ils ne couvrent pas une question (ASK le fait avec src/web_search.py).

ASK interroge DuckDuckGo, qui répond à un serveur par une vérification anti-robot : Sup'Buddy
utilise à la place l'API publique de Wikipédia, faite pour être interrogée par des programmes,
sans clé. Seule la question part, jamais les cours ni l'identité de l'étudiant.
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

import httpx

MAX_RESULTS = 3
# Début de l'article : assez pour répondre, sans noyer le modèle
EXTRACT_CHARS = 1200
# Français d'abord ; l'anglais si rien n'est trouvé
WIKIS = ("https://fr.wikipedia.org", "https://en.wikipedia.org")
_TIMEOUT = httpx.Timeout(10.0, connect=5.0)
# Wikipédia demande que chaque programme se présente
_HEADERS = {"User-Agent": "SupBuddy/1.0 (assistant de revision, projet etudiant)"}


# Mots de la question qui ne disent pas de quoi elle parle
_STOP = set("""
quel quelle quels quelles quoi comment pourquoi combien est-ce qu'est-ce donne donner donnez explique expliquer
dire dis peux peut pouvez moi nous vous avec dans pour sans entre plus moins tres cette celle celui sont etre avoir
fait faire definition definir signifie veut cherche chercher recherche web internet wikipedia derniere dernier
dernieres derniers actualite actualites nouvelles about what which when where does with from that this have tell
search find latest news recent please explain give show
plot trace tracer trace-la trace-le dessine dessiner draw graph graphe graphique represente representer representation
""".split())


def _plain(text: str) -> str:
    return unicodedata.normalize("NFKD", text.lower()).encode("ascii", "ignore").decode()


def keywords(question: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9][a-z0-9-]{3,}", _plain(question)) if w not in _STOP}


def relevant(question: str, results: list["WebResult"]) -> list["WebResult"]:
    """Articles qui partagent au moins un mot important avec la question (« 2017 chez Disney » ne répond pas sur NVIDIA)."""
    words = keywords(question)
    if not words:
        # La question ne nomme aucun sujet (« peux-tu le tracer ? ») : un article trouvé serait un hasard
        return []
    return [r for r in results if any(w in _plain(f"{r.title} {r.snippet}") for w in words)]


@dataclass
class WebResult:
    title: str
    url: str
    snippet: str


def combine(hits: list[dict], pages: dict[str, dict], wiki: str) -> list[WebResult]:
    """Articles dans l'ordre de la recherche, avec le début de leur texte ; ceux sans texte sont écartés."""
    by_title = {page.get("title"): page for page in pages.values()}
    results = []
    for hit in hits:
        page = by_title.get(hit["title"]) or {}
        text = " ".join((page.get("extract") or "").split())
        if text:
            results.append(WebResult(hit["title"], f"{wiki}/wiki/{hit['title'].replace(' ', '_')}", text))
    return results[:MAX_RESULTS]


async def _search(client: httpx.AsyncClient, wiki: str, query: str) -> list[WebResult]:
    api = f"{wiki}/w/api.php"
    found = await client.get(api, params={"action": "query", "list": "search", "srsearch": query, "srlimit": MAX_RESULTS, "format": "json", "utf8": 1})
    found.raise_for_status()
    hits = found.json().get("query", {}).get("search", [])
    if not hits:
        return []
    texts = await client.get(
        api,
        params={
            "action": "query",
            "prop": "extracts",
            "exintro": 1,
            "explaintext": 1,
            "exchars": EXTRACT_CHARS,
            "titles": "|".join(h["title"] for h in hits),
            "format": "json",
            "utf8": 1,
        },
    )
    texts.raise_for_status()
    return combine(hits, texts.json().get("query", {}).get("pages", {}), wiki)


async def search(query: str) -> list[WebResult]:
    """Les articles les plus proches ; aucun si Wikipédia ne répond pas (pas de réseau)."""
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT, headers=_HEADERS) as client:
            for wiki in WIKIS:
                if results := relevant(query, await _search(client, wiki, query[:300])):
                    return results
    except (httpx.HTTPError, ValueError):
        pass
    return []
