import { pipeline, type Pipeline } from "@xenova/transformers";

const MODEL_NAME = "Xenova/all-MiniLM-L6-v2";
const EMBEDDING_DIM = 384;

let embedder: Pipeline | null = null;
let initPromise: Promise<Pipeline> | null = null;

async function getEmbedder(): Promise<Pipeline> {
  if (embedder) return embedder;

  if (!initPromise) {
    initPromise = pipeline("feature-extraction", MODEL_NAME);
    embedder = await initPromise;
  } else {
    embedder = await initPromise;
  }

  return embedder;
}

export async function generateEmbedding(text: string): Promise<number[]> {
  const model = await getEmbedder();

  // Truncate long text to avoid memory issues
  const truncated = text.slice(0, 8192);

  const output = await model(truncated, {
    pooling: "mean",
    normalize: true,
  });

  // Convert to plain array
  return Array.from(output.data as Float32Array);
}

export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  const model = await getEmbedder();

  // Process in batches to manage memory
  const BATCH_SIZE = 32;
  const results: number[][] = [];

  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE);
    const truncated = batch.map((t) => t.slice(0, 8192));

    const outputs = await model(truncated, {
      pooling: "mean",
      normalize: true,
    });

    // Extract embeddings from batch output
    const data = outputs.data as Float32Array;
    for (let j = 0; j < batch.length; j++) {
      const start = j * EMBEDDING_DIM;
      const end = start + EMBEDDING_DIM;
      results.push(Array.from(data.slice(start, end)));
    }
  }

  return results;
}

export function emailToEmbeddingText(email: {
  subject: string;
  snippet: string;
  fromEmail: string;
  fromName?: string;
  bodyText?: string;
}): string {
  const parts = [
    email.subject,
    email.snippet,
    email.fromName || email.fromEmail,
  ];

  // Include first part of body if available
  if (email.bodyText) {
    parts.push(email.bodyText.slice(0, 2000));
  }

  return parts.filter(Boolean).join(" ");
}

export { EMBEDDING_DIM };
