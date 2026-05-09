import express from 'express';
import multer from 'multer';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';

import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { CohereEmbeddings, ChatCohere } from "@langchain/cohere";
import { QdrantVectorStore } from "@langchain/qdrant";
import { SystemMessage, HumanMessage } from "@langchain/core/messages";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const upload = multer({ dest: 'uploads/' });

if (!fs.existsSync('uploads')) {
    fs.mkdirSync('uploads');
}

const llm = new ChatCohere({
    apiKey: process.env.COHERE_API_KEY,
    model: "command-r-plus-08-2024"
});

const qdrantUrl = process.env.QDRANT_URL || "http://localhost:6333";

app.post('/api/upload', upload.single('file'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }

        const filePath = req.file.path;
        console.log(`Processing file: ${filePath}`);

        const loader = new PDFLoader(filePath);
        const docs = await loader.load();

        const textSplitter = new RecursiveCharacterTextSplitter({
            chunkSize: 1000,
            chunkOverlap: 200,
        });
        const chunkedDocs = await textSplitter.splitDocuments(docs);
        console.log(`Chunked into ${chunkedDocs.length} chunks`);

        const embeddings = new CohereEmbeddings({
            apiKey: process.env.COHERE_API_KEY,
            model: "embed-english-v3.0",
        });

        const collectionName = `collection_${uuidv4().replace(/-/g, '_')}`;

        await QdrantVectorStore.fromDocuments(chunkedDocs, embeddings, {
            url: qdrantUrl,
            collectionName: collectionName,
        });

        console.log(`Successfully indexed into Qdrant collection: ${collectionName}`);

        fs.unlinkSync(filePath);

        res.json({ success: true, collectionName, message: "Document successfully processed and indexed." });
    } catch (error) {
        console.error("Error during upload/indexing:", error);
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/chat', async (req, res) => {
    try {
        const { query, collectionName } = req.body;

        if (!query || !collectionName) {
            return res.status(400).json({ error: 'Query and collectionName are required' });
        }

        const embeddings = new CohereEmbeddings({
            apiKey: process.env.COHERE_API_KEY,
            model: "embed-english-v3.0",
        });

        const vectorStore = await QdrantVectorStore.fromExistingCollection(embeddings, {
            url: qdrantUrl,
            collectionName: collectionName,
        });

        const retriever = vectorStore.asRetriever({
            k: 4
        });
        
        const retrievedChunks = await retriever.invoke(query);

        if (retrievedChunks.length === 0) {
            return res.json({ answer: "I could not find any relevant information in the uploaded document to answer your question." });
        }

        const contextText = retrievedChunks.map(chunk => `[Page ${chunk.metadata.loc?.pageNumber || 'Unknown'}]: ${chunk.pageContent}`).join('\n\n');

        const systemPrompt = `You are a helpful AI Assistant, similar to Google NotebookLM.
Your task is to answer the user's question based strictly on the provided document context.
If the answer cannot be found in the context, you must state that you don't know and do not guess.
Do not use your general knowledge to answer. Ground your answers in the context.
Include references to page numbers if available.

--- CONTEXT ---
${contextText}
----------------
`;

        const messages = [
            new SystemMessage(systemPrompt),
            new HumanMessage(query)
        ];

        const response = await llm.invoke(messages);

        res.json({
            answer: response.content,
            sources: retrievedChunks.map(chunk => ({
                page: chunk.metadata.loc?.pageNumber,
                content: chunk.pageContent
            }))
        });

    } catch (error) {
        console.error("Error during chat retrieval/generation:", error);
        res.status(500).json({ error: error.message });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});
