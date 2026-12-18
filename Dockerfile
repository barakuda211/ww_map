FROM node:24-alpine AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY backend/bots.json backend/words.json ./backend/
COPY *.tsx *.ts *.css index.html tsconfig.json ./
RUN npm run build

FROM golang:1.26-alpine AS engine
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY backend ./backend
RUN go test ./... && CGO_ENABLED=0 go build -trimpath -o /nodewar ./backend

FROM scratch
COPY --from=engine /nodewar /nodewar
COPY --from=web /app/dist /dist
ENV PORT=8080
EXPOSE 8080
USER 65532:65532
ENTRYPOINT ["/nodewar"]
