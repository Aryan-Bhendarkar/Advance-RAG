import express from 'express';
import multer from 'multer';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { QdrantClient } from "@qdrant/js-client-rest";

import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";
import { CSVLoader } from "@langchain/community/document_loaders/fs/csv";
import { CheerioWebBaseLoader } from "@langchain/community/document_loaders/web/cheerio";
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
        const fileExt = path.extname(req.file.originalname).toLowerCase();
        console.log(`Processing file: ${filePath} with extension: ${fileExt}`);

        let loader;
        if (fileExt === '.csv') {
            loader = new CSVLoader(filePath);
        } else if (fileExt === '.pdf') {
            loader = new PDFLoader(filePath);
        } else {
            fs.unlinkSync(filePath);
            return res.status(400).json({ error: 'Unsupported file type. Only PDF and CSV are allowed.' });
        }

        const docs = await loader.load();
        
        // Forcefully set the source metadata to the original filename so we can delete it later
        const displaySource = req.file.originalname;
        docs.forEach(d => {
            if (!d.metadata) d.metadata = {};
            d.metadata.source = displaySource;
        });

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

        let collectionName = req.body.collectionName;
        if (!collectionName || collectionName === 'null') {
            collectionName = `collection_${uuidv4().replace(/-/g, '_')}`;
        }

        const qdrantConfig = {
            url: qdrantUrl,
            collectionName: collectionName,
        };
        if (process.env.QDRANT_API_KEY) {
            qdrantConfig.apiKey = process.env.QDRANT_API_KEY;
        }

        await QdrantVectorStore.fromDocuments(chunkedDocs, embeddings, qdrantConfig);

        console.log(`Successfully indexed into Qdrant collection: ${collectionName}`);

        fs.unlinkSync(filePath);

        // Generate Suggested Questions
        let suggestedQuestions = [];
        try {
            const previewText = chunkedDocs.slice(0, 3).map(d => d.pageContent).join('\n\n');
            const questionPrompt = `Based on the following document excerpt, suggest exactly 3 interesting questions the user could ask to learn more about the topic. Return ONLY a valid JSON array of 3 strings. Example: ["What is the main topic?", "How does it work?", "What are the benefits?"]\n\nEXCERPT:\n${previewText}`;
            
            const qResponse = await llm.invoke([new HumanMessage(questionPrompt)]);
            const text = qResponse.content.replace(/```json/g, '').replace(/```/g, '').trim();
            suggestedQuestions = JSON.parse(text);
        } catch (e) {
            console.error("Error generating suggested questions:", e);
        }

        res.json({ success: true, collectionName, suggestedQuestions, message: "Document successfully processed and indexed." });
    } catch (error) {
        console.error("Error during upload/indexing:", error);
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/upload-url', async (req, res) => {
    try {
        const { url, collectionName: existingCollectionName } = req.body;
        if (!url) {
            return res.status(400).json({ error: 'URL is required' });
        }

        console.log(`Processing URL: ${url}`);
        const loader = new CheerioWebBaseLoader(url);
        const docs = await loader.load();

        docs.forEach(d => {
            if (!d.metadata) d.metadata = {};
            d.metadata.source = url;
        });

        const textSplitter = new RecursiveCharacterTextSplitter({
            chunkSize: 1000,
            chunkOverlap: 200,
        });
        const chunkedDocs = await textSplitter.splitDocuments(docs);
        console.log(`Chunked URL into ${chunkedDocs.length} chunks`);

        const embeddings = new CohereEmbeddings({
            apiKey: process.env.COHERE_API_KEY,
            model: "embed-english-v3.0",
        });

        let collectionName = existingCollectionName;
        if (!collectionName || collectionName === 'null') {
            collectionName = `collection_${uuidv4().replace(/-/g, '_')}`;
        }

        const qdrantConfig = {
            url: qdrantUrl,
            collectionName: collectionName,
        };
        if (process.env.QDRANT_API_KEY) {
            qdrantConfig.apiKey = process.env.QDRANT_API_KEY;
        }

        await QdrantVectorStore.fromDocuments(chunkedDocs, embeddings, qdrantConfig);
        console.log(`Successfully indexed URL into Qdrant collection: ${collectionName}`);

        // Generate Suggested Questions
        let suggestedQuestions = [];
        try {
            const previewText = chunkedDocs.slice(0, 3).map(d => d.pageContent).join('\n\n');
            const questionPrompt = `Based on the following document excerpt, suggest exactly 3 interesting questions the user could ask to learn more about the topic. Return ONLY a valid JSON array of 3 strings. Example: ["What is the main topic?", "How does it work?", "What are the benefits?"]\n\nEXCERPT:\n${previewText}`;
            
            const qResponse = await llm.invoke([new HumanMessage(questionPrompt)]);
            const text = qResponse.content.replace(/```json/g, '').replace(/```/g, '').trim();
            suggestedQuestions = JSON.parse(text);
        } catch (e) {
            console.error("Error generating suggested questions:", e);
        }

        res.json({ success: true, collectionName, suggestedQuestions, message: "URL successfully processed and indexed." });
    } catch (error) {
        console.error("Error during URL upload/indexing:", error);
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/delete-source', async (req, res) => {
    try {
        const { collectionName, sourceName } = req.body;
        if (!collectionName || !sourceName) {
            return res.status(400).json({ error: 'collectionName and sourceName are required' });
        }

        const client = new QdrantClient({ 
            url: qdrantUrl, 
            apiKey: process.env.QDRANT_API_KEY 
        });

        await client.delete(collectionName, {
            wait: true,
            filter: {
                must: [
                    {
                        key: "metadata.source",
                        match: {
                            value: sourceName
                        }
                    }
                ]
            }
        });
        
        console.log(`Deleted source ${sourceName} from collection ${collectionName}`);
        res.json({ success: true });
    } catch (error) {
        console.error("Error deleting source:", error);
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

        const qdrantConfig = {
            url: qdrantUrl,
            collectionName: collectionName,
        };
        if (process.env.QDRANT_API_KEY) {
            qdrantConfig.apiKey = process.env.QDRANT_API_KEY;
        }

        const vectorStore = await QdrantVectorStore.fromExistingCollection(embeddings, qdrantConfig);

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

        // Generate dynamic follow-up questions
        let suggestedQuestions = [];
        try {
            const followupPrompt = `The user asked: "${query}". Based on this topic, suggest 3 logical follow-up questions the user could ask next to dive deeper. Return ONLY a valid JSON array of 3 strings. Example: ["What about X?", "How does Y work?", "Can you explain Z?"]`;
            const qResponse = await llm.invoke([new HumanMessage(followupPrompt)]);
            const text = qResponse.content.replace(/```json/g, '').replace(/```/g, '').trim();
            suggestedQuestions = JSON.parse(text);
        } catch(e) {
            console.error("Error generating follow-ups:", e);
        }

        res.json({
            answer: response.content,
            suggestedQuestions: suggestedQuestions,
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

app.post('/api/summary', async (req, res) => {
    try {
        const { collectionName } = req.body;
        if (!collectionName) return res.status(400).json({ error: 'collectionName is required' });

        const embeddings = new CohereEmbeddings({ apiKey: process.env.COHERE_API_KEY, model: "embed-english-v3.0" });
        
        const qdrantConfig = { url: qdrantUrl, collectionName };
        if (process.env.QDRANT_API_KEY) qdrantConfig.apiKey = process.env.QDRANT_API_KEY;
        
        const vectorStore = await QdrantVectorStore.fromExistingCollection(embeddings, qdrantConfig);
        
        const retriever = vectorStore.asRetriever({ k: 8 });
        const retrievedChunks = await retriever.invoke("What is the main topic, summary, and key points of this document?");
        
        const contextText = retrievedChunks.map(chunk => chunk.pageContent).join('\n\n');
        
        const systemPrompt = `You are an AI generating a comprehensive Study Guide / Briefing Document based on the provided context. Format the output elegantly in Markdown. Include:
1. **Executive Summary**: A high-level overview.
2. **Key Concepts & Definitions**: Bullet points of important terms.
3. **FAQ**: 3 common questions and answers.
Do not mention that you are an AI or using context. Just generate the guide.

--- CONTEXT ---
${contextText}
----------------`;

        const response = await llm.invoke([new SystemMessage(systemPrompt), new HumanMessage("Generate the study guide.")]);
        res.json({ summary: response.content });
    } catch (error) {
        console.error("Error generating summary:", error);
        res.status(500).json({ error: error.message });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});
