
FROM node:24-bookworm-slim

WORKDIR /app

# Copy dependency files
COPY package.json package-lock.json ./

# Install exact locked dependencies
RUN npm ci

# Copy source code
COPY . .

# Build React application
RUN npm run build

EXPOSE 3010

CMD ["npm", "run", "dev"]
