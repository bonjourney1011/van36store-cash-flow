# Shop service (van36store-api): the .gs code over SQLite + the owner's page. Build context = 5_dong_tien_may_cu/.
FROM node:24.14.0-alpine
ENV TZ=Asia/Ho_Chi_Minh NODE_ENV=production
RUN apk add --no-cache tzdata
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY apps-script ./apps-script
COPY vps-runtime ./vps-runtime
COPY index.html ./index.html
COPY assets ./assets
COPY data ./data
USER 1000:1000
EXPOSE 8080
CMD ["node", "--disable-warning=ExperimentalWarning", "vps-runtime/server.mjs"]
