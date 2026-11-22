"""Public, content-free desktop capability information; no provider requests."""
from __future__ import annotations

import lexa_provider
import circuit_runtime


ENTRY_POINTS = (
    {'id': 'explore', 'label': 'Explore', 'path': 'explore',
     'purpose': 'Browse the existing media collection and open a passage.'},
    {'id': 'lexa', 'label': 'Lexa', 'path': 'lexa',
     'purpose': 'Bring your own text, read it, request available help, and keep notes. Sign in / data manages this reader’s account and explicit guest import.'},
    {'id': 'read', 'label': 'Read', 'path': 'learn',
     'purpose': 'Open the reading beta and choose Read. The classic text reader remains available at /read.'},
    {'id': 'saved', 'label': 'Saved', 'path': 'learn',
     'purpose': 'Open the reading beta and choose Saved for kept passages. Classic saved word cards remain in /library; Lexa texts remain in Lexa.'},
    {'id': 'practice', 'label': 'Practice', 'path': 'learn',
     'purpose': 'Open the reading beta and choose Practice. Practice is optional; classic word-card review remains at /review.'},
    {'id': 'capture', 'label': 'Capture demo', 'path': 'capture-demo.html',
     'purpose': 'Try the account-free capture concept demonstration. Demo actions do not capture another app or save into your account.'},
)


def capability_summary(settings, *, lexa_enabled=True):
    public = settings.public_config()
    provider = lexa_provider.provider_capabilities()
    if not lexa_enabled:
        provider = {**provider, 'available': False, 'reasonCode': 'reader_disabled'}
    return {
        'translation': {
            'provider': 'DeepL', 'configured': bool(public['translationEnabled']),
            'liveVerified': False,
            'nextAction': ('Use a requested translation to check the configured service.'
                           if public['translationEnabled'] else
                           'The server owner must configure translation. Reading, saving and offline word-bank lookup remain available.'),
        },
        'speech': {
            'provider': 'ElevenLabs', 'configured': bool(public['speechEnabled']),
            'languages': public['speechLanguages'], 'liveVerified': False,
            'nextAction': ('Check a requested playback in the selected language.'
                           if public['speechEnabled'] else
                           'Use an available device voice, or ask the server owner to configure cloud speech.'),
        },
        'readerHelp': {
            'provider': provider.get('provider'), 'configured': bool(provider.get('configured', provider['available'])),
            'available': bool(provider['available']),
            'model': provider.get('configuredModel'), 'reasonCode': provider.get('reasonCode'),
            'liveVerified': False, 'reviewStatus': 'unreviewed',
            'operatingPolicy': provider.get('operatingPolicy'),
            'nextAction': (provider.get('operatingPolicy', {}).get('nextAction') or 'Requested help is configured; live acceptance and language review are separate checks.'
                           if provider['available'] else
                           provider.get('operatingPolicy', {}).get('nextAction') or 'The server owner must enable the reader and configure its permitted provider/model. Existing text, notes and saved help remain readable.'),
        },
        'council': {
            'configured': False, 'liveVerified': False,
            'nextAction': 'Council dialogue has no configured adapter. Reading and available word help remain usable.',
        },
    }


def entry_points(*, lexa_enabled=True):
    return [{**entry, 'available': entry['id'] != 'lexa' or lexa_enabled}
            for entry in ENTRY_POINTS]


def prerequisite_summary():
    detected = circuit_runtime.capability()['available']
    return {'decisionRuntime': {
        'detected': detected, 'versionChecked': False, 'executedForDiagnostics': False,
        'nextAction': ('The Node executable and bundled worker are present. This check does not run the worker or verify its version; use a supported Node version listed in package.json.'
                       if detected else
                       'Install a supported Node version listed in package.json and keep the bundled tools/circuit_worker.mjs file, then restart the launcher. Connected practice and research need this runtime; ordinary reading and existing saves remain available.'),
    }}
