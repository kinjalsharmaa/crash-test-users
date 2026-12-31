# The worker and its browser, for Railway. The website itself runs on Vercel and doesn't use this file.
FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PLAYWRIGHT_BROWSERS_PATH=/browsers
RUN apt-get update && apt-get install -y --no-install-recommends tini ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npx playwright install --with-deps --only-shell chromium && npm cache clean --force
COPY src ./src
COPY practice-site ./practice-site
RUN mkdir runs && chown node:node runs
# Not as root, and with a small helper (tini) that cleans up closed browsers
USER node
ENTRYPOINT ["tini", "--"]
CMD ["node", "src/worker/worker.ts"]
