"""Run the local reader's regressions in its own import and database context."""
from pathlib import Path
import subprocess
import sys


def test_sentence_bridge():
    repo = Path(__file__).resolve().parents[1]
    subprocess.run([sys.executable, '-m', 'unittest', 'discover', '-s', 'apps/sentence-bridge/tests'],
                   cwd=repo, check=True, timeout=90)
