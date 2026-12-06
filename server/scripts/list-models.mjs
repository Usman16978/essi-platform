const key = process.env.AI_API_KEY || '';
const res = await fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: `Bearer ${key}` } });
console.log('status:', res.status);
const data = await res.json().catch(() => null);
const ids = (data?.data ?? []).map((m) => m.id);
console.log('count:', ids.length);
console.log(ids.filter((id) => /llama|qwen|gpt-oss|mixtral|gemma/i.test(id)).slice(0, 25).join('\n'));
