# TaktX Assistant: Node, no dependencies, runs as the unprivileged node user.
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json ./
COPY src ./src
# Readable for the node user whatever permissions the files had where they were copied from (a Mac
# checkout can be owner-only); nothing in /app is writable.
RUN chmod -R a+rX /app
USER node
EXPOSE 8787
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://127.0.0.1:8787/api/assistant/health >/dev/null || exit 1
CMD ["node", "src/server.mjs"]
