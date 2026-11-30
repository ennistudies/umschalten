FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data
COPY package.json server.js ./
COPY public ./public
EXPOSE 8080
CMD ["node", "server.js"]
