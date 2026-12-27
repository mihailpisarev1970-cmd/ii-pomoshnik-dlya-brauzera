chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'EXTRACT_PAGE_CONTENT') {
    const pageTitle = document.title;
    const bodyText = document.body.innerText.replace(/\s+/g, ' ').trim();
    const detectedData = detectPostAndComments();

    sendResponse({
      title: pageTitle,
      url: window.location.href,
      fullText: bodyText.slice(0, 15000),
      post: detectedData.post
    });
  }
  return true;
});

function detectPostAndComments() {
  const modalBox = document.querySelector('#wk_layer, #wl_post, .wk_view, .LayerPopup');
  const context = modalBox || document;

  const postSelectors = [
    '.wl_post_text',
    '.wall_post_text',
    '.post_content',
    '.PostText',
    'article',
    '[role="article"]'
  ];
  
  let mainPostText = '';
  for (const selector of postSelectors) {
    const el = context.querySelector(selector);
    if (el && el.innerText.trim().length > 10) {
      mainPostText = el.innerText.replace(/\s+/g, ' ').trim();
      break;
    }
  }

  if (!mainPostText) {
    const h1 = document.querySelector('h1')?.innerText || '';
    const p = document.querySelector('p')?.innerText || '';
    mainPostText = `${h1}\n${p}`.trim();
  }

  return {
    post: mainPostText.slice(0, 3000)
  };
}