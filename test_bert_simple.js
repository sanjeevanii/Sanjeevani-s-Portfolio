import { pipeline } from '@xenova/transformers';

async function test() {
  const ner = await pipeline('token-classification', 'Xenova/bert-base-NER', { quantized: true });
  const raw = await ner("Hi Sanjeevani", { ignore_labels: ['O'], aggregation_strategy: 'simple' });
  console.log(raw);
}
test();
