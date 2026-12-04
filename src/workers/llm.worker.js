import { WebWorkerMLCEngineHandler } from "@mlc-ai/web-llm";

// The WebWorkerMLCEngineHandler automatically listens for messages from the 
// CreateWebWorkerMLCEngine client in the main thread and handles all LLM 
// loading, generation, and caching operations off the main thread.
const handler = new WebWorkerMLCEngineHandler();
self.onmessage = (msg) => {
  handler.onmessage(msg);
};
