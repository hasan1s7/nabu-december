FROM node:24-bookworm-slim AS circuit_node
FROM python:3.13-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 NABU_HOST=0.0.0.0 PORT=8000 NABU_DB=/data/nabu.sqlite3
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libstdc++6 && rm -rf /var/lib/apt/lists/*
COPY --from=circuit_node /usr/local/bin/node /usr/local/bin/node
COPY requirements.txt requirements-lock.txt ./
RUN python -m pip install --no-cache-dir --upgrade pip==26.2 && python -m pip install --no-cache-dir -r requirements.txt -c requirements-lock.txt && useradd --uid 10001 --create-home nabu && mkdir -p /data && chown nabu:nabu /data
# Keep the complete public source inventory so BUILD_MANIFEST.json verifies the
# same bytes in desktop packages and this image. Tests are source evidence only;
# their development dependencies are not installed in the runtime image.
# .dockerignore admits exact public inputs and denies private files by default.
COPY --chown=nabu:nabu \
    .dockerignore .env.example .env.local.example .python-version Dockerfile \
    Start-Nabu.cmd Start-Nabu.command Download-Dictionaries.cmd about.css about.html backup_service.py \
    build_identity.py capacitor.config.json capture-demo.css capture-demo.html capture-demo.js \
    circuit_backend.py circuit_feedback.py circuit_media.py circuit_runtime.py compose.yaml \
    contextual_analysis.py contextual_audio.py contextual_backend.py contextual_evaluation.py contextual_grammar.py \
    content_progress.py decision_engine.py desktop_diagnostics.py index.html institutions.py \
    intents.py language_services.py lexa_backend.py lexa_contracts.py lexa_provider.py lexa_structure.py local_data.py provider_policy.py recovery_quarantine.py \
    media_services.py moments.py nabu-3-walkthrough.vtt nabu-diagnostics.css nabu-diagnostics.html \
    nabu-diagnostics.js nabu-icon.svg nabu-repair.html nabu-scribe.svg nabu-sw.js \
    nabu.webmanifest next_step_inputs.py package-lock.json package.json patrick-profile.json \
    patrick.html patrick.js pytest.ini release.json render.yaml \
    requirements-dev.txt requirements-lock.txt requirements-research.txt requirements-speech.txt requirements.txt \
    research_backend.py server.py social.py start-local.sh start_local.py \
    support_cycles.py translation_memory.py upgrades.py word_links.py BUILD_MANIFEST.json \
    build-info.json \
    ./
COPY --chown=nabu:nabu public ./public
COPY --chown=nabu:nabu data ./data
COPY --chown=nabu:nabu icons ./icons
COPY --chown=nabu:nabu chrome-extension ./chrome-extension
COPY --chown=nabu:nabu lexa/src ./lexa/src
COPY --chown=nabu:nabu lexama ./lexama
COPY --chown=nabu:nabu labs/arabic_morphology ./labs/arabic_morphology
COPY --chown=nabu:nabu tools ./tools
COPY --chown=nabu:nabu tests ./tests
USER nabu
VOLUME ["/data"]
EXPOSE 8000
CMD ["python", "server.py"]
