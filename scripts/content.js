(function () {
    "use strict";

    // Test case:
    // I+B = C&D
    // https://www.phind.com/search?home=true#autoSubmit=false&prompt=I%2BB+%3D+C%26D
    // https://www.phind.com/search?home=true#prompt=I%2BB+%3D+C%26D&autoSubmit=false
    // https://claude.ai/#autoSubmit=true&prompt=I+B%20=%20C&D
    // https://claude.ai/#prompt=I+B%20=%20C&D&autoSubmit=true
    let debug = true;

    // scripts/content-utils.js 需要在 content.js 之前載入（已在 manifest.json 中排序）。
    // 這樣可以把純邏輯抽離出來，讓專案可以用 Node 跑單元測試。
    const ContentUtils = window.ChatGPTToolkitContentUtils;
    if (!ContentUtils) {
        console.error('[ChatGPTToolkit] Missing ChatGPTToolkitContentUtils; check manifest.json script order.');
        return;
    }

    function b64EncodeUnicode(str) {
        // NOTE: 為了讓這些純邏輯能寫單元測試，已抽到 scripts/content-utils.js
        // 這裡保留原本函式名稱，避免重構時不小心改到呼叫點。
        return ContentUtils.b64EncodeUnicode(str);
    }

    function isBase64Unicode(str) {
        // Base64編碼後的字串僅包含 A-Z、a-z、0-9、+、/、= 這些字元
        //
        // 解碼後的字串應該是合法的 UTF-8 序列
        // 使用 TextDecoder 檢查是否可以成功解碼為 Unicode 字串
        //
        // NOTE: 判斷/解碼細節已抽到 scripts/content-utils.js（可單元測試），這裡保留註解與介面。
        return ContentUtils.isBase64Unicode(str);
    }

    function b64DecodeUnicode(str) {
        // NOTE: scripts/content-utils.js 的版本會回傳「解碼後的字串」（可能是空字串）。
        // 原始版本會印出 decoded 並在空字串時 fallback 回傳原始 str，所以這裡保留同樣行為。
        const decoded = ContentUtils.b64DecodeUnicode(str);
        if (debug) console.log('decoded:', decoded, 'decoded length', decoded?.length);
        return (!!decoded && decoded.length > 0) ? decoded : str;
    }

    // 取得 URI 查詢字串中的參數值
    function getUriComponent(segment, name) {
        return ContentUtils.getUriComponent(segment, name);
    }

    // 為了相容於一開始的設計，怕使用者傳入不合格式的 prompt 內容，所以要特殊處理
    function flexiblePromptDetection(hash) {
        // 找到 prompt= 的位置 (假設 prompt 參數總是在最後一位)
        //
        // 因為 Chrome 的 Site search 在使用者輸入 %s 內容時，會自動判斷要用哪一種編碼方式
        // 如果有 Query String 的話，他會自動用 encodeURIComponent 進行編碼
        // 如果沒有 Query String 的話，他會自動用 encodeURI 進行編碼。
        // 這個 encodeURI 方法不會對某些保留的字元進行編碼，例如 ";", "/", "?", ":", "@", "&", "=", "+", "$", 和 "#"。
        // 因此我們要特別處理這個狀況！
        //
        // NOTE: 為了可測試性，prompt parsing 已抽到 scripts/content-utils.js。
        // 這裡保留原函式名稱，但行為一致：會依 location.search 來處理 encodeURI/encodeURIComponent 的差異。
        return ContentUtils.flexiblePromptDetection(hash, location.search);
    }

    // ---------------------------------------------------------------------
    // Shared / reusable helpers (避免各站重複邏輯)
    // ---------------------------------------------------------------------

    // 將多行文字填入 contentEditable 容器：每一行建立一個 <p>，確保換行呈現一致。
    function fillContentEditableWithParagraphs(target, text) {
        if (!target) return;
        const lines = (text || '').split('\n');
        target.innerHTML = '';
        lines.forEach(line => {
            const paragraph = document.createElement('p');
            paragraph.innerText = line;
            target.appendChild(paragraph);
        });
    }

    // 將文字填入 <textarea> 並觸發 input，讓網站框架能收到變更通知。
    function fillTextareaAndDispatchInput(textarea, text) {
        if (!textarea) return;
        textarea.value = text;
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
    }

    /**
     * 通用輪詢器：固定間隔檢查 DOM，直到 tick() 回傳 true 或重試耗盡。
     * - tick 允許是 async (例如需要等待剪貼簿讀取或延遲)。
     * - 這個 helper 只負責「何時停」，不改變各站的 DOM 操作細節。
     */
    function startRetryInterval({ intervalMs = 500, retries = 10, tick }) {
        let remaining = retries;
        const ti = setInterval(async () => {
            try {
                const shouldStop = await tick();
                if (shouldStop) {
                    clearInterval(ti);
                    return;
                }
            } catch (e) {
                // 保持原本的「失敗就繼續重試」特性，避免單次例外讓整個 interval 掛掉。
            }

            remaining--;
            if (remaining <= 0) {
                clearInterval(ti);
            }
        }, intervalMs);
        return ti;
    }

    // ---------------------------------------------------------------------
    // Feature Toggle Settings
    // ---------------------------------------------------------------------
    let featureToggles = {
        autoFill: true,           // Default: enabled
        ctrlEnter: true           // Default: enabled
    };

    // Feature toggle mapping for storage keys
    const FEATURE_TOGGLE_KEYS = {
        autoFill: 'chatgpttoolkit.featureToggle.autoFill',
        ctrlEnter: 'chatgpttoolkit.featureToggle.ctrlEnter'
    };

    // Load feature toggles from chrome.storage.sync
    // This is async, but we set defaults first for immediate execution
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
        const storageKeys = Object.values(FEATURE_TOGGLE_KEYS);
        chrome.storage.sync.get(storageKeys, (items) => {
            // Update feature toggles with stored values (if they exist)
            Object.keys(FEATURE_TOGGLE_KEYS).forEach(feature => {
                const storageKey = FEATURE_TOGGLE_KEYS[feature];
                if (items.hasOwnProperty(storageKey)) {
                    featureToggles[feature] = items[storageKey];
                }
            });
            if (debug) console.log('[ChatGPTToolkit] Feature toggles loaded:', featureToggles);
        });
    }

    let prompt = '';
    let autoSubmit = false;
    let pasteImage = false;
    let tool = '';
    let pastingImage = false;
    let modelIntent = 'keep';
    let think = false;
    let thinkSpecified = false;
    let extendedThink = false;
    let extendedThinkSpecified = false;
    let modelPreferenceRequired = false;
    let modelPreferenceDone = true;
    let modelPreferenceInProgress = false;
    let modelPreferenceAttempts = 0;
    let modelPreferenceWaitLogTs = 0;
    let modelVerboseDebug = false;
    const MAX_MODEL_PREFERENCE_ATTEMPTS = 200;

    function modelLog(...args) {
        if (!debug && !modelVerboseDebug) return;
        console.log('[ChatGPTToolkit][model]', ...args);
    }

    function modelTrace(...args) {
        if (!modelVerboseDebug) return;
        console.log('[ChatGPTToolkit][model][trace]', ...args);
    }

    const getParamsFromHash = () => {
        // 解析 hash 中的查詢字串並取得所需的參數
        let hash = location.hash.substring(1);
        if (!hash) return [null, false, false];

        if (debug) console.log('hash: ', hash);

        // NOTE: 這段邏輯會被多個站點共用，因此抽到 scripts/content-utils.js 方便單元測試。
        // 這裡仍維持「把結果寫回 prompt/autoSubmit/pasteImage/tool 這些 closure 變數」的行為。
        const parsed = ContentUtils.parseToolkitHash(hash, location.search);
        prompt = parsed.prompt;
        autoSubmit = parsed.autoSubmit;
        pasteImage = parsed.pasteImage;
        tool = parsed.tool;
        modelIntent = parsed.modelIntent || 'keep';
        think = !!parsed.think;
        thinkSpecified = !!parsed.thinkSpecified;
        extendedThink = !!parsed.extendedThink;
        extendedThinkSpecified = !!parsed.extendedThinkSpecified;
        modelVerboseDebug = !!parsed.debugModel;
        modelPreferenceRequired = modelIntent !== 'keep';
        modelPreferenceDone = !modelPreferenceRequired;
        modelPreferenceAttempts = 0;
        modelPreferenceWaitLogTs = 0;

        if (debug) console.log('prompt: ', prompt);
        if (debug) console.log('autoSubmit: ', autoSubmit);
        if (debug) console.log('pasteImage: ', pasteImage);
        if (debug) console.log('tool: ', tool);
        modelLog('intent:', modelIntent, {
            think,
            thinkSpecified,
            extendedThink,
            extendedThinkSpecified,
            modelVerboseDebug,
        });

        // 沒有 prompt、沒有 tool，且沒有模型偏好時就不處理
        if (!prompt && !tool && modelIntent === 'keep') {
            return [null, false, false];
        }

        return [prompt, autoSubmit, pasteImage];
    };

    const clearHash = () => {
        if (history.replaceState) {
            history.replaceState(null, document.title, window.location.pathname + window.location.search);
        } else {
            window.location.hash = '';
        }
    };

    // ---------------------------------------------------------------------
    // Site: Gemini (gemini.google.com)
    // - 支援: AutoFill / AutoSubmit / pasteImage / tool=image
    // ---------------------------------------------------------------------
    if (location.hostname === 'gemini.google.com') {
        // Check if autoFill feature is enabled
        if (!featureToggles.autoFill) {
            if (debug) console.log('[ChatGPTToolkit] AutoFill feature is disabled for Gemini');
            // Don't return here - continue to other features
        } else {
            getParamsFromHash();
            if (!prompt && !tool) return;

        let toolImageClicked = false;
        let promptFilled = false;
        let pastingGeminiImage = false;
        let geminiImagePasteAttempted = false;
        let submitted = false;

        const tryClickImageToolButton = () => {
            if (toolImageClicked) return;
            if (tool !== 'image') return;

            const buttons = [...document.querySelectorAll('button')];
            for (const button of buttons) {
                const textContent = (button.textContent || '').replace(/\s+/g, ' ').trim();
                if (!textContent) continue;

                const isMatch =
                    textContent.includes('生成圖片') ||
                    textContent.toLowerCase().includes('create image');

                if (!isMatch) continue;
                if (button.disabled) continue;

                toolImageClicked = true;
                button.focus();
                button.click();
                return;
            }
        };

        startRetryInterval({
            intervalMs: 500,
            retries: 30,
            tick: async () => {
                tryClickImageToolButton();

                const textarea = document.querySelector('chat-window .textarea');
                if (textarea && prompt && !promptFilled) {
                    // Gemini 的輸入框是 contentEditable，因此用 <p> 逐行填入以保留換行
                    fillContentEditableWithParagraphs(textarea, prompt);
                    promptFilled = true;
                }

                if (textarea && pasteImage && !pastingGeminiImage && !geminiImagePasteAttempted) {
                    pastingGeminiImage = true;
                    geminiImagePasteAttempted = true;
                    if (debug) console.log('Gemini: 貼上圖片中');
                    await delay(300); // 等待 Gemini 網頁的圖片貼上事件被註冊才能開始
                    await fetchClipboardImageAndSimulatePaste(textarea);
                    if (debug) console.log('Gemini: 貼上圖片完成');
                    pastingGeminiImage = false;
                }

                const button = document.querySelector('chat-window button.send-button');
                const canSubmit =
                    button &&
                    !button.disabled &&
                    promptFilled &&
                    autoSubmit &&
                    !submitted &&
                    !pastingGeminiImage &&
                    (!pasteImage || geminiImagePasteAttempted) &&
                    (tool !== 'image' || toolImageClicked);

                if (canSubmit) {
                    submitted = true;
                    button.focus();
                    setTimeout(() => {
                        // Gemini 一定要先 focus() 才能按下 click()
                        button.click();
                    }, 500);
                }

                const done =
                    (!prompt || promptFilled) &&
                    (!pasteImage || geminiImagePasteAttempted) &&
                    (!autoSubmit || submitted) &&
                    (tool !== 'image' || toolImageClicked);

                if (done) {
                    clearHash();
                }

                return done;
            }
        });
        } // end if featureToggles.autoFill

        return;
    }

    // ---------------------------------------------------------------------
    // Site: Claude (claude.ai)
    // - 支援: AutoFill / AutoSubmit
    // ---------------------------------------------------------------------
    if (location.hostname === 'claude.ai') {
        if (!featureToggles.autoFill) {
            if (debug) console.log('[ChatGPTToolkit] AutoFill feature is disabled for Claude');
            return;
        }
        
        const [prompt, autoSubmit] = getParamsFromHash();
        if (!prompt) return;

        startRetryInterval({
            intervalMs: 500,
            retries: 10,
            tick: () => {
                const textarea = document.querySelector('div[contenteditable]');
                if (!textarea) return false;

                // Claude 的輸入框是 contentEditable，因此用 <p> 逐行填入以保留換行
                fillContentEditableWithParagraphs(textarea, prompt);

                const button = document.querySelector('button');
                if (!button) return false;

                if (autoSubmit) {
                    button.focus();
                    setTimeout(() => {
                        button.click();
                    }, 500);
                }

                return true;
            }
        });

        return;
    }

    // ---------------------------------------------------------------------
    // Site: Phind (www.phind.com)
    // - 支援: AutoFill / AutoSubmit
    // ---------------------------------------------------------------------
    if (location.hostname === 'www.phind.com') {
        if (!featureToggles.autoFill) {
            if (debug) console.log('[ChatGPTToolkit] AutoFill feature is disabled for Phind');
            return;
        }
        
        const [prompt, autoSubmit] = getParamsFromHash();
        if (!prompt) return;

        startRetryInterval({
            intervalMs: 500,
            retries: 10,
            tick: () => {
                const textarea = document.querySelector('textarea[name="q"]');
                if (!textarea) return false;

                fillTextareaAndDispatchInput(textarea, prompt);

                if (autoSubmit) {
                    textarea.form.submit();
                }

                return true;
            }
        });

        return;
    }

    // ---------------------------------------------------------------------
    // Site: Perplexity (www.perplexity.ai)
    // - 支援: AutoFill / AutoSubmit
    // ---------------------------------------------------------------------
    if (location.hostname === 'www.perplexity.ai') {
        if (!featureToggles.autoFill) {
            if (debug) console.log('[ChatGPTToolkit] AutoFill feature is disabled for Perplexity');
            return;
        }
        
        const [prompt, autoSubmit] = getParamsFromHash();
        if (!prompt) return;

        startRetryInterval({
            intervalMs: 500,
            retries: 10,
            tick: () => {
                const textarea = document.querySelector('textarea[autofocus]');
                if (!textarea) return false;

                fillTextareaAndDispatchInput(textarea, prompt);

                if (autoSubmit) {
                    setTimeout(() => {
                        const buttons = textarea.parentElement.querySelectorAll('button');
                        buttons[buttons.length - 1].click();
                    }, 500);
                }

                return true;
            }
        });

        return;
    }

    // ---------------------------------------------------------------------
    // Site: Groq (groq.com)
    // - 支援: AutoFill / AutoSubmit
    // ---------------------------------------------------------------------
    if (location.hostname === 'groq.com') {
        if (!featureToggles.autoFill) {
            if (debug) console.log('[ChatGPTToolkit] AutoFill feature is disabled for Groq');
            return;
        }
        
        const [prompt, autoSubmit] = getParamsFromHash();
        if (!prompt) return;

        startRetryInterval({
            intervalMs: 500,
            retries: 10,
            tick: () => {
                const textarea = document.getElementById('chat');
                if (!textarea) return false;

                fillTextareaAndDispatchInput(textarea, prompt);

                if (autoSubmit) {
                    setTimeout(() => {
                        const btn = textarea.parentElement.querySelector('button');
                        btn.click();
                    }, 2000);
                }

                return true;
            }
        });

        return;
    }

    // Default logic for ChatGPT below.

    /**
     * ChatGPT 的輸入框是 `#prompt-textarea` (contentEditable)。
     * 這裡用 innerHTML 寫入 <p> 包裹的內容，並觸發 input 事件讓 React 能接到變更。
     *
     * NOTE: 這個行為是既有邏輯的一部分（可能允許 prompt 中含有 HTML），重構時刻意不改變。
     */
    function setChatGPTPromptEditor(editorDiv, promptText) {
        if (!editorDiv) return;
        editorDiv.innerHTML = '<p>' + promptText + '</p>'
        editorDiv.dispatchEvent(new Event("input", { bubbles: true }));
        editorDiv.focus();
    }

    const AutoFillFromURI = async (textarea) => {

        // 呼叫這個函式會渲染 Closure 的 prompt, autoSubmit, pasteImage 變數
        getParamsFromHash();

        if (prompt && textarea) {

            // 新版已經改為 div + contentEditable 的方式，所以要改變填入內容的方式
            setChatGPTPromptEditor(textarea, prompt);

            // textarea.value = prompt;
            // textarea.dispatchEvent(new Event("input", { bubbles: true }));
            // textarea.focus();
            // textarea.setSelectionRange(textarea.value.length, textarea.value.length); //將選擇範圍設定為文本的末尾
            // textarea.scrollTop = textarea.scrollHeight; // 自動捲動到最下方

            // 如果有 autoSubmit 參數，並且值為 true，就等初始按鈕加入之後才能自動送出，因為還有可能會貼上圖片

            clearHash();
        } else if (modelIntent !== 'keep') {
            clearHash();
        }
    }

    function normalizeText(value) {
        return (value || '').replace(/\s+/g, ' ').trim().toLowerCase();
    }

    function isElementVisible(element) {
        if (!element) return false;
        const style = window.getComputedStyle(element);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
    }

    function collectVisibleMenuActionElements() {
        const menuRoots = [
            ...document.querySelectorAll('[role="menu"], [data-radix-menu-content], [data-radix-popper-content-wrapper]')
        ].filter(isElementVisible);

        if (menuRoots.length === 0) {
            return [];
        }

        const elements = [];
        menuRoots.forEach(root => {
            elements.push(...root.querySelectorAll('button, [role="menuitem"], [role="menuitemradio"], [data-radix-collection-item]'));
        });

        return elements.filter(isElementVisible);
    }

    function findElementByTextTokens(elements, includeTokens, excludeTokens = []) {
        return elements.find(element => {
            const text = normalizeText(
                `${element.innerText || element.textContent || ''} ${element.getAttribute('aria-label') || ''}`
            );
            if (!text) return false;

            const containsIncludeToken = includeTokens.some(token => text.includes(token));
            if (!containsIncludeToken) return false;

            const containsExcludeToken = excludeTokens.some(token => text.includes(token));
            return !containsExcludeToken;
        });
    }

    function getModelSwitcherButton() {
        const selectors = [
            'button[data-testid="model-switcher-dropdown-button"]',
            'button[aria-label*="模型选择器"]',
            'button[aria-label*="model switcher"]',
            'button[aria-label*="切换模型"]',
            'button[aria-label*="switch model"]',
        ];

        for (const selector of selectors) {
            const candidates = [...document.querySelectorAll(selector)].filter(isElementVisible);
            if (candidates.length > 0) {
                return candidates[0];
            }
        }
        return null;
    }

    function isModelMenuOpenByButtonState(button) {
        if (!button) return false;
        return button.getAttribute('aria-expanded') === 'true' || button.getAttribute('data-state') === 'open';
    }

    function getCurrentChatGPTModelMode() {
        const switcher = getModelSwitcherButton();
        if (!switcher) return 'unknown';

        const text = normalizeText(
            `${switcher.getAttribute('aria-label') || ''} ${switcher.innerText || switcher.textContent || ''}`
        );
        if (text.includes('instant')) return 'instant';
        if (text.includes('thinking') || text.includes('思考')) return 'thinking';
        return 'auto';
    }

    async function openModelSwitcherMenu() {
        const switcher = getModelSwitcherButton();
        if (!switcher) {
            modelLog('cannot open model menu: switcher button not found');
            return false;
        }

        modelTrace('model switcher expanded before open:', switcher.getAttribute('aria-expanded'));
        if (isModelMenuOpenByButtonState(switcher)) {
            return true;
        }

        const attemptOpen = async () => {
            switcher.focus();
            switcher.click();
            await delay(180);
            if (isModelMenuOpenByButtonState(switcher)) return true;
            if (collectVisibleMenuActionElements().length > 0) return true;

            switcher.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
            switcher.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
            switcher.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
            switcher.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true, cancelable: true }));
            await delay(180);

            return isModelMenuOpenByButtonState(switcher) || collectVisibleMenuActionElements().length > 0;
        };

        const opened = await attemptOpen();
        if (!opened) {
            modelTrace('model switcher did not open after click/keyboard attempts');
            return false;
        }

        modelTrace('model switcher expanded after open:', switcher.getAttribute('aria-expanded'));
        return true;
    }

    async function selectChatGPTModelMode(targetMode) {
        const opened = await openModelSwitcherMenu();
        if (!opened) return false;

        let candidates = [];
        for (let i = 0; i < 8; i++) {
            candidates = collectVisibleMenuActionElements();
            if (candidates.length > 0) break;
            await delay(120);
        }
        if (candidates.length === 0) {
            modelLog('model menu options not found');
            return false;
        }
        modelTrace('model menu candidate count:', candidates.length);
        modelTrace('model menu candidates:', candidates.map(c => normalizeText(`${c.innerText || c.textContent || ''} ${c.getAttribute('aria-label') || ''}`)));

        const includeTokens = targetMode === 'instant'
            ? ['instant']
            : ['thinking', '思考'];

        const target = findElementByTextTokens(candidates, includeTokens);
        if (!target) {
            modelLog('target model option not found:', targetMode);
            return false;
        }

        target.click();
        await delay(180);

        const currentMode = getCurrentChatGPTModelMode();
        if (targetMode === 'instant') return currentMode === 'instant';
        return currentMode === 'thinking';
    }

    function getThinkingPillButton() {
        const pills = [...document.querySelectorAll('button.__composer-pill')].filter(isElementVisible);
        return pills.find(pill => {
            const text = normalizeText(
                `${pill.innerText || pill.textContent || ''} ${pill.getAttribute('aria-label') || ''}`
            );
            return text.includes('thinking')
                || text.includes('思考')
                || text.includes('发散')
                || text.includes('發散')
                || text.includes('extended');
        }) || null;
    }

    function getThinkingStrengthMode() {
        const pill = getThinkingPillButton();
        if (!pill) return 'none';

        const text = normalizeText(
            `${pill.innerText || pill.textContent || ''} ${pill.getAttribute('aria-label') || ''}`
        );
        if (text.includes('发散') || text.includes('發散') || text.includes('extended')) {
            return 'extended';
        }
        return 'default';
    }

    async function selectThinkingStrengthMode(targetStrength) {
        const pill = getThinkingPillButton();
        if (!pill) {
            modelLog('thinking pill not found');
            return false;
        }

        if (pill.getAttribute('aria-expanded') !== 'true') {
            pill.click();
            await delay(120);
        }

        let candidates = [];
        const controlsId = pill.getAttribute('aria-controls');
        if (controlsId) {
            const menuRoot = document.getElementById(controlsId);
            if (menuRoot && isElementVisible(menuRoot)) {
                candidates = [
                    ...menuRoot.querySelectorAll('button, [role="menuitem"], [role="menuitemradio"], [data-radix-collection-item]')
                ].filter(isElementVisible);
            }
        }

        for (let i = 0; i < 8 && candidates.length === 0; i++) {
            candidates = collectVisibleMenuActionElements();
            if (candidates.length > 0) break;
            await delay(120);
        }
        if (candidates.length === 0) {
            modelLog('thinking strength menu options not found');
            return false;
        }
        modelTrace('thinking strength candidate count:', candidates.length);
        modelTrace('thinking strength candidates:', candidates.map(c => normalizeText(`${c.innerText || c.textContent || ''} ${c.getAttribute('aria-label') || ''}`)));

        let target;
        if (targetStrength === 'extended') {
            target = findElementByTextTokens(candidates, ['发散', '發散', 'extended']);
        } else {
            target = findElementByTextTokens(
                candidates,
                ['默认', '預設', 'default', '思考', 'thinking'],
                ['发散', '發散', 'extended']
            );
        }

        if (!target) {
            modelLog('target thinking strength option not found:', targetStrength);
            return false;
        }

        target.click();
        await delay(180);
        return getThinkingStrengthMode() === targetStrength;
    }

    async function maybeApplyChatGPTModelPreference() {
        if (!modelPreferenceRequired || modelPreferenceDone || modelPreferenceInProgress) return;
        if (modelPreferenceAttempts >= MAX_MODEL_PREFERENCE_ATTEMPTS) {
            modelPreferenceDone = true;
            modelLog('fallback: max attempts reached, keep autosubmit only');
            return;
        }

        modelPreferenceInProgress = true;
        modelPreferenceAttempts += 1;

        try {
            modelLog(`attempt ${modelPreferenceAttempts}/${MAX_MODEL_PREFERENCE_ATTEMPTS}`, 'intent:', modelIntent);

            const targetMode = modelIntent === 'instant' ? 'instant' : 'thinking';
            let currentMode = getCurrentChatGPTModelMode();
            modelLog('current mode:', currentMode, 'target mode:', targetMode);

            if (currentMode !== targetMode) {
                const modeChanged = await selectChatGPTModelMode(targetMode);
                if (!modeChanged) {
                    modelLog('model mode switch failed');
                    return;
                }
                currentMode = getCurrentChatGPTModelMode();
                modelLog('model mode after switch:', currentMode);
            }

            if (targetMode === 'thinking') {
                const targetStrength = modelIntent === 'thinking_extended' ? 'extended' : 'default';
                const currentStrength = getThinkingStrengthMode();
                modelLog('current thinking strength:', currentStrength, 'target strength:', targetStrength);

                if (currentStrength !== targetStrength) {
                    const strengthChanged = await selectThinkingStrengthMode(targetStrength);
                    if (!strengthChanged) {
                        modelLog('thinking strength switch failed');
                        return;
                    }
                    modelLog('thinking strength after switch:', getThinkingStrengthMode());
                }
            }

            modelPreferenceDone = true;
            modelLog('model preference applied successfully');
        } catch (error) {
            modelLog('model preference apply error:', error);
        } finally {
            if (!modelPreferenceDone && modelPreferenceAttempts >= MAX_MODEL_PREFERENCE_ATTEMPTS) {
                modelPreferenceDone = true;
                modelLog('fallback: switch failed repeatedly, keep autosubmit only');
            }
            modelPreferenceInProgress = false;
        }
    }

    // 抓取剪貼簿中的圖片並模擬貼上事件
    async function fetchClipboardImageAndSimulatePaste(targetElement) {
        if (!targetElement) return false;

        targetElement.focus();

        try {
            if (debug) console.log('從剪貼簿抓取圖片');
            const clipboardItems = await navigator.clipboard.read();
            for (const item of clipboardItems) {
                for (const type of item.types) {
                    if (type.startsWith('image/')) {
                        // 取得圖片 Blob
                        const blob = await item.getType(type);
                        const file = new File([blob], 'clipboard-image.png', { type });

                        // 使用 DataTransfer 模擬貼上行為
                        const dataTransfer = new DataTransfer();
                        dataTransfer.items.add(file);

                        // 建立自訂的 paste 事件
                        const pasteEvent = new ClipboardEvent('paste', {
                            bubbles: true,
                            cancelable: true,
                            clipboardData: dataTransfer
                        });

                        console.log('觸發貼上事件', pasteEvent);
                        targetElement.dispatchEvent(pasteEvent);
                        console.log('模擬貼上圖片成功');

                        return true;
                    }
                }
            }

            console.log('剪貼簿中沒有圖片');
            return false;
        } catch (error) {
            console.error('抓取剪貼簿圖片失敗:', error);
            return false;
        }
    }

    function delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    const checkForTextareaInput = setInterval(async () => {
        let textarea = document.getElementById('prompt-textarea')
        if (!!textarea) {

            // Check if autoFill feature is enabled before auto-filling from URL
            if (featureToggles.autoFill) {
                // 自動從 URL 填入提詞(Prompt)
                await AutoFillFromURI(textarea);
            }

            clearInterval(checkForTextareaInput);
        };
    }, 60);

    // ---------------------------------------------------------------------
    // ChatGPT: pasteImage / autoSubmit state machine
    // ---------------------------------------------------------------------

    // 處理 pasteImage 的狀態（一次性動作：成功後會把 pasteImage 設為 false）
    async function maybePasteImageIntoChatGPT() {
        if (!pasteImage || pastingImage) return;

        const textarea = document.getElementById("prompt-textarea");
        if (!textarea) return;

        pastingImage = true;
        if (debug) console.log('貼上圖片中');

        // 等待 ChatGPT 網頁的圖片貼上事件被註冊才能開始
        await delay(300);
        await fetchClipboardImageAndSimulatePaste(textarea);

        if (debug) console.log('貼上圖片完成');
        pasteImage = false;
        pastingImage = false;
    }

    // 處理 autoSubmit 的狀態（前提：pasteImage 已完成或未啟用）
    function maybeAutoSubmitChatGPT() {
        if (!autoSubmit || pasteImage) return;
        if (modelPreferenceRequired && !modelPreferenceDone) {
            const now = Date.now();
            if (now - modelPreferenceWaitLogTs > 1000) {
                modelLog('waiting model preference before autoSubmit');
                modelPreferenceWaitLogTs = now;
            }
            return;
        }

        const sendButton = document.querySelector('button[data-testid*="send-button"]');
        if (sendButton && !sendButton.disabled) {
            if (debug) console.log('自動提交按鈕被點擊');
            sendButton.click();
            autoSubmit = false;
        }
    }

    // 使用高頻輪詢是因為 ChatGPT 的按鈕/輸入框會動態建立，且貼圖/送出需要抓「可操作」的瞬間。
    setInterval(async () => {
        await maybeApplyChatGPTModelPreference();
        await maybePasteImageIntoChatGPT();
        maybeAutoSubmitChatGPT();
    }, 60);

    // 檢查是否有指定的文字在 DOM 中，而且是精準比對，被改過就不會判斷出來
    function isFoundTextInDOM(dom, texts = []) {
        if (typeof texts === 'string') {
            texts = [texts];
        }
        return dom && texts.includes(dom.textContent.trim());
    }

    // 填入提示(Prompt)內容
    function fillPrompt(prompt, autoSubmit = true) {
        const div = document.getElementById("prompt-textarea");
        if (div) {
            setChatGPTPromptEditor(div, prompt);

            // move cursor to the end
            const range = document.createRange();
            const sel = window.getSelection();
            range.setStart(div, 1);
            range.collapse(true);
            sel.removeAllRanges();
            sel.addRange(range);
            div.focus();

            setTimeout(() => {
                // 預設的送出按鈕
                const sendButton = document.querySelector('button[data-testid*="send-button"]');
                if (sendButton && autoSubmit) {
                    sendButton.click();
                }
            }, 50);

        }
    }

    // Add an event listener for the Ctrl+Enter key combination on document.body
    // Check if ctrlEnter feature is enabled
    if (featureToggles.ctrlEnter) {
        document.body.addEventListener('keyup', (event) => {
            if (event.ctrlKey && event.key === 'Enter') {
                // Check if the target element is a textarea
                if (event.target.tagName === 'TEXTAREA') {
                    // Locate the send button based on the relative position of the button related to the textarea
                    const container = event.target?.parentElement?.parentElement;
                    const sibling = container?.nextElementSibling;
                    const sendButton = sibling?.querySelector('button.btn-primary');
                    if (sendButton) {
                        sendButton.click();
                    }
                }
            }
        });
    }

})();
