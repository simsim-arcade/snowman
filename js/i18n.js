// 한국어 / English
const STRINGS = {
  ko: {
    pageTitle: '뽀득뽀득 — 눈사람 만들기',
    metaDescription: '눈밭에서 눈을 굴려 눈사람을 만드는 1인칭 게임',
    title: '뽀득뽀득',
    lede: '첫눈이 소복이 쌓였어요.<br>눈을 굴려서 나만의 눈사람을 만들어 보세요.',
    sound: '🎧 소리를 켜면 눈 밟는 소리가 들려요',
    loading: '불러오는 중…',
    loadingPct: '불러오는 중… {n}%',
    start: '눈밭으로 나가기',
    resume: '계속 만들기',
    loadFail: '불러오지 못했어요. 새로고침해 주세요',
    keysDesktop: 'W·S 걷기   A·D 돌기   끌어서 둘러보기   ESC 멈춤',
    // 단계
    step1: '눈 뭉치기', step2: '굴려서 몸통 만들기', step3: '하나 더 굴려 머리 만들기', step4: '머리를 몸통에 올리기', step5: '꾸미기', step6: '사진 찍기',
    // 할 일
    makeBall: '눈 뭉치기',
    lift: '들어 올리기',
    stack: '몸통 위에 올리기',
    putDown: '내려놓기',
    decorate: '꾸미기',
    liftHead: '머리 내리기',
    tooBig: '들고 있는 게 더 커요',
    tooHigh: '너무 높아요',
    noSnow: '여긴 눈이 모자라요',
    // 하단 안내
    subIdle: '발밑 눈을 뭉쳐서 시작해요',
    subPush: '앞으로 걸으면 굴러가며 커져요 · 뒤로 가면 손을 떼요',
    subPushTouch: '스틱을 위로 밀면 굴러가요 · 아래로 당기면 손을 떼요',
    subPushBig: '몸통으로 충분해요. 더 키워도 되고, 뒤로 물러나 머리를 만들어도 돼요',
    subPushHead: '머리로 딱 좋아요! 들어 올려서 몸통으로 가져가요',
    subHeavy: '더 커지면 못 굴려요',
    subBall: '걸어서 밀면 굴러가요',
    subBallBig: '너무 커서 들 순 없어요. 밀어서 굴려요',
    subCarry: '몸통 앞으로 가서 올려요',
    subCarryNear: '',
    subSnowman: '머리를 다시 내릴 수도 있어요 (E)',
    subSnowmanTouch: '',
    tooHeavyRoll: '더는 꿈쩍도 안 해요',
    // 꾸미기
    decorHint: '눈사람을 눌러서 붙여요 · 끌어서 빙글 돌려 봐요',
    decorHintTouch: '눈사람을 톡 눌러 붙여요 · 끌어서 돌려 봐요',
    decorHintErase: '빼고 싶은 장식을 눌러요',
    undo: '되돌리기',
    doneDecor: '다 꾸몄어요',
    pal_coal: '눈 · 단추', pal_carrot: '당근 코', pal_mouth: '웃는 입', pal_branch: '나뭇가지', pal_leaf: '나뭇잎', pal_scarf: '목도리', pal_beanie: '털모자', pal_bucket: '양동이', pal_erase: '빼기',
    tipDecor: '눈사람이 생겼어요! 이제 꾸며 볼까요',
    tipPhoto: '멋져요! 사진으로 남겨 보세요 📷',
    menDone: '눈사람 {n}개 완성',
    putRoll: '내려서 굴리기',
    moreSnowmen: '작게도, 크게도 더 만들 수 있어요',
    tipMore: '옆에 눈사람 하나 더 만들어 볼까요? 크기는 마음대로예요',
    photo: '사진',
    saved: '사진을 저장했어요',
  },
  en: {
    pageTitle: 'Snowpal — build a snowman',
    metaDescription: 'A first-person game where you roll snow into your own snowman',
    title: 'Snowpal',
    lede: 'The first snow has settled.<br>Roll it up and build a snowman of your own.',
    sound: '🎧 Turn on sound to hear the snow crunch',
    loading: 'Loading…',
    loadingPct: 'Loading… {n}%',
    start: 'Step outside',
    resume: 'Keep building',
    loadFail: 'Couldn’t load. Please refresh',
    keysDesktop: 'W·S walk   A·D turn   Drag to look   ESC pause',
    step1: 'Pack a snowball', step2: 'Roll it into a body', step3: 'Roll one more for the head', step4: 'Put the head on the body', step5: 'Decorate', step6: 'Take a photo',
    makeBall: 'Pack a snowball',
    lift: 'Lift it',
    stack: 'Put it on top',
    putDown: 'Put down',
    decorate: 'Decorate',
    liftHead: 'Take the head off',
    tooBig: 'The one you’re holding is bigger',
    tooHigh: 'Too high',
    noSnow: 'Not enough snow here',
    subIdle: 'Pack the snow at your feet to start',
    subPush: 'Walk forward to roll it bigger · Step back to let go',
    subPushTouch: 'Push the stick up to roll · Pull down to let go',
    subPushBig: 'Big enough for a body. Keep rolling, or step back and make a head',
    subPushHead: 'Perfect head size! Lift it and take it to the body',
    subHeavy: 'Any bigger and you can’t roll it',
    subBall: 'Walk into it to roll it',
    subBallBig: 'Too big to lift. Push it to roll',
    subCarry: 'Walk up to the body and put it on top',
    subCarryNear: '',
    subSnowman: 'You can take the head off too (E)',
    subSnowmanTouch: '',
    tooHeavyRoll: 'It won’t budge anymore',
    decorHint: 'Click the snowman to add · Drag to spin it around',
    decorHintTouch: 'Tap the snowman to add · Drag to spin it',
    decorHintErase: 'Click a decoration to take it off',
    undo: 'Undo',
    doneDecor: 'All done',
    pal_coal: 'Eyes · buttons', pal_carrot: 'Carrot nose', pal_mouth: 'Smile', pal_branch: 'Twig', pal_leaf: 'Leaf', pal_scarf: 'Scarf', pal_beanie: 'Beanie', pal_bucket: 'Bucket', pal_erase: 'Remove',
    tipDecor: 'You’ve got a snowman! Time to decorate',
    tipPhoto: 'Lovely! Take a photo 📷',
    menDone: '{n} snowman built',
    putRoll: 'Put down & roll',
    menDoneMany: '{n} snowmen built',
    moreSnowmen: 'Build another one, tiny or huge',
    tipMore: 'Why not build a friend next to it? Any size works',
    photo: 'Photo',
    saved: 'Photo saved',
  },
};

const pick = code => {
  const short = String(code || '').toLowerCase().slice(0, 2);
  if (!short) return null;
  return STRINGS[short] ? short : 'en';
};
let saved = null;
try { saved = localStorage.getItem('snowman-lang'); } catch { /* 무시 */ }
let lang = pick(new URLSearchParams(location.search).get('lang')) || (STRINGS[saved] ? saved : null)
  || ((navigator.language || '').toLowerCase().startsWith('ko') ? 'ko' : 'en');
const listeners = new Set();

export function t(key, vars) {
  let text = STRINGS[lang][key] ?? STRINGS.ko[key] ?? key;
  if (vars) text = text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  return text;
}
export const getLang = () => lang;
export function setLang(next) {
  if (!STRINGS[next] || next === lang) return;
  lang = next;
  try { localStorage.setItem('snowman-lang', next); } catch { /* 무시 */ }
  applyStatic();
  listeners.forEach(fn => fn(next));
}
export const onLang = fn => listeners.add(fn);

export function applyStatic() {
  document.documentElement.lang = lang;
  document.title = t('pageTitle');
  document.querySelector('meta[name="description"]')?.setAttribute('content', t('metaDescription'));
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); });
  document.querySelectorAll('.lang button').forEach(b => b.classList.toggle('on', b.dataset.lang === lang));
}
