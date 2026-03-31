# Stage 1: Builder
FROM node:20-alpine AS builder
WORKDIR /app

# Layer optimization: Copy and install dependencies first
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile --network-timeout 600000 --production=false

# Copy source files for building
COPY tsconfig*.json ./
COPY nest-cli.json ./
COPY src ./src

# Build the application
RUN yarn build

# Stage 2: Production Dependencies
FROM node:20-alpine AS deps
WORKDIR /app

COPY package.json yarn.lock ./

RUN yarn install --frozen-lockfile --network-timeout 600000 --production --ignore-optional && \
    yarn cache clean

# Stage 3: Runner (minimal image)
FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production

RUN addgroup -S nodejs && \
    adduser -S nestjs -G nodejs && \
    chown -R nestjs:nodejs /app

COPY --from=deps --chown=nestjs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nestjs:nodejs /app/dist ./dist
COPY --chown=nestjs:nodejs package.json ./

USER nestjs

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:4000/ || exit 1

CMD ["node", "dist/main.js"]