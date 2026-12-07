# Development image. Debian rather than Alpine because mongodb-memory-server
# (used by the test suite) has no musl builds of mongod.
FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends libcurl4 ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# MongoDB publishes no Debian 12 build for arm64 (Apple Silicon); the Ubuntu 22.04 one
# runs fine on this image and exists for both arm64 and x86_64.
ENV MONGOMS_DISTRO=ubuntu-22.04

WORKDIR /app
COPY package*.json ./
RUN npm install

COPY . .
EXPOSE 4000
CMD ["npm", "run", "dev"]
