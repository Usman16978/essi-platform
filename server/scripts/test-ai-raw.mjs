const key = process.env.AI_API_KEY || '';
const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
  body: JSON.stringify({ model: 'llama-3.1-8b-instant', messages: [{ role: 'user', content: 'say hi' }], max_tokens: 10 }),
});
console.log('status:', res.status);
console.log('body:', (await res.text()).slice(0, 300));
