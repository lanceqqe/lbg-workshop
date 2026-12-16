type Language = 'ru' | 'en';
const preference = 'lbg.language';
const listeners = new Set<() => void>();

export function words(ru: string, en: string) {
  return document.documentElement.lang === 'en' ? en : ru;
}

export function onLanguageChange(update: () => void) {
  listeners.add(update);
  update();
  return () => { listeners.delete(update); };
}

function preferredLanguage(): Language {
  const explicit = new URLSearchParams(location.search).get('lang');
  if (explicit === 'en' || explicit === 'ru') return explicit;
  try { if (localStorage.getItem(preference) === 'en') return 'en'; }
  catch { /* Private browsing can disable storage. */ }
  return 'ru';
}

// Keep the supplied HTML for no-script readers. Translate text nodes in
// place so the current lens, pressed controls and keyboard focus survive.
export function setupLanguage(sections: HTMLElement[], stops: HTMLAnchorElement[]) {
  const group = document.querySelector<HTMLElement>('.language')!;
  const buttons = Array.from(group.querySelectorAll('button'));
  const route = document.querySelector<HTMLElement>('.route')!;
  const description = document.querySelector<HTMLMetaElement>('meta[name=description]')!;
  const originalTitle = document.title, originalDescription = description.content;
  type Pair = [string, string];
  const texts: Array<{node: Text; original: Pair; live?: Pair}> = [];
  function bind(element: Element, value: string, live?: Pair) {
    const node = Array.from(element.childNodes).find(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) as Text;
    const ru = node.data;
    texts.push({node,original:[ru,ru.replace(ru.trim(),value)],live});
  }
  function text(selector: string, value: string, live?: Pair) {
    const el = document.querySelector(selector);
    if (el) bind(el,value,live);
  }
  function list(selector: string, values: string[]) {
    document.querySelectorAll(selector).forEach((el,i) => bind(el,values[i]));
  }
  text('.skip-main','Skip to content');
  text('.nav-contact','Contact');
  text('.skip-intro','Skip intro');
  text('.return-bench','← Back');
  text('.eyebrow','Engineering team');
  text('#about .intro','SaaS platforms, mobile apps, AI and enterprise systems.');
  text('#about .action','View work');
  list('section.scene h2',['Manifesto','Capabilities','Stack','Process','Selected Work','Security','Team','Specs','Let’s talk']);
  text('#manifesto .intro',"We don't write code for the sake of code. We build systems that generate revenue, optimize operations, and scale without breaking.");
  list('#capabilities li',['SaaS Platforms','Mobile Development','AI & Machine Learning','Data Engineering & BI','Enterprise Systems','IT Audit']);
  text('#stack .intro','We choose tools that fit the project, your integrations and ongoing support.');
  list('#process li',['Discovery','Architecture','Build and test','Ship and support']);
  text('.inspect-bench','To the bench');
  text('.work-sign .case-kind','Work in progress');
  text('.work-sign .case-text','Our team’s site. Ten views of the workshop. Scroll to change lenses.');
  text('.archive-case','lbg.ru — our team’s interactive site. Work in progress.');
  text('#security .intro','Access control, data protection and pre-release checks.');
  text('#team .intro','Architecture, engineering and quality assurance.');
  text('#metrics .intro','We agree on metrics and verify results.');
  text('#contact .action','Message on Telegram');
  const controller = new AbortController();
  const options = {signal:controller.signal};
  // Only the visitor captions have separate instructions for live machinery.
  // Keep the original Text node in place, including on a WebGL fallback.
  function refresh() {
    const full=document.documentElement.dataset.profile==='full';
    for (const {node,original,live} of texts) {
      const value=words(...(full && live ? live : original));
      if(node.data!==value)node.data=value;
    }
  }
  function show(language: Language) {
    document.documentElement.lang = language;
    document.title = words(originalTitle,'Let’s Build Great — Engineering team');
    description.content = words(originalDescription,'Let’s Build Great. We build SaaS platforms, mobile apps, AI and enterprise systems.');
    refresh();
    stops.forEach((a,i) => {
      a.textContent = i===0 ? words('О команде','About') : sections[i].querySelector('h2')!.textContent!.replace(/\.$/,'');
    });
    route.setAttribute('aria-label',words('Разделы мастерской','Workshop sections'));
    group.setAttribute('aria-label',words('Язык','Language'));
    buttons.forEach(b => b.setAttribute('aria-pressed',String(b.lang===language)));
    const welcome=document.querySelector('.wear-glasses span');
    if(welcome)welcome.lastChild!.textContent=words('Надеть очки','Put on goggles');
    for (const update of listeners) update();
  }
  for(const button of buttons)button.addEventListener('click',()=>{
    const language=button.lang as Language;
    const url=new URL(location.href);
    url.searchParams.set('lang', language);
    history.replaceState(history.state,'',url);
    try { localStorage.setItem(preference,language); } catch { /* The URL still works. */ }
    show(language);
  },options);
  window.addEventListener('popstate',()=>show(preferredLanguage()),options);
  show(preferredLanguage());
  group.hidden=false;
  return {refresh,dispose:()=>controller.abort()};
}
