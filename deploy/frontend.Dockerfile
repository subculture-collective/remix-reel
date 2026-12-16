FROM node:24-bookworm-slim AS frontend
RUN npm install --global pnpm@10.33.0 --force
WORKDIR /src/web
COPY web/package.json web/pnpm-lock.yaml web/.npmrc ./
RUN pnpm install --frozen-lockfile
COPY web/ ./
RUN pnpm build
FROM nginx:1.31-alpine
ARG REVISION=unknown
LABEL org.opencontainers.image.revision=$REVISION org.opencontainers.image.source=https://github.com/subculture-collective/remix-reel
COPY --from=frontend /src/web/dist /usr/share/nginx/html
COPY deploy/frontend-nginx.conf /etc/nginx/nginx.conf
USER 101:101
EXPOSE 8080
HEALTHCHECK --interval=20s --timeout=5s --start-period=10s --retries=3 CMD ["wget", "-qO-", "http://127.0.0.1:8080/healthz"]
ENTRYPOINT ["nginx"]
CMD ["-g", "daemon off;"]
