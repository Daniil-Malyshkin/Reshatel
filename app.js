(async function bootReshатель() {
const PYODIDE_VERSION = '0.27.7';
const PYODIDE_BASE = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
let pyodide = null;
let pyodideScriptPromise = null;
let engineLoading = false;
let engineReady = false;
let splashDismissed = false;
let currentSteps = [];
let selectedStep = -1;
const AI_ENDPOINT = 'https://reshatel-ai-gemini.danmalyschkin2009.workers.dev';
const AI_QUOTA_KEY = 'reshatel_ai_quota_v1';
const AI_DAILY_LIMIT = 20;
let aiBusy = false;
function localDateKey(){const now=new Date();const pad=value=>String(value).padStart(2,'0');return `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}`;}
function quotaState(){const today=localDateKey();let q={date:today,count:0};try{q=JSON.parse(localStorage.getItem(AI_QUOTA_KEY)||'null')||q;}catch(e){}if(!q||q.date!==today||!Number.isFinite(q.count)||q.count<0)q={date:today,count:0};return q;}
function updateQuota(){const q=quotaState(),left=Math.max(0,AI_DAILY_LIMIT-q.count);const el=$('aiQuota');if(el)el.textContent=`Осталось ИИ-объяснений: ${left} из ${AI_DAILY_LIMIT}`;const b=$('explainAllBtn');if(b&&left===0)b.title='Дневной лимит ИИ исчерпан; обычное объяснение доступно без ограничений.';}
function consumeAIQuota(){const q=quotaState();if(q.count>=AI_DAILY_LIMIT)throw new Error('На сегодня закончились ИИ-объяснения. Обычный режим работает без ограничений. Лимит обновится завтра.');q.count++;localStorage.setItem(AI_QUOTA_KEY,JSON.stringify(q));updateQuota();}
function getAIEndpoint(){ return AI_ENDPOINT; }
function setAIBusy(value){aiBusy=value; const b=$('explainAllBtn'); if(b){b.disabled=value||!currentSteps.length;b.textContent=value?'ИИ готовит объяснение…':'Объяснить с ИИ';}}
const $ = (id) => document.getElementById(id);
const status = $('engineStatus');
const topStatus = $('topEngineStatus');
const input = $('taskInput');
const solveBtn = $('solveBtn');
const mathKeyboard = $('mathKeyboard');
const inputCard = input?.closest('.input-card');
const keyboardBackdrop = $('keyboardBackdrop');
const workspaceGrid = document.querySelector('.workspace-grid');
// The keyboard is moved to <body> so its fixed bottom-sheet position is not
// affected by the backdrop-filter on the input card (Safari/iOS behaviour).
if (mathKeyboard) document.body.appendChild(mathKeyboard);

// Выбор темы сохраняется на устройстве; режим system следует настройке ОС.
const THEME_KEY = 'reshatel_theme_v1';
function getTheme() { try { return localStorage.getItem(THEME_KEY) || 'system'; } catch { return 'system'; } }
function applyTheme(theme, save = true) {
  const selected = ['system','light','dark'].includes(theme) ? theme : 'system';
  document.documentElement.dataset.theme = selected;
  if (save) { try { localStorage.setItem(THEME_KEY, selected); } catch (error) { console.warn('Не удалось сохранить тему:', error); } }
  document.querySelectorAll('[data-theme-choice]').forEach(button => {
    const active = button.dataset.themeChoice === selected;
    button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active));
  });
  const dark = selected === 'dark' || (selected === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.content = dark ? '#07152c' : '#edf5ff';
}
applyTheme(getTheme(), false);
document.querySelectorAll('[data-theme-choice]').forEach(button => button.addEventListener('click', () => applyTheme(button.dataset.themeChoice)));
const colorSchemeQuery = window.matchMedia?.('(prefers-color-scheme: dark)');
const syncSystemTheme = () => { if (getTheme() === 'system') applyTheme('system', false); };
colorSchemeQuery?.addEventListener?.('change', syncSystemTheme);
if (!colorSchemeQuery?.addEventListener) colorSchemeQuery?.addListener?.(syncSystemTheme);

// Встроенная математическая клавиатура появляется при фокусе в поле ввода.
function setKeyboardOpen(open) {
  if (!mathKeyboard || !inputCard) return;
  const isOpen = Boolean(open);
  mathKeyboard.hidden = !isOpen;
  if (keyboardBackdrop) keyboardBackdrop.hidden = !isOpen;
  inputCard.classList.toggle('keyboard-open', isOpen);
  document.body.classList.toggle('keyboard-is-open', isOpen);
  input?.setAttribute('aria-expanded', String(isOpen));
  $('toggleKeyboardBtn')?.setAttribute('aria-expanded', String(isOpen));

  if (isOpen) {
    mathKeyboard.setAttribute('aria-hidden', 'false');
    // The expression card is pinned above the keyboard by CSS. Keep the
    // insertion point visible when a long page was scrolled before opening.
    requestAnimationFrame(() => {
      if (!inputCard.classList.contains('keyboard-open')) return;
      if (window.matchMedia('(min-width: 1081px)').matches) {
        const rect = inputCard.getBoundingClientRect();
        if (rect.top < 88 || rect.bottom > window.innerHeight - 24) {
          window.scrollBy({top: rect.top - 104, behavior: 'instant'});
        }
      }
      input?.focus({preventScroll: true});
    });
  } else {
    mathKeyboard.setAttribute('aria-hidden', 'true');
  }
}
input?.addEventListener('focus', () => setKeyboardOpen(true));
$('toggleKeyboardBtn')?.addEventListener('mousedown', event => event.preventDefault());
$('toggleKeyboardBtn')?.addEventListener('click', () => {
  const shouldOpen = Boolean(mathKeyboard?.hidden);
  setKeyboardOpen(shouldOpen);
  if (shouldOpen) input?.focus({ preventScroll: true });
  else input?.blur();
});
$('hideKeyboardBtn')?.addEventListener('click', () => { setKeyboardOpen(false); input?.blur(); });
keyboardBackdrop?.addEventListener('click', () => { setKeyboardOpen(false); input?.blur(); });
document.addEventListener('pointerdown', event => {
  const clickedInput = inputCard?.contains(event.target);
  const clickedKeyboard = mathKeyboard?.contains(event.target);
  if (!clickedInput && !clickedKeyboard) setKeyboardOpen(false);
});

// В настройках доступно только оформление. Адрес Worker фиксирован в публичной сборке.
function openSettings() {
  applyTheme(getTheme(), false);
  $('settingsModal').hidden = false;
}
function closeSettings() { $('settingsModal').hidden = true; setActiveNav(activePage); }
document.querySelectorAll('[data-open-settings]').forEach(button => button.addEventListener('click', openSettings));
$('closeSettings')?.addEventListener('click', closeSettings);
$('settingsDone')?.addEventListener('click', closeSettings);
$('settingsModal')?.addEventListener('click', event => { if (event.target.dataset.settingsClose) closeSettings(); });

// Навигация переключает полноценные экраны, сохраняя один и тот же интерфейс на телефоне, планшете и ПК.
let activePage = 'solve';
function setActiveNav(page = activePage) {
  document.querySelectorAll('[data-nav]').forEach(item => {
    const active = item.dataset.nav === page;
    item.classList.toggle('active', active);
    if (active) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });
}
function showPage(page) {
  if (!['solve', 'history'].includes(page)) return;
  activePage = page;
  document.querySelectorAll('[data-page]').forEach(section => {
    section.hidden = section.dataset.page !== page;
  });
  setActiveNav(page);
  setKeyboardOpen(false);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
$('historyBackBtn')?.addEventListener('click', () => showPage('solve'));
document.querySelectorAll('[data-nav]').forEach(button => button.addEventListener('click', () => {
  const target = button.dataset.nav;
  if (target === 'settings') { setActiveNav('settings'); openSettings(); return; }
  showPage(target);
}));

// Надстрочная запись хранится прямо в поле ввода (например, x³ или 16¹⁄₂).
// Перед отправкой решателю она преобразуется обратно в x^(3) или 16^(1/2).
const SUPERSCRIPT_TO_ASCII = {
  '⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9',
  '⁻':'-','⁺':'+','⁄':'/','․':'.'
};
function superscriptToMath(value) {
  return String(value || '').replace(/[⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹⁄․]+/g, run => {
    const exponent = [...run].map(ch => SUPERSCRIPT_TO_ASCII[ch] ?? ch).join('');
    return /^[-+]?\d+(?:\.\d+)?$/.test(exponent) ? `^${exponent}` : `^(${exponent})`;
  });
}
const getTaskText = () => superscriptToMath(String(input.value || '').replace(/\u00a0/g, ' ')).trim();

// Установка PWA: показываем кнопку только когда браузер сам сообщает,
// что приложение можно установить. После установки кнопка скрывается.
let deferredInstallPrompt = null;
const installButton = $('installBtn');
const isRunningInstalled = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
if (installButton && isRunningInstalled()) installButton.hidden = true;
window.addEventListener('beforeinstallprompt', event => {
  if (isRunningInstalled()) return;
  event.preventDefault();
  deferredInstallPrompt = event;
  if (installButton) installButton.hidden = false;
});
installButton?.addEventListener('click', async () => {
  if (!deferredInstallPrompt) {
    const isAppleMobile = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    toast(isAppleMobile
      ? 'Для установки нажми «Поделиться» в браузере → «На экран Домой».'
      : 'Открой меню браузера и выбери «Установить приложение» или «Добавить на главный экран».');
    return;
  }
  const promptEvent = deferredInstallPrompt;
  deferredInstallPrompt = null;
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice?.outcome === 'accepted' && installButton) installButton.hidden = true;
  } catch (error) {
    console.warn('Не удалось открыть установку приложения:', error);
    toast('Не получилось открыть установку. Попробуй через меню браузера.');
  }
});
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  if (installButton) installButton.hidden = true;
});

// Some browsers (notably iOS Safari) do not expose beforeinstallprompt.
// Keep a manual-install button available there instead of hiding installation.
if (installButton && !isRunningInstalled()) {
  window.addEventListener('load', () => {
    window.setTimeout(() => {
      if (!isRunningInstalled() && !deferredInstallPrompt) installButton.hidden = false;
    }, 1200);
  }, { once: true });
}

function setStatus(kind, text) {
  [status, topStatus].forEach(node => { if (!node) return; node.className = `status ${kind || ''}`; const label = node.querySelector('span'); if (label) label.textContent = text; });
  const splashStatus = $('startupStatus'); if (splashStatus) splashStatus.textContent = text;
}
function revealApplication() {
  if (splashDismissed) return;
  splashDismissed = true;
  const splash = $('startupScreen');
  if (splash) { splash.classList.add('is-hidden'); setTimeout(() => splash.remove(), 550); }
}
$('startupContinue')?.addEventListener('click', revealApplication);
$('startupRetry')?.addEventListener('click', () => { $('startupRetry').hidden = true; $('startupContinue').hidden = true; initEngine(); });
function toast(text) {
  const el = $('toast'); el.textContent = text; el.classList.add('show');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('show'), 1900);
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
function displayMath(value) {
  const toSuper = {'0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','-':'⁻','+':'⁺','/':'⁄','.':'․'};
  return String(value ?? '').replace(/\*\*/g, '^').replace(/\^\s*\(([^()]+)\)|\^\s*([+-]?\d+(?:\.\d+)?)/g,
    (_, grouped, simple) => [...(grouped ?? simple).replace(/\s+/g, '')].map(ch => toSuper[ch] || ch).join(''));
}
async function loadScript(url) {
  if (typeof window.loadPyodide === 'function') return;
  if (pyodideScriptPromise) return pyodideScriptPromise;
  pyodideScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-pyodide-loader]');
    const script = existing || document.createElement('script');
    script.src = url;
    script.dataset.pyodideLoader = 'true';
    script.onload = resolve;
    script.onerror = () => {
      pyodideScriptPromise = null;
      script.remove();
      reject(new Error('Не удалось загрузить вычислительный модуль.'));
    };
    if (!existing) document.head.appendChild(script);
  });
  return pyodideScriptPromise;
}
async function initEngine() {
  if (engineLoading || engineReady) return;
  engineLoading = true;
  $('startupRetry').hidden = true;
  $('startupContinue').hidden = true;
  solveBtn.disabled = true;
  setStatus('', 'Загрузка математического ядра…');
  try {
    // Показываем интерфейс сразу: загрузка Pyodide/SymPy идёт в фоне.
    // Регистрация Service Worker не блокирует запуск вычислителя.
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('./service-worker.js').catch(error =>
        console.warn('Не удалось зарегистрировать офлайн-кэш:', error)
      );
    }
    await loadScript(PYODIDE_BASE + 'pyodide.js');
    if (!pyodide) pyodide = await loadPyodide({ indexURL: PYODIDE_BASE });
    setStatus('', 'Загрузка SymPy…');
    await pyodide.loadPackage('sympy');
    const response = await fetch('./solver.py');
    if (!response.ok) throw new Error('Не удалось открыть solver.py');
    const source = await response.text();
    pyodide.runPython(source);
    pyodide.runPython('from js import console\nconsole.log("Solver core ready")');
    solveBtn.disabled = false;
    engineReady = true;
    setStatus('ready', navigator.onLine ? 'Вычислитель готов' : 'Работа без интернета');
    $('networkNote').textContent = 'Математические вычисления выполняются на устройстве';
    revealApplication();
  } catch (error) {
    console.error(error);
    setStatus('error', 'Не удалось загрузить вычислитель');
    $('networkNote').textContent = 'Для первой загрузки требуется интернет';
    $('startupStatus').textContent = 'Не удалось загрузить вычислитель. Проверь интернет.';
    $('startupRetry').hidden = false; $('startupContinue').hidden = false;
    toast('Не удалось подготовить вычислитель. Можно повторить загрузку.');
  } finally {
    engineLoading = false;
  }
}

function renderResult(result) {
  $('resultArea').hidden = false; $('welcomeNote').hidden = true;
  workspaceGrid?.classList.remove('is-welcome');
  $('answerText').textContent = displayMath(result.answer || '—');
  currentSteps = result.steps || []; selectedStep = -1;
  $('stepCount').textContent = `${currentSteps.length} ${plural(currentSteps.length, 'шаг', 'шага', 'шагов')}`;
  $('clarifyBtn').disabled = true;
  $('explainAllBtn').disabled = !currentSteps.length;
  $('explainBasicBtn').disabled = !currentSteps.length;
  $('stepsList').innerHTML = currentSteps.map((step, i) => `
    <article class="step-card" data-step="${i}" tabindex="0" role="button" aria-pressed="false">
      <div class="step-top"><span class="step-number">${i + 1}</span><span class="step-caption">ШАГ ${i + 1}</span></div>
      <div class="step-formula">${escapeHtml(displayMath(step.formula))}</div>
      ${step.explanation ? `<div class="step-explanation">${escapeHtml(step.explanation)}</div>` : ''}
    </article>`).join('');
  document.querySelectorAll('.step-card').forEach(card => {
    const choose = () => selectStep(Number(card.dataset.step));
    card.addEventListener('click', choose);
    card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } });
  });
}
function plural(n, one, few, many) {
  const n10=n%10,n100=n%100; if(n10===1&&n100!==11)return one; if(n10>=2&&n10<=4&&(n100<12||n100>14))return few; return many;
}
function selectStep(index) {
  selectedStep = index;
  document.querySelectorAll('.step-card').forEach((card, i) => {
    card.classList.toggle('selected', i === index); card.setAttribute('aria-pressed', String(i === index));
  });
  $('clarifyBtn').disabled = false;
}
async function requestAIExplanation(payload) {
  const endpoint = getAIEndpoint();
  if (!endpoint) throw new Error('Сервис ИИ не настроен в этой сборке.');
  if (quotaState().count >= AI_DAILY_LIMIT) throw new Error('На сегодня закончились ИИ-объяснения. Обычный режим работает без ограничений. Лимит обновится завтра.');
  if (!navigator.onLine) throw new Error('Для ИИ-объяснения нужно подключение к интернету. Сам вычислитель продолжает работать локально.');
  const response = await fetch(endpoint.replace(/\/$/, '') + '/explain', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify(payload),
    signal: AbortSignal.timeout ? AbortSignal.timeout(90000) : undefined
  });
  const data = await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(data.error || `Сервис объяснений ответил с ошибкой ${response.status}`);
  if (!data.explanation) throw new Error('ИИ вернул пустое объяснение. Попробуй ещё раз.');
  consumeAIQuota();
  return data.explanation;
}
let mathTypesetPromise = null;
function loadMathRenderer() {
  if (window.MathJax?.typesetPromise) return Promise.resolve();
  if (mathTypesetPromise) return mathTypesetPromise;
  window.MathJax = window.MathJax || {
    tex: {inlineMath: [['$','$'], ['\\(','\\)']], displayMath: [['$$','$$'], ['\\[','\\]']]},
    options: {skipHtmlTags: ['script','noscript','style','textarea','pre','code']}
  };
  mathTypesetPromise = new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-chtml.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => resolve(); // читаемый текст остаётся доступен и без CDN
    document.head.appendChild(script);
  });
  return mathTypesetPromise;
}
function cleanRepeatedExplanation(raw) {
  const inputLines = String(raw || '').replace(/\r/g, '').split('\n');
  const output = [];
  const headings = new Set();
  const normalize = value => value.replace(/^\s*#{1,6}\s*/, '').replace(/[**_`]/g, '').replace(/[.,:;!?]+$/g, '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('ru');
  for (let line of inputLines) {
    line = line.replace(/[ \t]+/g, ' ').trimEnd();
    let words = line.trim().split(/\s+/).filter(Boolean);
    // Collapse an immediately repeated phrase of up to five words, e.g. "Исходное решение Исходное решение".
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
    if (isHeading) { if (headings.has(key)) continue; headings.add(key); }
    if (output.length && output[output.length - 1] && normalize(output[output.length - 1]) === key) continue;
    output.push(line);
  }
  return output.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
function renderExplanationText(raw) {
  const root = $('modalBody');
  root.replaceChildren();
  const lines = cleanRepeatedExplanation(raw).split('\n');
  let paragraph = [];
  const flush = () => {
    if (!paragraph.length) return;
    const p = document.createElement('p');
    appendInlineMarkdown(p, paragraph.join(' '));
    root.appendChild(p); paragraph = [];
  };
  for (let i=0; i<lines.length; i++) {
    const line = lines[i].trim();
    if (!line) { flush(); continue; }
    if (/^\$\$/.test(line)) {
      flush(); let formula = line.replace(/^\$\$|\$\$$/g, '');
      while (!line.endsWith('$$') && i+1<lines.length) { i++; if (lines[i].trim().endsWith('$$')) { formula += '\n'+lines[i].trim().replace(/\$\$$/, ''); break; } formula += '\n'+lines[i]; }
      const div = document.createElement('div'); div.className='explanation-math'; div.textContent='\\['+formula+'\\]'; root.appendChild(div); continue;
    }
    if (line.startsWith('\\[')) {
      flush(); let formula = line.slice(2).replace(/\\]\s*$/, '');
      while (!lines[i].trim().endsWith('\\]') && i+1<lines.length) { i++; formula += '\n' + lines[i].trim().replace(/\\]\s*$/, ''); }
      const div = document.createElement('div'); div.className='explanation-math'; div.textContent='\\['+formula+'\\]'; root.appendChild(div); continue;
    }
    const heading = line.match(/^#{1,3}\s+(.+)$/);
    if (heading) { flush(); const h=document.createElement('h3'); appendInlineMarkdown(h,heading[1]); root.appendChild(h); continue; }
    const bullet = line.match(/^(?:[-*•])\s+(.+)$/);
    const numbered = line.match(/^\d+[.)]\s+(.+)$/);
    if (bullet || numbered) { flush(); const el=document.createElement('p'); el.className='explanation-list-item'; const content = bullet ? `• ${bullet[1]}` : `${numbered[0].match(/^\d+/)[0]}. ${numbered[1]}`; appendInlineMarkdown(el, content); root.appendChild(el); continue; }
    paragraph.push(line);
  }
  flush();
  loadMathRenderer().then(() => { if (window.MathJax?.typesetPromise) window.MathJax.typesetPromise([root]).catch(()=>{}); });
}
function appendInlineMarkdown(parent, text) {
  // Render only a small safe Markdown subset. All ordinary content is inserted as text nodes.
  const parts = String(text).split(/(\$[^$]+\$|\\\([\s\S]+?\\\)|\*\*[^*]+\*\*)/g);
  for (const part of parts) {
    if (!part) continue;
    if ((part.startsWith('$') && part.endsWith('$')) || (part.startsWith('\\(') && part.endsWith('\\)'))) {
      const span=document.createElement('span'); span.textContent=part; parent.appendChild(span);
    } else if (part.startsWith('**') && part.endsWith('**')) {
      const strong=document.createElement('strong'); strong.textContent=part.slice(2,-2); parent.appendChild(strong);
    } else parent.appendChild(document.createTextNode(part));
  }
}
function showExplanation(title, text, isAI=true) {
  $('modalTitle').textContent=title;
  renderExplanationText(text);
  $('aiNotice').textContent=isAI?'Объяснение создано ИИ по шагам, рассчитанным SymPy. Проверяй ОДЗ и условия задачи.':'Это встроенное пояснение. Для подробного разбора можно использовать ИИ.';
  $('clarifyModal').hidden=false;
}
async function showClarification() {
  if (selectedStep < 0 || !currentSteps[selectedStep] || aiBusy) return;
  const step=currentSteps[selectedStep];
  $('clarifyBtn').disabled=true;
  try {
    const json=JSON.stringify({formula:step.formula,explanation:step.explanation,task:getTaskText(),number:selectedStep+1});
    pyodide.globals.set('_clarify_data',json);
    const explanation=pyodide.runPython(`d = __import__('json').loads(_clarify_data)\nbuild_step_clarification(d['formula'], d['explanation'], d['task'], d['number'])`).toString();
    showExplanation(`Обычное объяснение шага ${selectedStep+1}`,explanation,false);
  } catch(error) {
    showExplanation(`Обычное объяснение шага ${selectedStep+1}`,step.explanation||'Сопоставь эту строку с предыдущим шагом решения. Это встроенное объяснение не использует ИИ.',false);
  } finally {$('clarifyBtn').disabled=selectedStep<0;}
}
async function explainAll() {
  if (!currentSteps.length || aiBusy) return;
  setAIBusy(true); showExplanation('Подробное решение задачи','ИИ анализирует ход решения…');
  try {
    const explanation=await requestAIExplanation({mode:'full',task:getTaskText(),answer:$('answerText').textContent,steps:currentSteps});
    showExplanation('Подробное решение задачи',explanation,true);
  } catch(error) { showExplanation('Не удалось получить объяснение',`${error.message}\n\nМатематическое решение уже рассчитано локально и доступно выше. Попробуй ещё раз позже.`,false); }
  finally {setAIBusy(false);}
}
$('explainAllBtn')?.addEventListener('click',explainAll);
$('explainBasicBtn')?.addEventListener('click',()=>{if(!currentSteps.length)return;const text=currentSteps.map((step,i)=>`${i+1}. ${displayMath(step.formula)}\n${step.explanation||'Выполни указанное преобразование, используя соответствующее математическое правило.'}`).join('\n\n');showExplanation('Обычное объяснение решения',`${text}\n\nОтвет: ${$('answerText').textContent}`,false);});
updateQuota();

function closeModal() { $('clarifyModal').hidden = true; }
async function solve() {
  const task = getTaskText(); if (!task) { input.focus(); toast('Сначала введи математическую задачу'); return; }
  if (!pyodide) { toast('Вычислитель ещё загружается'); return; }
  solveBtn.disabled = true; solveBtn.querySelector('span').textContent = 'Считаю…';
  try {
    pyodide.globals.set('_user_task', task);
    const json = pyodide.runPython("__import__('json').dumps(solve_for_web(_user_task))").toString();
    const result = JSON.parse(json);
    renderResult(result);
    saveHistory(task, result.answer || '—');
    $('userAnswer').value = ''; $('verifyFeedback').textContent = '';
    setKeyboardOpen(false);
    $('resultArea').scrollIntoView({behavior:'smooth', block:'start'});
  } catch (error) {
    console.error(error);
    const message = String(error.message || '');
    toast(message.length > 100 ? 'Не удалось разобрать пример. Проверь запись и скобки.' : (message || 'Не удалось решить задачу'));
  } finally { solveBtn.disabled = false; solveBtn.querySelector('span').textContent = 'Решить'; }
}

function insertAtCursor(value) {
  input.focus();

  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  const selected = input.value.slice(start, end);
  let text = value;
  let cursorOffset = null;

  // Кнопки клавиатуры раньше использовали шаблоны MathLive (#@ и #?).
  // В обычном textarea превращаем их в понятную текстовую математику.
  const templates = {
    '\\sqrt{#@}': { text: `sqrt(${selected})`, inside: 5 + selected.length },
    '\\sin(#@)': { text: `sin(${selected})`, inside: 4 + selected.length },
    '\\cos(#@)': { text: `cos(${selected})`, inside: 4 + selected.length },
    '\\tan(#@)': { text: `tan(${selected})`, inside: 4 + selected.length },
    '\\log(#@)': { text: `log(${selected})`, inside: 4 + selected.length },
    'sin(#@)': { text: `sin(${selected})`, inside: 4 + selected.length },
    'cos(#@)': { text: `cos(${selected})`, inside: 4 + selected.length },
    'tg(#@)': { text: `tg(${selected})`, inside: 3 + selected.length },
    'ctg(#@)': { text: `ctg(${selected})`, inside: 4 + selected.length },
    'arcsin(#@)': { text: `arcsin(${selected})`, inside: 7 + selected.length },
    'arccos(#@)': { text: `arccos(${selected})`, inside: 7 + selected.length },
    'arctg(#@)': { text: `arctg(${selected})`, inside: 6 + selected.length },
    'ln(#@)': { text: `ln(${selected})`, inside: 3 + selected.length },
    'exp(#@)': { text: `exp(${selected})`, inside: 4 + selected.length },
    'sqrt(#@)': { text: `sqrt(${selected})`, inside: 5 + selected.length },
    'abs(#@)': { text: `abs(${selected})`, inside: 4 + selected.length },
    '\\left|#@\\right|': { text: `abs(${selected})`, inside: 4 + selected.length },

    '#@_{#?}': { text: `${selected}_()`, inside: selected.length + 2 },
    '\\frac{#?}{#?}': { text: `( )/( )`, inside: 2 },
    '\\sqrt[#?]{#@}': { text: 'root()()', inside: 5 },
  };
  const template = templates[String(value).trim()];
  if (template) {
    text = template.text;
    cursorOffset = template.inside;
  } else {
    text = text.replaceAll('\\times', '*').replaceAll('\\div', '/').replaceAll('\\pi', 'pi');
  }

  input.setRangeText(text, start, end, 'end');
  if (cursorOffset !== null) {
    const cursor = start + cursorOffset;
    input.setSelectionRange(cursor, cursor);
  }
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
const HISTORY_KEY = 'reshatel_history_v11';
let memoryHistory = [];
function readHistory() {
  try {
    const stored = localStorage.getItem(HISTORY_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) { memoryHistory = parsed.slice(0, 30); return memoryHistory; }
    }
    for (const key of ['reshatel_history', 'reshatel_history_v10']) {
      const old = localStorage.getItem(key);
      if (old) {
        const parsed = JSON.parse(old);
        if (Array.isArray(parsed)) {
          memoryHistory = parsed.slice(0, 30);
          localStorage.setItem(HISTORY_KEY, JSON.stringify(memoryHistory));
          return memoryHistory;
        }
      }
    }
  } catch (error) { console.warn('Постоянное хранилище истории недоступно:', error); }
  return memoryHistory;
}
function saveHistory(task, answer) {
  const items = readHistory().filter(item => item.task !== task);
  items.unshift({ task, answer, date: new Date().toLocaleString('ru-RU') });
  memoryHistory = items.slice(0, 30);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(memoryHistory));
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    if (!Array.isArray(saved) || saved.length !== memoryHistory.length) throw new Error('Проверка сохранения истории не пройдена');
  } catch (error) {
    console.warn('Не удалось сохранить историю постоянно; временная копия сохранена.', error);
    toast('История доступна до закрытия этой вкладки');
  }
  renderHistory();
}
function renderHistory() {
  const host = $('historyList'); if (!host) return;
  const items = readHistory();
  const clearButton = $('clearHistoryBtn');
  if (clearButton) clearButton.disabled = !items.length;
  if (!items.length) { host.innerHTML = '<p class="history-empty">Здесь появятся решённые задачи.</p>'; return; }
  host.innerHTML = items.map((item, i) => `<button class="history-item" type="button" data-history="${i}"><span class="history-task">${escapeHtml(displayMath(item.task)).replaceAll('\n',' ↵ ')}</span><span class="history-answer">${escapeHtml(displayMath(item.answer))}</span><small>${escapeHtml(item.date || '')}</small></button>`).join('');
  host.querySelectorAll('[data-history]').forEach(btn => btn.addEventListener('click', () => {
    const item = readHistory()[Number(btn.dataset.history)]; if (!item) return;
    showPage('solve');
    input.value = displayMath(item.task);
    $('resultArea').hidden = true; $('welcomeNote').hidden = false;
    workspaceGrid?.classList.add('is-welcome');
    input.focus();
    toast('Задача восстановлена из истории');
  }));
}
$('clearHistoryBtn')?.addEventListener('click', () => {
  memoryHistory = [];
  try { localStorage.removeItem(HISTORY_KEY); } catch (error) { console.warn(error); }
  renderHistory(); toast('История очищена');
});
function answerKey(value) {
  return String(value || '').toLowerCase()
    .replace(/[⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹⁄․]+/g, run => { const m = {'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁻':'-','⁺':'+','⁄':'/','․':'.'}; const e = [...run].map(ch => m[ch] ?? ch).join(''); return /^[-+]?\d+(?:\.\d+)?$/.test(e) ? '^' + e : '^(' + e + ')'; })
    .replace(/\s+/g, '').replace(/[·×*]/g, '').replace(/,/g, '.')
    .replace(/−/g, '-').replace(/\\left|\\right/g, '')
    .replace(/[{}]/g, '').replace(/π/g, 'pi');
}
function answersMatch(entered, expected) {
  const enteredKey = answerKey(entered);
  const expectedKey = answerKey(expected);
  if (enteredKey === expectedKey) return true;
  // For a single-variable answer, also accept its value without the variable label.
  // Keep comma/semicolon-separated systems and root lists strict.
  const singleAssignment = String(expected || '').trim().match(/^[A-Za-zА-Яа-яЁё]\s*=\s*([^,;]+)$/);
  return Boolean(singleAssignment && enteredKey === answerKey(singleAssignment[1]));
}
$('verifyBtn')?.addEventListener('click', () => {
  const entered = displayMath($('userAnswer').value.trim()); const expected = $('answerText').textContent.trim();
  const feedback = $('verifyFeedback');
  if (!entered) { feedback.textContent = 'Сначала введи свой ответ.'; feedback.className = 'verify-feedback'; return; }
  const ok = answersMatch(entered, expected);
  feedback.textContent = ok ? 'Верно! Ответ совпадает.' : `Пока неверно. Правильный ответ: ${expected}`;
  feedback.className = `verify-feedback ${ok ? 'correct' : 'incorrect'}`;
});
renderHistory();

// Степени хранятся в математической записи ^(...), чтобы поддерживать дробные и отрицательные показатели.
const powerEditor = $('powerEditor');
const powerValue = $('powerValue');
let savedPowerRange = null;
function openPowerEditor() {
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? start;
  const selected = input.value.slice(start, end);
  const left = input.value.slice(0, start);
  const base = selected || left.trim();
  if (!/[A-Za-zА-Яа-яЁё0-9)\]]$/.test(base)) {
    toast('Сначала введи основание степени, например 2 или x.');
    input.focus();
    return;
  }
  // Выделенное основание сохраняем и ставим показатель сразу после него.
  savedPowerRange = selected ? { start: end, end } : { start, end };
  powerEditor.hidden = false;
  powerValue.value = '';
  // The keyboard overlay covers the expression card. Hide it while entering
  // an exponent, then restore the custom keyboard after the exponent is applied.
  setKeyboardOpen(false);
  powerValue.focus();
}
function applyPowerEditor() {
  const exponent = powerValue.value.trim().replace(/−/g, '-').replace(/,/g, '.');
  if (!exponent) { toast('Введи показатель степени.'); powerValue.focus(); return; }
  if (!/^[+\-]?(?:\d+(?:\.\d+)?|\d+\s*\/\s*\d+)$/.test(exponent)) {
    toast('Введи число, например 3, -2, 1/2 или 2/3.'); powerValue.focus(); return;
  }
  const superscript = {'0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','-':'⁻','+':'⁺','/':'⁄','.':'․'};
  const visualExponent = [...exponent.replace(/\s+/g, '')].map(ch => superscript[ch] || ch).join('');
  const start = savedPowerRange?.start ?? input.value.length;
  const end = savedPowerRange?.end ?? start;
  input.focus();
  input.setRangeText(visualExponent, start, end, 'end');
  input.setSelectionRange(start + visualExponent.length, start + visualExponent.length);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  powerEditor.hidden = true;
}
$('powerApply')?.addEventListener('mousedown', e => e.preventDefault());
$('powerApply')?.addEventListener('click', applyPowerEditor);
powerValue?.addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); applyPowerEditor(); }
  if (e.key === 'Escape') { powerEditor.hidden = true; input.focus(); }
});
input.addEventListener('beforeinput', event => {
  if (event.inputType === 'insertText' && event.data === '^') {
    event.preventDefault();
    openPowerEditor();
  }
});

document.querySelectorAll('.math-key[data-insert]').forEach(key => {
  key.addEventListener('mousedown', e => e.preventDefault());
  key.addEventListener('click', () => key.dataset.insert === '#@^{#?}' ? openPowerEditor() : insertAtCursor(key.dataset.insert));
});
document.querySelectorAll('.math-key[data-action]').forEach(key => {
  key.addEventListener('mousedown', e => e.preventDefault());
  key.addEventListener('click', () => {
    if (key.dataset.action === 'clear') { input.value = ''; input.focus(); }
    if (key.dataset.action === 'insert-interval') {
      const lines = input.value.replace(/\s+$/, '').split('\n').filter((line, index, all) => line || index < all.length - 1);
      const intervalTemplate = key.dataset.template || 'x∈[0;2π]';
      if (lines.length > 1) lines[1] = intervalTemplate;
      else lines.push(intervalTemplate);
      input.value = lines.join('\n');
      const end = input.value.length;
      input.setSelectionRange(end, end);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      setKeyboardOpen(true);
      input.focus({ preventScroll: true });
    }
    if (key.dataset.action === 'toggle-case') {
      const upper = key.dataset.upper !== 'true';
      key.dataset.upper = String(upper);
      document.querySelectorAll('.keypad-letters [data-letter]').forEach(letter => {
        const value = upper ? letter.dataset.letter.toUpperCase() : letter.dataset.letter;
        letter.textContent = value; letter.dataset.insert = value;
      });
      key.classList.toggle('active', upper);
      input.focus();
    }
    if (key.dataset.action === 'backspace') {
      input.focus();
      if (typeof input.executeCommand === 'function') input.executeCommand('deleteBackward');
      else { const start = input.selectionStart ?? input.value.length, end = input.selectionEnd ?? input.value.length; if (start !== end) input.setRangeText('', start, end, 'end'); else if (start > 0) input.setRangeText('', start - 1, start, 'end'); }
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
});
document.querySelectorAll('.keyboard-tab').forEach(tab => {
  tab.addEventListener('mousedown', e => e.preventDefault());
  tab.addEventListener('click', () => {
    const selected = tab.dataset.tab;
    document.querySelectorAll('.keyboard-tab').forEach(item => {
      const active = item === tab;
      item.classList.toggle('active', active);
      item.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.keyboard-page').forEach(page => {
      const targetPanel = ({numbers:'numbersPanel', letters:'lettersPanel', symbols:'symbolsPanel', functions:'functionsPanel'})[selected] || 'numbersPanel';
      const active = page.id === targetPanel;
      page.classList.toggle('active', active);
      page.hidden = !active;
    });
  });
});

solveBtn.addEventListener('click', solve);
input.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault();
    solve();
    return;
  }
  // Явно вставляем перевод строки: так Enter работает одинаково в разных браузерах.
  if (typeof input.getValue !== 'function') {
    e.preventDefault();
    insertAtCursor('\n');
  }
});
$('newlineBtn').addEventListener('click', () => insertAtCursor('\n'));
// В обычном текстовом поле явно обрабатываем вставку из PDF/Word и буфера обмена.
if (typeof input.getValue !== 'function') {
  input.addEventListener('paste', () => {
    setTimeout(() => input.dispatchEvent(new Event('input', { bubbles: true })), 0);
  });
}
$('clearBtn').addEventListener('click', () => {
  if (typeof input.setValue === 'function') input.setValue('');
  else input.value = '';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  currentSteps = []; selectedStep = -1;
  $('resultArea').hidden = true; $('welcomeNote').hidden = false;
  workspaceGrid?.classList.add('is-welcome');
  $('explainAllBtn').disabled = true; $('explainBasicBtn').disabled = true; $('clarifyBtn').disabled = true;
  setKeyboardOpen(true); input.focus();
});
$('clearExpressionBtn')?.addEventListener('click', () => {
  input.value = '';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  currentSteps = []; selectedStep = -1;
  $('resultArea').hidden = true;
  $('welcomeNote').hidden = false;
  workspaceGrid?.classList.add('is-welcome');
  $('explainAllBtn').disabled = true;
  $('explainBasicBtn').disabled = true;
  $('clarifyBtn').disabled = true;
  input.focus();
});
$('clarifyBtn').addEventListener('click', showClarification);
$('closeModal').addEventListener('click', closeModal); $('modalDone').addEventListener('click', closeModal);
$('clarifyModal').addEventListener('click', e => { if (e.target.dataset.close) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeModal(); closeSettings(); setKeyboardOpen(false); } });
$('copyBtn').addEventListener('click', async () => {
  const value = $('answerText').textContent || '';
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
    } else {
      const helper = document.createElement('textarea');
      helper.value = value; helper.setAttribute('readonly', '');
      helper.style.position = 'fixed'; helper.style.opacity = '0';
      document.body.appendChild(helper); helper.select();
      const copied = document.execCommand('copy'); helper.remove();
      if (!copied) throw new Error('copy command failed');
    }
    toast('Ответ скопирован');
  } catch (error) { console.warn(error); toast('Не удалось скопировать ответ'); }
});
window.addEventListener('online', () => { if (pyodide) setStatus('ready','Вычислитель готов'); });
window.addEventListener('offline', () => { if (pyodide) setStatus('ready','Работа без интернета'); });
initEngine();
})();
