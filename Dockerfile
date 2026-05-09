FROM node:18-bullseye-slim

WORKDIR /app

# Copy package files and install dependencies
COPY package*.json ./
RUN npm install --legacy-peer-deps

# Copy the rest of the application
COPY . .

# Expose the port (Hugging Face routes to 7860)
ENV PORT=7860
EXPOSE 7860

# Start the application
CMD ["node", "server.js"]
