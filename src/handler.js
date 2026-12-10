const BOT_TOKEN = process.env.BOT_TOKEN;
const API = `https://api.telegram.org/bot${BOT_TOKEN}`;

const SUPPORT_GROUP_ID = String(process.env.SUPPORT_GROUP_ID || '');
const OPERATOR_IDS = String(process.env.OPERATOR_IDS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || '';

async function tg(method, payload = {}) {
  const res = await fetch(`${API}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  const data = await res.json().catch(() => ({}));
  if (!data.ok) {
    throw new Error(`Telegram ${method} failed: ${data.description || res.status}`);
  }
  return data.result;
}

function isSupportGroup(chatId) {
  return String(chatId) === SUPPORT_GROUP_ID;
}

function isOperator(userId) {
  return OPERATOR_IDS.includes(String(userId));
}

function customerTag(userId) {
  return `#cid:${userId}`;
}

function getText(msg) {
  return msg.text || msg.caption || '';
}

function parseCustomerIdFromMessage(msg) {
  if (!msg) return null;
  const text = getText(msg);
  const match = text.match(/#cid:(\d+)/);
  return match ? Number(match[1]) : null;
}

async function getThreadIdFromPinned(userId) {
  try {
    const chat = await tg('getChat', { chat_id: userId });
    const pinned = chat.pinned_message;
    if (!pinned) return null;

    const rows = pinned.reply_markup?.inline_keyboard || [];
    for (const row of rows) {
      for (const btn of row) {
        const data = btn.callback_data || '';
        if (data.startsWith('support_topic:')) {
          const id = Number(data.split(':')[1]);
          if (Number.isFinite(id)) return id;
        }
      }
    }

    const text = getText(pinned);
    const match = text.match(/support_topic:(\d+)/);
    return match ? Number(match[1]) : null;
  } catch (error) {
    console.warn('getChat/pinned failed:', error.message);
    return null;
  }
}

async function createSupportTopic(user) {
  const parts = [
    user.first_name || '',
    user.last_name || '',
    user.username ? `@${user.username}` : '',
    String(user.id)
  ].filter(Boolean);

  let name = parts.join(' | ');
  if (name.length > 128) name = name.slice(0, 128);

  const topic = await tg('createForumTopic', {
    chat_id: SUPPORT_GROUP_ID,
    name
  });

  return topic.message_thread_id;
}

async function pinTopicMapping(userId, threadId) {
  const message = await tg('sendMessage', {
    chat_id: userId,
    text: '✅ پشتیبانی فعال شد. هر متن، عکس یا ویسی بفرستید؛ تیم پشتیبانی پاسخ می‌دهد.',
    disable_notification: true,
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: 'شروع گفتگو',
            callback_data: `support_topic:${threadId}`
          }
        ]
      ]
    }
  });

  try {
    await tg('pinChatMessage', {
      chat_id: userId,
      message_id: message.message_id,
      disable_notification: true
    });
  } catch (error) {
    console.warn('pinChatMessage failed:', error.message);
  }
}

async function getOrCreateTopic(user) {
  const existingThreadId = await getThreadIdFromPinned(user.id);
  if (existingThreadId) return existingThreadId;

  const threadId = await createSupportTopic(user);
  await pinTopicMapping(user.id, threadId);

  await tg('sendMessage', {
    chat_id: SUPPORT_GROUP_ID,
    message_thread_id: threadId,
    text: [
      '👤 مشتری جدید',
      `نام: ${user.first_name || ''} ${user.last_name || ''}`.trim(),
      `یوزرنیم: ${user.username ? '@' + user.username : '—'}`,
      `آیدی عددی: ${user.id}`,
      '',
      'برای پاسخ، روی پیام همان مشتری Reply بزنید.'
    ].join('\n')
  });

  return threadId;
}

async function sendCustomerMessageToTopic(message, threadId) {
  const userId = message.from.id;
  const tag = customerTag(userId);

  if (message.text) {
    return tg('sendMessage', {
      chat_id: SUPPORT_GROUP_ID,
      message_thread_id: threadId,
      text: `👤 ${tag}\n\n${message.text}`,
      disable_web_page_preview: true
    });
  }

  if (
    message.voice ||
    message.audio ||
    message.photo ||
    message.video ||
    message.document ||
    message.animation
  ) {
    const caption = `${message.caption || ''}\n\n${tag}`.trim();

    return tg('copyMessage', {
      chat_id: SUPPORT_GROUP_ID,
      message_thread_id: threadId,
      from_chat_id: message.chat.id,
      message_id: message.message_id,
      caption
    });
  }

  if (message.sticker) {
    await tg('copyMessage', {
      chat_id: SUPPORT_GROUP_ID,
      message_thread_id: threadId,
      from_chat_id: message.chat.id,
      message_id: message.message_id
    });

    return tg('sendMessage', {
      chat_id: SUPPORT_GROUP_ID,
      message_thread_id: threadId,
      text: `برای پاسخ به استیکر، روی این پیام Reply بزنید.\n👤 ${tag}`
    });
  }

  return tg('sendMessage', {
    chat_id: SUPPORT_GROUP_ID,
    message_thread_id: threadId,
    text: `👤 ${tag}\n\nنوع پیام پشتیبانی نمی‌شود. لطفاً متن یا ویس بفرستید.`
  });
}

async function handleCustomerMessage(message) {
  const user = message.from;
  if (!user || user.is_bot) return;

  if (message.text === '/start') {
    await tg('sendMessage', {
      chat_id: user.id,
      text:
        'سلام 👋\n' +
        'برای مشاهده محصولات و ثبت سفارش، مینی‌اپ را باز کنید.\n' +
        'همچنین می‌توانید همین‌جا متن یا ویس بفرستید تا مستقیم با پشتیبانی صحبت کنید.',
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: '🛍 باز کردن مینی‌اپ',
              web_app: { url: process.env.MINIAPP_URL }
            }
          ]
        ]
      }
    });
    return;
  }

  if (message.web_app_data) {
    const threadId = await getOrCreateTopic(user);

    await tg('sendMessage', {
      chat_id: SUPPORT_GROUP_ID,
      message_thread_id: threadId,
      text:
        `📦 داده جدید از مینی‌اپ\n` +
        `👤 ${customerTag(user.id)}\n\n` +
        message.web_app_data.data
    });

    await tg('sendMessage', {
      chat_id: user.id,
      text: '✅ سفارش شما ثبت شد. پشتیبانی به‌زودی پیگیری می‌کند.'
    });
    return;
  }

  const threadId = await getOrCreateTopic(user);
  await sendCustomerMessageToTopic(message, threadId);
}

async function handleOperatorMessage(message) {
  if (!isOperator(message.from.id)) return;

  if (!message.is_topic_message || !message.message_thread_id) {
    await tg('sendMessage', {
      chat_id: message.chat.id,
      text: 'این پیام باید داخل Topic یکی از مشتری‌ها ارسال شود.'
    });
    return;
  }

  if (message.text?.startsWith('/')) {
    return;
  }

  const reply = message.reply_to_message;
  if (!reply) {
    await tg('sendMessage', {
      chat_id: message.chat.id,
      message_thread_id: message.message_thread_id,
      text:
        'برای ارسال پاسخ، روی پیام همان مشتری Reply بزنید. ' +
        'پیام مشتری با #cid:... مشخص شده است.',
      reply_to_message_id: message.message_id
    });
    return;
  }

  const customerId = parseCustomerIdFromMessage(reply);
  if (!customerId) {
    await tg('sendMessage', {
      chat_id: message.chat.id,
      message_thread_id: message.message_thread_id,
      text:
        'نتوانستم شناسه مشتری را پیدا کنم. ' +
        'روی پیامی Reply بزنید که #cid:... دارد.',
      reply_to_message_id: message.message_id
    });
    return;
  }

  await tg('copyMessage', {
    chat_id: customerId,
    from_chat_id: message.chat.id,
    message_id: message.message_id
  });

  try {
    await tg('sendMessage', {
      chat_id: message.chat.id,
      message_thread_id: message.message_thread_id,
      text: `✅ ارسال شد به ${customerTag(customerId)}`,
      reply_to_message_id: message.message_id,
      disable_notification: true
    });
  } catch (error) {
    // نادیده گرفتن خطای پیام تأیید
  }
}

async function handleCallbackQuery(query) {
  const data = query.data || '';

  if (data.startsWith('support_topic:')) {
    await tg('answerCallbackQuery', {
      callback_query_id: query.id,
      text: 'گفتگو فعال است. پیام یا ویس بفرستید.'
    });
    return;
  }

  await tg('answerCallbackQuery', { callback_query_id: query.id });
}

async function handleUpdate(update) {
  if (update.message) {
    const message = update.message;

    if (isSupportGroup(message.chat.id)) {
      await handleOperatorMessage(message);
    } else if (message.chat.type === 'private') {
      await handleCustomerMessage(message);
    }
  } else if (update.callback_query) {
    await handleCallbackQuery(update.callback_query);
  }
}

exports.webhook = async (event) => {
  const secret = event.headers['x-telegram-bot-api-secret-token'];
  if (WEBHOOK_SECRET && secret !== WEBHOOK_SECRET) {
    return { statusCode: 403, body: 'Forbidden' };
  }

  let update;
  try {
    update = JSON.parse(event.body || '{}');
  } catch (error) {
    return { statusCode: 400, body: 'Bad Request' };
  }

  try {
    await handleUpdate(update);
  } catch (error) {
    console.error('handleUpdate error:', error);
  }

  return { statusCode: 200, body: 'ok' };
};
