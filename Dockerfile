FROM node:22-slim

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY db ./db
COPY srv ./srv
COPY app ./app

ENV NODE_ENV=production
ENV PORT=4004

EXPOSE 4004

CMD ["npm", "run", "start:cloud"]
