"""Réparation du texte extrait des PDF.

Deux défauts fréquents dans les cours rendent les mots introuvables ou changent le sens :
- LaTeX sépare les accents des lettres : « r´ef´erence » ;
- la police Symbol range les lettres grecques dans une zone privée d'Unicode :
  « 5 µm » devient « 5 m » une fois le caractère inconnu perdu.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Iterable

# --- Accents LaTeX ---------------------------------------------------------------

_COMBINING = {"´": "\u0301", "`": "\u0300", "ˆ": "\u0302", "¨": "\u0308"}
_ACCENT = re.compile(r"([´`ˆ¨]) ?([aeiouyAEIOUYı])(?!`)")
_CEDILLA = re.compile(r"([cC]) ?¸|¸ ?([cC])")


def _compose(match: re.Match) -> str:
    letter = "i" if match[2] == "ı" else match[2]
    composed = unicodedata.normalize("NFC", letter + _COMBINING[match[1]])
    return composed if len(composed) == 1 else match[0]


def fix_accents(text: str) -> str:
    text = _ACCENT.sub(_compose, text)
    return _CEDILLA.sub(lambda m: "Ç" if (m[1] or m[2]) == "C" else "ç", text)


# --- Police Symbol ---------------------------------------------------------------

_PRIVATE = re.compile(r"[\ue000-\uf8ff]")

_GREEK = dict(zip("abcdefghijklmnopqrstuvwxyz", "αβχδεφγηιϕκλμνοπθρστυϖωξψζ"))
_GREEK |= dict(zip("ABCDEFGHIJKLMNOPQRSTUVWXYZ", "ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ"))
_SYMBOLS = {
    0x22: "∀", 0x24: "∃", 0x27: "∋", 0x2A: "∗", 0x2D: "−", 0x40: "≅", 0x5C: "∴", 0x5E: "⊥", 0x7E: "∼",
    0xA3: "≤", 0xA5: "∞", 0xAB: "↔", 0xAC: "←", 0xAD: "↑", 0xAE: "→", 0xAF: "↓", 0xB0: "°", 0xB1: "±",
    0xB2: "″", 0xB3: "≥", 0xB4: "×", 0xB5: "∝", 0xB6: "∂", 0xB7: "•", 0xB8: "÷", 0xB9: "≠", 0xBA: "≡",
    0xBB: "≈", 0xBC: "…", 0xC4: "⊗", 0xC5: "⊕", 0xC6: "∅", 0xC7: "∩", 0xC8: "∪", 0xCC: "⊂", 0xCE: "∈",
    0xCF: "∉", 0xD0: "∠", 0xD1: "∇", 0xD5: "∏", 0xD6: "√", 0xD7: "⋅", 0xD8: "¬", 0xD9: "∧", 0xDA: "∨",
    0xDB: "⇔", 0xDC: "⇐", 0xDE: "⇒", 0xE5: "∑", 0xF2: "∫",
    # Grandes parenthèses, accolades et crochets assemblés en plusieurs morceaux
    0xE6: "(", 0xF6: ")", 0xE9: "[", 0xF9: "]", 0xEC: "{", 0xFC: "}",
}

# Police au nom inconnu (« F9 ») : ces signes trahissent Symbol, ceux-là des puces Wingdings
_MATH_HINTS = set(map(chr, (0xF02B, 0xF02D, 0xF03D, 0xF061, 0xF062, 0xF06C, 0xF06D)))
_BULLET_HINTS = set(map(chr, (0xF0A7, 0xF0D8, 0xF0E0, 0xF0FC)))


def symbol_fonts(spans: Iterable[tuple[str, str]]) -> set[str]:
    """Noms des polices d'un document qui utilisent le codage Symbol. `spans` : (police, texte)."""
    used: dict[str, set[str]] = {}
    for font, text in spans:
        private = _PRIVATE.findall(text)
        if private:
            used.setdefault(font, set()).update(private)

    found = set()
    for font, characters in used.items():
        name = font.lower()
        if "symbol" in name:
            found.add(font)
        elif "dings" not in name and characters & _MATH_HINTS and not characters & _BULLET_HINTS:
            found.add(font)
    return found


def _from_symbol(match: re.Match) -> str:
    code = ord(match[0]) - 0xF000
    if not 0x20 <= code <= 0xFF:
        return " "
    if code in _SYMBOLS:
        return _SYMBOLS[code]
    return _GREEK.get(chr(code), chr(code) if code < 0x7F else " ")


def fix_private(text: str, is_symbol_font: bool) -> str:
    """Traduit les caractères privés, ou les remplace par une espace (puces, dessins)."""
    return _PRIVATE.sub(_from_symbol if is_symbol_font else " ", text)
