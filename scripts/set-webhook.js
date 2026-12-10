const token = process.env.BOT_TOKEN;
const webhookUrl = process.env.WEBHOOK_URL;
const secret = process.env.WEBHOOK_SECRET;

if (!token || !webhookUrl) {
  throw new Error('BOT_TOKEN و WEBHOOK_URL لازم هستند.');
}

(async () => {
  const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: webhookUrl,
      secret_token: secret,
      allowed_updates: ['message', 'callback_query']
    })
  });

  console.log(await res.json());
})();
