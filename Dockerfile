FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json schema.graphql ./
COPY src ./src
RUN npm run build
FROM build AS tests
COPY gateway ./gateway
COPY web ./web
COPY tests ./tests
CMD ["npm","test"]
FROM node:24-alpine AS api
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY schema.graphql .
USER node
ENV BIND_HOST=0.0.0.0
CMD ["node","dist/api.js"]
FROM node:24-alpine AS gateway
WORKDIR /app
COPY package.json .
COPY gateway ./gateway
COPY web ./web
USER node
ENV BIND_HOST=0.0.0.0
CMD ["node","gateway/server.js"]
