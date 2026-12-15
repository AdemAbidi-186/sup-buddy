"""Exécution du code Python proposé par l'assistant, après l'accord d'un administrateur.

Adapté d'ASK (src/python_sandbox.py) : le code tourne dans un processus à part, avec une limite
de temps, et les figures matplotlib sont récupérées. Comme dans ASK, ce n'est PAS un bac à sable :
le code a les droits du service IA sur ce PC (fichiers, réseau). D'où l'accord à chaque exécution,
réservé aux administrateurs.

Différence avec ASK : un processus neuf par exécution, les variables ne sont pas gardées.
"""
from __future__ import annotations

import asyncio
import base64
import os
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass, field
from pathlib import Path

MAX_OUTPUT_CHARS = 20_000
MAX_FIGURES = 4

# Lu par le processus enfant : le code arrive sur l'entrée standard
_BOOTSTRAP = r"""
import sys, traceback
try:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    plt.show = lambda *args, **kwargs: None
except Exception:
    plt = None
code = sys.stdin.read()
failed = False
try:
    exec(compile(code, "<code>", "exec"), {"__name__": "__main__"})
except BaseException:
    failed = True
    traceback.print_exc()
if plt is not None:
    for i, number in enumerate(plt.get_fignums()[:%d]):
        plt.figure(number).savefig(f"figure_{i}.png", bbox_inches="tight", dpi=110)
sys.exit(1 if failed else 0)
""" % MAX_FIGURES


@dataclass
class RunResult:
    ok: bool
    output: str
    error: str
    timedOut: bool
    ms: int
    figures: list[str] = field(default_factory=list)


def _cut(text: str) -> str:
    if len(text) <= MAX_OUTPUT_CHARS:
        return text
    return text[:MAX_OUTPUT_CHARS] + f"\n… [sortie coupée : {len(text) - MAX_OUTPUT_CHARS} caractères de plus]"


def _run(code: str, timeout: float) -> RunResult:
    started = time.monotonic()
    with tempfile.TemporaryDirectory(prefix="supbuddy-python-") as folder:
        env = {key: value for key, value in os.environ.items() if key.upper() in {"PATH", "SYSTEMROOT", "TEMP", "TMP", "HOME", "USERPROFILE"}}
        env.update(MPLBACKEND="Agg", PYTHONIOENCODING="utf-8", MPLCONFIGDIR=folder)
        try:
            done = subprocess.run(
                [sys.executable, "-I", "-c", _BOOTSTRAP],
                input=code,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                cwd=folder,
                env=env,
                timeout=timeout,
            )
        except subprocess.TimeoutExpired as expired:
            output = expired.stdout.decode("utf-8", "replace") if isinstance(expired.stdout, bytes) else expired.stdout or ""
            return RunResult(False, _cut(output), f"Arrêté au bout de {timeout:g} secondes.", True, int(timeout * 1000))
        figures = [
            base64.b64encode(path.read_bytes()).decode("ascii")
            for path in sorted(Path(folder).glob("figure_*.png"))
        ]
    return RunResult(
        ok=done.returncode == 0,
        output=_cut(done.stdout),
        error=_cut(done.stderr),
        timedOut=False,
        ms=int((time.monotonic() - started) * 1000),
        figures=figures,
    )


async def run(code: str, timeout: float) -> RunResult:
    """Exécute le code dans un processus neuf ; ne lève pas d'exception pour une erreur du code."""
    return await asyncio.to_thread(_run, code, timeout)
