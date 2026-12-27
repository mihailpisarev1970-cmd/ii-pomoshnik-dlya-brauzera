let currentAttachedImage = null;
let currentExtractedContext = null;

// Инициализация настроек
document.addEventListener('DOMContentLoaded', async () => {
  const { polzaApiKey, polzaModel, polzaApiUrl } = await chrome.storage.local.get([
    'polzaApiKey',
    'polzaModel',
    'polzaApiUrl'
  ]);
  if (polzaApiKey) document.getElementById('apiKey').value = polzaApiKey;
  if (polzaModel) document.getElementById('modelSelect').value = polzaModel;
  if (polzaApiUrl) document.getElementById('apiUrl').value = polzaApiUrl;
});

// Сохранение настроек
document.getElementById('btnSaveSettings').addEventListener('click', async () => {
  const apiKey = document.getElementById('apiKey').value.trim();
  const model = document.getElementById('modelSelect').value;
  const apiUrl = document.getElementById('apiUrl').value.trim() || 'https://api.polza.ai/v1/chat/completions';
  
  await chrome.storage.local.set({ 
    polzaApiKey: apiKey, 
    polzaModel: model,
    polzaApiUrl: apiUrl
  });
  
  document.getElementById('settingsPanel').classList.add('hidden');
  appendMessage('assistant', 'Настройки сохранены.');
});

document.getElementById('btnSettings').addEventListener('click', () => {
  document.getElementById('settingsPanel').classList.toggle('hidden');
});

// 1. Скриншот страницы
document.getElementById('btnCaptureScreen').addEventListener('click', () => {
  chrome.runtime.sendMessage({ action: 'CAPTURE_SCREEN' }, (response) => {
    if (response && response.success) {
      currentAttachedImage = response.dataUrl;
      const preview = document.getElementById('imagePreview');
      preview.src = response.dataUrl;
      document.getElementById('imagePreviewContainer').classList.remove('hidden');
      appendMessage('assistant', 'Скриншот прикреплен к запросу.');
    } else {
      appendMessage('assistant', 'Ошибка захвата экрана.');
    }
  });
});

document.getElementById('btnRemoveImage').addEventListener('click', () => {
  currentAttachedImage = null;
  document.getElementById('imagePreviewContainer').classList.add('hidden');
});

// 2. Анализ текста страницы
document.getElementById('btnAnalyzePage').addEventListener('click', async () => {
  const data = await getTabContent();
  if (data) {
    currentExtractedContext = `Заголовок: ${data.title}\nURL: ${data.url}\nТекст страницы:\n${data.fullText}`;
    appendMessage('assistant', `Текст страницы получен (${data.fullText.length} симв.). Напишите вопрос или нажмите «Отправить».`);
  }
});

// 3. Генерация комментария К ПОСТУ (строго до 300 символов)
document.getElementById('btnFindComments').addEventListener('click', async () => {
  const data = await getTabContent();
  if (!data) return;

  if (!data.post) {
    appendMessage('assistant', 'Текст поста на странице не найден.');
    return;
  }

  const prompt = `ТЕКСТ ПОСТА:\n"${data.post}"\n\nЗадача: Напиши яркий, живой, экспертный комментарий к этому посту для поддержания дискуссии. Соблюдай строгое ограничение: длина комментария должна быть СТРОГО ДО 300 символов.`;

  document.getElementById('promptInput').value = 'Напиши комментарий к посту (до 300 символов)';
  currentExtractedContext = prompt;
  appendMessage('assistant', `Пост обнаружен:\n«${data.post.slice(0, 180)}...»\n\nНажмите «Отправить» для генерации комментария.`);
});

// Отправка запроса в LLM
document.getElementById('btnSend').addEventListener('click', handleSend);

async function handleSend() {
  const inputEl = document.getElementById('promptInput');
  const userText = inputEl.value.trim();
  if (!userText && !currentAttachedImage && !currentExtractedContext) return;

  appendMessage('user', userText || 'Сгенерировать комментарий');
  inputEl.value = '';

  const { polzaApiKey, polzaModel, polzaApiUrl } = await chrome.storage.local.get([
    'polzaApiKey',
    'polzaModel',
    'polzaApiUrl'
  ]);

  if (!polzaApiKey) {
    appendMessage('assistant', 'Ошибка: укажите Polza API Key в настройках (⚙️).');
    return;
  }

  const endpoint = polzaApiUrl || 'https://api.polza.ai/v1/chat/completions';
  const model = polzaModel || 'gpt-4o';
  appendMessage('assistant', 'Генерация ответа...');

  try {
    const payloadMessages = [
      {
        role: 'system',
        content: 'Ты профессиональный комментатор и SMM-эксперт. Отвечай живым языком, по делу, без вводных фраз и строго до 300 символов.'
      }
    ];

    let contentParts = [];
    let combinedText = '';

    if (currentExtractedContext) {
      combinedText += `[КОНТЕКСТ]:\n${currentExtractedContext}\n\n`;
    }
    if (userText) {
      combinedText += `[ИНСТРУКЦИЯ]:\n${userText}`;
    }

    if (currentAttachedImage) {
      contentParts.push({ type: 'text', text: combinedText || 'Проанализируй скриншот.' });
      contentParts.push({
        type: 'image_url',
        image_url: { url: currentAttachedImage }
      });
      payloadMessages.push({ role: 'user', content: contentParts });
    } else {
      payloadMessages.push({ role: 'user', content: combinedText });
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${polzaApiKey}`
      },
      body: JSON.stringify({
        model: model,
        messages: payloadMessages,
        temperature: 0.7,
        max_tokens: 200
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      updateLastAssistantMessage(`Ошибка сервера (${response.status}): ${errorText}`);
      return;
    }

    const resData = await response.json();
    
    // Сброс контекста
    currentAttachedImage = null;
    currentExtractedContext = null;
    document.getElementById('imagePreviewContainer').classList.add('hidden');

    if (resData.choices && resData.choices[0]) {
      let reply = resData.choices[0].message.content.trim();
      reply = reply.replace(/^["'«]|["'»]$/g, '');

      if (reply.length > 300) {
        reply = reply.slice(0, 297) + '...';
      }
      
      updateLastAssistantMessage(`${reply}\n\n[Длина: ${reply.length} симв.]`);
    } else {
      updateLastAssistantMessage(`Ошибка структуры ответа: ${JSON.stringify(resData)}`);
    }
  } catch (err) {
    updateLastAssistantMessage(`Сетевая ошибка: ${err.message}. Проверьте доступность URL: ${endpoint} и баланс API.`);
  }
}

async function getTabContent() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return null;

  try {
    return await chrome.tabs.sendMessage(tab.id, { action: 'EXTRACT_PAGE_CONTENT' });
  } catch (e) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js']
      });
      return await chrome.tabs.sendMessage(tab.id, { action: 'EXTRACT_PAGE_CONTENT' });
    } catch (err) {
      appendMessage('assistant', 'Обновите страницу во вкладке (F5) и попробуйте снова.');
      return null;
    }
  }
}

function appendMessage(role, text) {
  const history = document.getElementById('chatHistory');
  const msg = document.createElement('div');
  msg.className = `message ${role}`;
  msg.innerText = text;
  history.appendChild(msg);
  history.scrollTop = history.scrollHeight;
}

function updateLastAssistantMessage(text) {
  const history = document.getElementById('chatHistory');
  const assistantMsgs = history.querySelectorAll('.message.assistant');
  if (assistantMsgs.length > 0) {
    assistantMsgs[assistantMsgs.length - 1].innerText = text;
  } else {
    appendMessage('assistant', text);
  }
  history.scrollTop = history.scrollHeight;
}