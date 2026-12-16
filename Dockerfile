FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY bin ./bin
COPY src ./src
COPY schemas ./schemas
ENTRYPOINT ["node", "bin/schema-md.mjs", "mcp"]
