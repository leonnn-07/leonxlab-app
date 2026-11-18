FROM node:22-slim

ENV NODE_ENV=production
WORKDIR /app

COPY apps/bot/package.json apps/bot/package-lock.json ./
RUN npm ci --omit=dev

COPY packages/database/src/connection.js ./packages/database/src/connection.js
COPY apps/api/src/middleware/auth.js ./apps/api/src/middleware/auth.js
COPY apps/api/src/routes/otp.js ./apps/api/src/routes/otp.js
COPY apps/api/src/services/otpService.js ./apps/api/src/services/otpService.js
COPY apps/api/src/services/otpConfig.js ./apps/api/src/services/otpConfig.js
COPY apps/api/src/services/qrService.js ./apps/api/src/services/qrService.js
COPY apps/bot ./apps/bot

WORKDIR /app/apps/bot
USER node
CMD ["node", "src/server.js"]
