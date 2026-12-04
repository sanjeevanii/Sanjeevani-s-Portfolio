import { pipeline, env } from '@xenova/transformers';

// Disable local models since we are running in the browser and loading from HF Hub
env.allowLocalModels = false;
env.useBrowserCache = true;

class PipelineSingleton {
  static task = 'token-classification';
  static model = 'Xenova/bert-base-NER';
  static instance = null;

  static async getInstance(progress_callback = null) {
    if (this.instance === null) {
      this.instance = await pipeline(this.task, this.model, {
        quantized: true,
        progress_callback,
      });
    }
    return this.instance;
  }
}

// Listen for messages from the main thread
self.addEventListener('message', async (event) => {
  const { type, text } = event.data;

  if (type === 'init') {
    try {
      await PipelineSingleton.getInstance((x) => {
        // x is an object like { status: 'progress', name: '...', file: '...', progress: 42.5, loaded: ..., total: ... }
        // Extract the numeric progress percentage
        const pct = typeof x === 'number' ? x : (x && typeof x.progress === 'number' ? x.progress : 0);
        self.postMessage({ status: 'progress', progress: pct });
      });
      self.postMessage({ status: 'ready' });
    } catch (err) {
      self.postMessage({ status: 'error', error: err.message });
    }
  } else if (type === 'infer') {
    try {
      const ner = await PipelineSingleton.getInstance();
      const output = await ner(text, { ignore_labels: ['O'] });
      self.postMessage({ status: 'complete', output });
    } catch (err) {
      self.postMessage({ status: 'error', error: err.message });
    }
  }
});
