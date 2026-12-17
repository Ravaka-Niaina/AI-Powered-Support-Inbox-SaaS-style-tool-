import { mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { createWriteStream } from "node:fs";
import { fileURLToPath } from "node:url";

const MODEL_FILENAME = "hf_bartowski_Llama-3.2-1B-Instruct-Q4_K_M.gguf";
const MODEL_SIZE_BYTES = 807_694_464;
const MODEL_URL =
  "https://huggingface.co/bartowski/Llama-3.2-1B-Instruct-GGUF/resolve/067b946cf014b7c697f3654f621d577a3e3afd1c/Llama-3.2-1B-Instruct-Q4_K_M.gguf";
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const modelPath = path.join(projectRoot, "models", MODEL_FILENAME);

if (process.env.SKIP_MODEL_DOWNLOAD === "1") {
  console.log("Skipping local AI model download (SKIP_MODEL_DOWNLOAD=1).");
} else {
  await ensureModel();
}

async function ensureModel() {
  await mkdir(path.dirname(modelPath), { recursive: true });
  try {
    const modelStat = await stat(modelPath);
    if (modelStat.size === MODEL_SIZE_BYTES) {
      console.log(`Local AI model already exists: ${path.relative(projectRoot, modelPath)}`);
      return;
    }
    console.log("Existing local AI model is incomplete; downloading a fresh copy.");
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }

  const temporaryPath = `${modelPath}.${process.pid}.part`;

  try {
    console.log("Downloading local AI model (~771 MB) from Hugging Face...");
    const response = await fetch(MODEL_URL);
    if (!response.ok || !response.body) {
      throw new Error(`Model download failed: HTTP ${response.status} ${response.statusText}`);
    }

    const contentLength = response.headers.get("content-length");
    if (contentLength && Number(contentLength) !== MODEL_SIZE_BYTES) {
      throw new Error(
        `Model download has unexpected size: expected ${MODEL_SIZE_BYTES} bytes, got ${contentLength}.`,
      );
    }

    await pipeline(response.body, createWriteStream(temporaryPath, { flags: "wx" }));
    const downloadedSize = (await stat(temporaryPath)).size;
    if (downloadedSize !== MODEL_SIZE_BYTES) {
      throw new Error(
        `Model download is incomplete: expected ${MODEL_SIZE_BYTES} bytes, got ${downloadedSize}.`,
      );
    }

    await rename(temporaryPath, modelPath);
    console.log(`Local AI model saved to ${path.relative(projectRoot, modelPath)}.`);
  } finally {
    await rm(temporaryPath, { force: true });
  }
}
