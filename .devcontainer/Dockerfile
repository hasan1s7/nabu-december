FROM mcr.microsoft.com/devcontainers/python:1-3.12-bookworm
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
COPY requirements.txt /tmp/nabu-pdf-requirements.txt
RUN python -m pip install --no-cache-dir -r /tmp/nabu-pdf-requirements.txt \
    && python -m playwright install --with-deps --only-shell chromium \
    && apt-get update \
    && apt-get install -y --no-install-recommends fonts-noto-core fonts-noto-cjk fonts-noto-color-emoji \
    && rm -rf /var/lib/apt/lists/* \
    && chmod -R a+rX /ms-playwright
