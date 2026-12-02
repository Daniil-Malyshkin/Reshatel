// Локальный smoke-тест обработчика Worker без настоящего запроса к модели.
// Запуск: node test_worker.mjs из папки worker.
import fs from 'node:fs/promises';

const source = await fs.readFile(new URL('./index.js', import.meta.url), 'utf8');
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const values = new Map();
let modelCalls = 0;
const env = {
  AI: {
    async run(model, payload) {
      modelCalls++;
      if (model !== '@cf/qwen/qwen3.8-27b') throw new Error('Неверная модель');
      if (payload.max_completion_tokens !== 1200) throw new Error('Неверный лимит токенов');
      return { choices: [{ message: { content: '### Исходное решение\n\n### Шаг 1. Исходное уравнение Исходное уравнение\nЗаписываем исходное уравнение.' } }] };
    }
  },
  AI_QUOTA: {
    async get(key) { return values.get(key) || null; },
    async put(key, value) { values.set(key, value); }
  },
  AI_DAILY_LIMIT: '20'
};
const makeRequest = () => new Request('https://worker.example/explain', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'CF-Connecting-IP': '203.0.113.5' },
  body: JSON.stringify({ mode: 'full', task: '2x+3=11', answer: 'x=4', steps: [{ formula: '2x+3=11', explanation: 'Исходное уравнение.' }] })
});

let firstData;
for (let i = 0; i < 20; i++) {
  const response = await worker.fetch(makeRequest(), env);
  const data = await response.json();
  if (response.status !== 200) throw new Error(`Запрос ${i + 1} не прошёл: ${JSON.stringify(data)}`);
  if (data.explanation.includes('Исходное решение') || data.explanation.includes('Решение задачи')) throw new Error('Вводный заголовок не удалён');
  if (data.explanation.includes('Исходное уравнение Исходное уравнение')) throw new Error('Повтор заголовка не удалён');
  if (i === 0) firstData = data;
}
const blocked = await worker.fetch(makeRequest(), env);
if (blocked.status !== 429) throw new Error(`Ожидался лимит 429, получено ${blocked.status}`);
if ([...values.values()][0] !== '20') throw new Error('KV-счётчик не равен 20');
if (modelCalls !== 20) throw new Error('Модель была вызвана после достижения лимита');
const health = await worker.fetch(new Request('https://worker.example/health'), env);
const healthData = await health.json();
if (!healthData.ok || healthData.model !== '@cf/qwen/qwen3.8-27b') throw new Error('Проверка health не прошла');
console.log('Worker mock tests OK: 20 успешных запросов, 21-й заблокирован, дубликат удалён, /health OK.');
console.log(JSON.stringify(firstData));
