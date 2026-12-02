const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
const MODEL = "@cf/qwen/qwen3.8-27b";
function json(data, status=200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {...cors, "Content-Type":"application/json; charset=utf-8", "Cache-Control":"no-store"}
  });
}
function cleanRepeatedText(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const output = [];
  const seenHeadings = new Set();
  const normalize = value => value.replace(/^\s*#{1,6}\s*/, '').replace(/[**_`]/g, '').replace(/[.,:;!?]+$/g, '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('ru');
  for (let line of lines) {
    let words = line.trim().split(/\s+/).filter(Boolean);
    let changed = true;
    while (changed && words.length > 1) {
      changed = false;
      for (let size = Math.min(5, Math.floor(words.length / 2)); size >= 1 && !changed; size--) {
        for (let i = 0; i + size * 2 <= words.length; i++) {
          const clean = token => token.replace(/^[#*_`]+|[#*_`]+$/g, '').replace(/[.,:;!?]+$/g, '').toLocaleLowerCase('ru');
          const first = words.slice(i, i + size).map(clean).join(' ');
          const second = words.slice(i + size, i + size * 2).map(clean).join(' ');
          if (first && first === second) {
            const punctuation = words[i + size * 2 - 1].match(/[.,:;!?]+$/)?.[0] || '';
            if (punctuation && !/[.,:;!?]$/.test(words[i + size - 1])) words[i + size - 1] += punctuation;
            words.splice(i + size, size);
            changed = true;
            break;
          }
        }
      }
    }
    line = words.join(' ');
    if (!line.trim()) { if (output.length && output[output.length - 1] !== '') output.push(''); continue; }
    const isHeading = /^\s*#{1,6}\s+/.test(line);
    const key = normalize(line);
    if (['исходное решение', 'решение задачи'].includes(key)) continue;
    if (isHeading) { if (seenHeadings.has(key)) continue; seenHeadings.add(key); }
    if (output.length && output[output.length - 1] && normalize(output[output.length - 1]) === key) continue;
    output.push(line);
  }
  return output.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
function extractText(result) {
  if (typeof result === "string") return result.trim();
  if (!result || typeof result !== "object") return "";
  if (typeof result.response === "string") return result.response.trim();
  if (typeof result.output_text === "string") return result.output_text.trim();
  const choiceText = result.choices?.[0]?.message?.content;
  if (typeof choiceText === "string") return choiceText.trim();
  if (Array.isArray(choiceText)) {
    return choiceText.map(part => typeof part === "string" ? part : (part?.text || "")).join("\n").trim();
  }
  return "";
}
export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, {headers:cors});
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      if (request.method !== "GET") return json({error:"Use GET"},405);
      if (!env.AI || typeof env.AI.run !== "function") {
        return json({ok:false,error:"Не подключена привязка Workers AI. Добавь Binding типа Workers AI с именем AI."},503);
      }
      return json({ok:true, model:MODEL, service:"Cloudflare Workers AI"});
    }

    if (url.pathname !== "/explain") return json({error:"Not found"},404);
    if (request.method !== "POST") return json({error:"Use POST"},405);
    if (!env.AI || typeof env.AI.run !== "function") {
      return json({error:"Не подключена привязка Workers AI (AI)."},503);
    }

    let body;
    try { body = await request.json(); }
    catch { return json({error:"Некорректный JSON"},400); }

    const task = String(body.task || "").slice(0,1000);
    const answer = String(body.answer || "").slice(0,2000);
    const steps = Array.isArray(body.steps)
      ? body.steps.slice(0,40).map((s,i)=>({
          n:i+1,
          formula:String(s.formula||"").slice(0,500),
          explanation:String(s.explanation||"").slice(0,700)
        }))
      : [];
    if (!task || !steps.length) return json({error:"Недостаточно данных для объяснения"},400);

    // Per-IP daily quota. KV is eventually consistent; this is a practical
    // best-effort limit, not a strict atomic counter under simultaneous requests.
    let quotaRecord = null;
    if (env.AI_QUOTA) {
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const day = new Date().toISOString().slice(0,10);
      const key = `ai:${day}:${ip}`;
      const used = Number(await env.AI_QUOTA.get(key) || 0);
      const limit = Math.max(1, Math.min(100, Number(env.AI_DAILY_LIMIT) || 20));
      if (used >= limit) {
        return json({error:`Дневной лимит ИИ исчерпан (${limit} объяснений). Обычный режим остаётся доступен.`},429);
      }
      quotaRecord = {key, used};
    }

    const mode = body.mode === "step" ? "step" : "full";
    const idx = Number.isInteger(body.stepIndex) ? body.stepIndex : -1;
    const system = `Ты — терпеливый учитель математики, объясняющий школьнику 10 класса на русском языке.
Твоя задача — НЕ решать заново и НЕ менять ответ. Математический ответ и шаги уже вычислены SymPy.
Объясняй только переданные данные. Не выдумывай пропущенные преобразования и не утверждай, что проверил то, чего нет в данных.
Объясняй простыми словами: что сделали, почему это допустимо, какое правило использовали, как получилась следующая строка.
Указывай ограничения и ОДЗ, если они очевидно следуют из задачи, но не делай вид, что SymPy всегда сохранил их.
Пиши кратко и понятно, обычно 4–8 шагов. Начинай сразу с первого шага: не добавляй заголовки «Исходное решение», «Решение задачи» и вступление. Не повторяй заголовки, названия шагов и одинаковые фразы. Используй Markdown: заголовки вида ### Шаг 1, списки и жирный текст. Формулы записывай только в LaTeX: отдельная формула между $$ и $$, короткая формула внутри текста между одиночными $. Не показывай обратные слеши как обычный текст, не заключай весь ответ в тройные кавычки или code block. Не добавляй повторы. Не придумывай преобразования, которых нет в переданных шагах.`;
    const prompt = mode === "step"
      ? `Задача: ${task}\nОтвет вычислителя: ${answer}\nВсе шаги: ${JSON.stringify(steps)}\nПодробно объясни шаг номер ${idx+1}: что именно изменилось относительно соседних шагов, почему это можно сделать, и какое правило использовано. Если соседних шагов недостаточно для точного вывода, скажи об этом.`
      : `Задача: ${task}\nОтвет вычислителя: ${answer}\nШаги вычислителя: ${JSON.stringify(steps)}\nСоставь понятное, но компактное учебное объяснение всего решения. Начни сразу с первого шага. Не повторяй формулировки и названия шагов. Для каждого переданного шага объясни действие и его причину в 1–2 предложениях. Не добавляй преобразования, которых нет в данных. В конце один раз укажи итоговый ответ. Проверку подстановкой добавляй только если она действительно возможна по переданным данным.`;

    let result;
    try {
      result = await env.AI.run(MODEL, {
        messages: [
          {role:"system", content:system},
          {role:"user", content:prompt}
        ],
        max_completion_tokens:1200,
        temperature:0.2,
        frequency_penalty:0.3,
        reasoning_effort:"low"
      });
    } catch (error) {
      const message = String(error?.message || error || "");
      return json({error: message.includes("quota") || message.includes("limit")
        ? "Бесплатная дневная квота Cloudflare AI исчерпана. Попробуй завтра."
        : "Cloudflare AI временно не смог обработать запрос. Попробуй ещё раз позже."},502);
    }

    const explanation = cleanRepeatedText(extractText(result));
    if (!explanation) return json({error:"Модель не вернула текстовое объяснение. Попробуй ещё раз."},502);

    if (quotaRecord && env.AI_QUOTA) {
      await env.AI_QUOTA.put(quotaRecord.key, String(quotaRecord.used+1), {expirationTtl:172800});
    }
    return json({explanation, model:MODEL});
  }
};
