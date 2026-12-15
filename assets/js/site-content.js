/* Dog Care — default editable content (services, trainers, pricing) and the rules for merging
   it with what admin.html saved to Firestore (`site_content/<key>`, JSON under `json`).
   Loaded as a plain script by index.html and admin.html so both use the same defaults.
   See CLAUDE.md → "Content architecture". */
(function () {
  const SERVICES = [
    {
      id: "kinology",
      leadService: "Курс кінології",
      icon: "🦴",
      tab: "Тренування",
      title: "Школа тренувань для собак",
      desc: "Загальний курс кінології та курс охорони. Навчаємо будувати стосунки з вашим улюбленцем без криків, стресу та страху.",
      features: [
        "У школі — 350 ₴/год",
        "На виїзд — 700 ₴/год",
        "Загальний курс",
        "Курс охорони",
        "12 занять/міс",
        "Для учнів — тренування безкошт.",
      ],
      price: 350,
      unit: "₴ / година",
      photo: "trainer + dog",
      src: "assets/images/training-dog.jpg",
    },
    {
      id: "grooming",
      leadService: "Грумінг",
      icon: "✂️",
      tab: "Грумінг",
      title: "Грумінг із любов’ю до породи",
      desc: "Стрижки, тримінг, гігієна, SPA. Працюємо тільки гіпоалергенною косметикою преміум‑класу — і ніколи не на крик.",
      features: [
        "Породна стрижка",
        "Гігієнічна обрізка",
        "Тримінг жорсткошерстих",
        "SPA з пілінгом",
        "Експрес‑линька",
        "Перукарська проба",
      ],
      price: 500,
      unit: "₴ / сеанс",
      photo: "dog in grooming bath",
      src: "assets/images/grooming-dog.jpg",
    },
    {
      id: "hotel",
      leadService: "Зоо‑готель",
      icon: "🏡",
      tab: "Зооготель",
      title: "Зооготель і зоосадок",
      desc: "Не клітки, а справжні кімнати з ліжечками і прогулянковим двором. Підтримка 24/7, регулярні вигули та звіти власникам.",
      features: [
        "Зоосадок — від 230 ₴/день",
        "Зооготель — від 550 ₴/доба",
        "Абонемент 30 днів",
        "Регулярні вигули",
        "Контроль здоров’я",
        "Щоденні фотозвіти",
      ],
      price: 230,
      unit: "₴ / день",
      photo: "cozy dog room",
      src: "https://images.unsplash.com/photo-1583511655857-d19b40a7a54e?w=900&q=80",
    },
    {
      id: "nanny",
      leadService: "Зооняня",
      icon: "🚶",
      tab: "Зооняня",
      title: "Зооняня — вигул і догляд",
      desc: "Зооняня приїжджає до вас додому та забирає песика на прогулянку. Песик закриває усі свої потреби, грається, повторює команди і тренується.",
      features: [
        "Один вигул — 400 ₴",
        "Подвійний — 600 ₴",
        "Тренування в процесі",
        "Ментальні ігри",
        "Фізична активність",
        "Офіційний договір",
      ],
      price: 400,
      unit: "₴ / вигул",
      photo: "dog walking",
      src: "https://images.unsplash.com/photo-1450778869180-41d0601e046e?w=900&q=80",
    },
  ];

  // Order = order on the site. `desc` is the short text on the team card.
  const TRAINERS = [
    {
      name: "Вікторія",
      role: "Адміністратор",
      photo: "Вікторія",
      src: "assets/images/team-viktoria.jpg",
      desc: "Людина, яка тримає все під контролем і завжди зустрічає з усмішкою.",
    },
    {
      name: "Олеся",
      role: "Зооняня",
      photo: "Олеся",
      src: "assets/images/team-olesia.jpg",
      desc: "Дисципліна — її суперсила! Навчає порядку не лише хвостиків, а й усю команду.",
    },
    {
      name: "Валерія",
      role: "Зооняня",
      photo: "Валерія",
      src: "assets/images/team-valeria.jpg",
      desc: "Для неї кожен хвостик — як власна дитинка. Огортає турботою, ніжністю та увагою.",
    },
    {
      name: "Павло",
      role: "Кінолог‑інструктор",
      badge: "~300 собак",
      photo: "Pavlo",
      spec: "Дресирування з 2016",
      src: "assets/images/team-pavlo.jpg",
      desc: "З 2016 року допомагає хвостикам опановувати нові навички, а їхнім власникам — знаходити взаєморозуміння з улюбленцями.",
      bio: "З дитинства захоплювався собаками. У 2014 р. закінчив аграрний коледж за спеціальністю «ветеринарія». У 2014–2016 рр. — молодший кінолог‑інструктор ТОВ «Секюрайті». З 2016 року займається дресируванням собак — вивчив близько 300 вихованців.",
      education: [
        "Аграрний коледж — ветеринарія, 2014",
        "ТОВ «Секюрайті» — кінолог‑інструктор, 2014–16",
        "Практика 3 роки у ветклініці «Олвет»",
      ],
      skills: [
        "Базовий курс",
        "Захисно‑караульна служба",
        "Корекція поведінки",
        "Робота з великими породами",
      ],
      stats: { years: 10, dogs: 300, satisf: "100%" },
      favorite: "Німецький вівчар",
      quote: "Собаки слухають, але тих, хто вміє говорити.",
      languages: ["Українська"],
    },
    {
      name: "Вероніка",
      role: "Зоопсихолог, кінолог",
      badge: "Вроцлав",
      photo: "Veronika",
      spec: "Корекція поведінки",
      src: "assets/images/team-veronika.jpg",
      desc: "Допомагає зрозуміти хвостиків, знайти з ними спільну мову та виховати гармонійні стосунки.",
      bio: "Закінчила курси зоопсихології у м. Вроцлав (Польща). Працювала в собачому притулку та займалася консультаціями, допомагаючи людям виправляти поведінку собак вдома. З 2021 р. — службова кінологія.",
      education: [
        "Курси зоопсихології, Вроцлав, Польща",
        "Робота в собачому притулку",
        "Службова кінологія з 2021",
      ],
      skills: [
        "Реактивність на поводку",
        "Страхи та фобії",
        "Консультації вдома",
        "Робота з притульними",
      ],
      stats: { years: 5, dogs: 180, satisf: "98%" },
      favorite: "Безпородні врятовані",
      quote: "Якщо ваша собака робить все, що їй заманеться — є рішення.",
      languages: ["Українська", "Польська"],
    },
    {
      name: "Тарас",
      role: "Кінолог, ветфельдшер",
      badge: "ЛНУВМ",
      photo: "Taras",
      spec: "Спільна мова з кожною",
      src: "assets/images/team-taras.jpg",
      desc: "Поєднує знання поведінки та здоров’я собак, щоб кожен хвостик отримував професійний і дбайливий підхід.",
      bio: "Тварини для нього все. Закінчив Рогатинський коледж та Львівський університет за фахом «ветеринарна медицина». 2 роки працював у ветклініці. З 2022 р. займається дресируванням.",
      education: [
        "Рогатинський коледж — ветмедицина",
        "Львівський національний університет ветмедицини",
        "Дресирування собак з 2022",
      ],
      skills: [
        "Щенята",
        "Соціалізація",
        "Перша ветдопомога",
        "Праця з нервовими собаками",
      ],
      stats: { years: 4, dogs: 220, satisf: "99%" },
      favorite: "Лабрадор",
      quote: "Знайду спільну мову з кожною собакою.",
      languages: ["Українська"],
    },
    {
      name: "Анастасія",
      role: "Зооняня",
      photo: "Анастасія",
      src: "assets/images/team-anastasia.jpg",
      desc: "Уже 3 роки дарує нашим хвостикам турботу, любов і відчуття дому.",
    },
    {
      name: "Галина",
      role: "Техпрацівниця",
      photo: "Галина",
      src: "assets/images/team-halyna.jpg",
      desc: "Наша невтомна бджілка, завдяки якій навколо завжди чистота, затишок і порядок.",
    },
    {
      name: "Роксолана",
      role: "Грумер",
      photo: "Роксолана",
      src: "assets/images/team-roksolana.jpg",
      desc: "Майстриня краси, яка перетворює кожного хвостика на справжню зірочку.",
    },
  ];

  const PRICING_GROUPS = [
    {
      id: "consult",
      iconKey: "consult",
      leadService: "Консультація",
      label: "Консультації",
      icon: "💬",
      desc: "Індивідуальні консультації з кінологом для оцінки поведінки і складання плану.",
      rows: [
        { service: "У школі", duration: "1 година", price: "700 ₴" },
        {
          service: "На виїзд",
          duration: "1 година",
          price: "~900 ₴",
          note: "без пального",
        },
      ],
      includes: [
        "Оцінка поведінки та темпераменту собаки",
        "Складання індивідуального плану корекції",
        "Письмові рекомендації після сеансу",
        "Відповіді на всі запитання власника",
        "Консультація щодо харчування і режиму",
      ],
    },
    {
      id: "group",
      iconKey: "group",
      leadService: "Групові заняття",
      label: "Групові заняття",
      icon: "🐾",
      desc: "Заняття у міні‑групі — собаки соціалізуються та вчаться працювати в оточенні.",
      rows: [
        {
          service: "1 раз на тиждень · 1 год · школа",
          duration: "1 заняття",
          price: "350 ₴",
        },
      ],
      footnote: "Для діючих учнів школи DOG CARE тренування безкоштовні.",
      includes: [
        "Соціалізація з іншими собаками",
        "Навчання базових і розширених команд",
        "Корекція поведінки в соціальному середовищі",
        "Домашнє завдання і матеріали після заняття",
        "Рекомендації кінолога між заняттями",
      ],
    },
    {
      id: "nanny",
      iconKey: "nanny",
      leadService: "Зооняня",
      label: "Зооняня",
      icon: "🚶",
      desc: "Зооняня приїжджає до вас додому та забирає песика на прогулянку: вигул, ментальні ігри, фізична активність і тренування.",
      rows: [
        { service: "Один вигул", duration: "1 година", price: "400 ₴" },
        {
          service: "Подвійний вигул",
          duration: "2 години",
          price: "600 ₴",
        },
      ],
      includes: [
        "Складання офіційного договору за бажанням",
        "Вигул собаки",
        "Тренування і ментальні ігри",
        "Фізична активність (м’ячик, стрибки, пробіжки)",
        "Транспортні витрати зооняні",
        "Навички кінолога в зооняні",
      ],
    },
    {
      id: "courses",
      iconKey: "courses",
      leadService: "Курс кінології",
      label: "Курси кінології",
      icon: "🎓",
      desc: "Повноцінні курси дресирування — загальний і охоронний.",
      rows: [
        {
          service: "Загальний курс",
          duration: "мін. 3–4 міс · 12 занять/міс",
          price: "180 €/міс",
        },
        {
          service: "Курс охорони",
          duration: "1–2 міс · 12 занять/міс",
          price: "230 €/міс",
        },
      ],
      includes: [
        "12 індивідуальних занять на місяць",
        "Персональна програма навчання",
        "Письмовий план і звіти прогресу",
        "Чат з кінологом між заняттями",
        "Фінальна атестація з сертифікатом",
      ],
    },
    {
      id: "hotel",
      iconKey: "hotel",
      leadService: "Зоо‑готель",
      label: "Зооготель",
      icon: "🏡",
      desc: "Передержка з прогулянками і доглядом. Ціни залежать від ваги собаки.",
      weightTabs: [
        {
          label: "до 10 кг",
          rows: [
            { service: "1 година", price: "230 ₴" },
            { service: "Зоосадок · день", price: "550 ₴" },
            { service: "Зооготель · доба", price: "650 ₴" },
            { service: "Абонемент 30 днів", price: "17 550 ₴" },
          ],
        },
        {
          label: "10–25 кг",
          rows: [
            { service: "1 година", price: "280 ₴" },
            { service: "Зоосадок · день", price: "650 ₴" },
            { service: "Зооготель · доба", price: "750 ₴" },
            { service: "Абонемент 30 днів", price: "20 250 ₴" },
          ],
        },
        {
          label: "від 25 кг",
          rows: [
            { service: "1 година", price: "330 ₴" },
            { service: "Зоосадок · день", price: "750 ₴" },
            { service: "Зооготель · доба", price: "850 ₴" },
            { service: "Абонемент 30 днів", price: "22 950 ₴" },
          ],
        },
      ],
      includes: [
        "Окреме комфортне місце для відпочинку",
        "Прогулянки 3 рази на день",
        "Годування за розкладом власника",
        "Відеоспостереження 24/7",
        "Щоденні фото- та відеозвіти",
      ],
    },
  ];

  // grooming.html price categories. `groups` are titled sub-blocks (Купання / Стрижка без купання).
  const GROOMING = [
    {
      id: "hygiene",
      label: "Гігієнічний догляд",
      desc: "Купання, сушка та базовий догляд — для довгошерстних порід",
      note: "Ціна залежить від стану шерсті та темпераменту тварини. Сильне розколтунювання оплачується окремо.",
      includes: [
        "Купання з профкосметикою",
        "Сушка",
        "Розчісування",
        "Стрижка кігтів",
        "Чищення вух",
        "Протирання очей",
        "Стрижка подушечок лап",
      ],
      rows: [
        { name: "Йоркширський тер'єр", price: "800 ₴" },
        { name: "Мальтезе", price: "800 ₴" },
        { name: "Той-пудель", price: "800–850 ₴" },
        { name: "Метис до 10 кг", price: "650–750 ₴" },
        { name: "Метис 10–25 кг", price: "900–1050 ₴" },
        { name: "Метис 25–45 кг", price: "1100–1200 ₴" },
      ],
    },
    {
      id: "full",
      label: "Повний комплекс",
      desc: "Гігієнічний догляд + модельна або породна стрижка",
      note: "Повний комплекс включає всі процедури гігієнічного догляду + модельну або породну стрижку, стрижку хвостика та фінішне полірування.",
      includes: [
        "Повний гігієнічний догляд",
        "Модельна / породна стрижка",
        "Стрижка хвостика",
        "Полірування шерсті",
      ],
      rows: [
        { name: "Йоркширський тер'єр", price: "900–1000 ₴" },
        { name: "Мальтезе", price: "950–1050 ₴" },
        { name: "Мініатюрний пудель", price: "1000–1100 ₴" },
        { name: "Кокер-спанієль", price: "1100–1250 ₴" },
        { name: "Золотистий ретривер", price: "1300–1500 ₴" },
        { name: "Великий пудель", price: "від 1500 ₴" },
      ],
    },
    {
      id: "hard",
      label: "Жорсткошерстні та короткошерстні",
      desc: "Купання, фурмінація, тримінг, полірування",
      note: "Ціна залежить від ступеня линьки та стану шерсті. При перевищенні вагової категорії — +15–20% до ціни.",
      includes: [
        "Купання з профшампунем",
        "Сушка та вичісування",
        "Тримінг / Фурмінація",
        "Стрижка кігтів",
        "Чищення вух",
      ],
      rows: [
        { name: "Мопс / Французький бульдог", price: "700–800 ₴" },
        { name: "Такса", price: "700–750 ₴" },
        { name: "Ягдтер'єр / Фокстер'єр", price: "900–1050 ₴" },
        { name: "Нім. вівчарка (Експрес линька)", price: "900 ₴" },
        { name: "Хаскі / Лабрадор", price: "1200–1400 ₴" },
        { name: "Велика порода 35+ кг", price: "від 1600 ₴" },
      ],
    },
    {
      id: "cats",
      label: "Кішки",
      desc: "Сухе вичісування або повне купання",
      note: "Рекомендуємо заздалегідь уточнити темперамент улюбленця. При агресії майстер може попросити власника бути присутнім.",
      includes: [
        "Розчісування",
        "Вичісування підшерстку",
        "Стрижка кігтів",
        "+ Купання (повний пакет)",
        "+ Сушка (повний пакет)",
      ],
      rows: [
        { name: "Звичайний кіт — сухе вичісування", price: "700 ₴" },
        { name: "Британець — сухе вичісування", price: "800 ₴" },
        { name: "Звичайний кіт — повний пакет", price: "1000 ₴" },
        { name: "Британець — повний пакет", price: "1100 ₴" },
        { name: "Мейн-кун — повний пакет", price: "1400 ₴" },
      ],
    },
    {
      id: "extra",
      icon: "➕",
      label: "Додаткові послуги",
      desc: "Послуги",
      note: "",
      groups: [
        {
          icon: "🛁",
          title: "Купання",
          note: "",
          rows: [
            { name: "до 7 кг", price: "600 ₴" },
            { name: "від 7 кг", price: "від 700 ₴" },
            { name: "від 15–45 кг", price: "від 900 ₴" },
          ],
        },
        {
          icon: "✂️",
          title: "Стрижка без купання",
          note: "якщо песик попередньо чистий",
          rows: [
            { name: "Йоркширський тер'єр", price: "700 ₴" },
            { name: "Бівер йорк. тер'єр", price: "750 ₴" },
            { name: "Пікінес", price: "700 ₴" },
            { name: "Болонка", price: "700 ₴" },
            { name: "Шит-цу", price: "750 ₴" },
            { name: "Кавалер-чарльз-кінг", price: "750 ₴" },
            { name: "Спаніель", price: "900 ₴" },
          ],
        },
      ],
      rows: [
        { name: "Стрижка кігтів", price: "200 ₴" },
        { name: "Чищення вух", price: "150 ₴" },
        { name: "Розколтунювання", price: "від 250 ₴" },
        { name: "Чищення зубів (гель)", price: "170 ₴" },
        { name: "Стрижка мордочки", price: "+200 ₴" },
      ],
    },
  ];

  // grooming.html hero subtitle + stats (phone/instagram/address are unused leftovers).
  const GROOMING_META = {
    subtitle: "Місце де ваш улюбленець почуває себе комфортно",
    stats: [
      { num: "5+", label: "років досвіду" },
      { num: "500+", label: "щасливих клієнтів" },
      { num: "100%", label: "прозорість" },
    ],
    phone1: "+380 66 723 51 02",
    phone2: "+380 98 901 39 88",
    instagram: "dog_care_grooming_if",
    address: "вул. Молодіжка, 40, Івано-Франківськ",
  };

  // Line icons for pricing / grooming cards (inner SVG markup, 24×24 viewBox, stroke = currentColor).
  // Cards store the key in `iconKey`; admin.html shows the same set as a picker.
  const ICONS = {
    consult: { label: "Розмова", svg: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>' },
    group: { label: "Група", svg: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>' },
    nanny: { label: "Прогулянка", svg: '<circle cx="12" cy="5" r="2"/><path d="M5 22v-3a7 7 0 0 1 14 0v3"/><path d="M12 9v4l2 2"/>' },
    courses: { label: "Навчання", svg: '<path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>' },
    hotel: { label: "Дім", svg: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>' },
    scissors: { label: "Ножиці", svg: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/>' },
    paw: { label: "Лапка", svg: '<circle cx="7" cy="9" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="17" cy="9" r="2"/><path d="M12 12c-3 0-5 3-5 5.5 0 1.5 1.2 2.5 2.7 2.5.9 0 1.5-.5 2.3-.5s1.4.5 2.3.5c1.5 0 2.7-1 2.7-2.5C17 15 15 12 12 12z"/>' },
    heart: { label: "Серце", svg: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>' },
    star: { label: "Зірка", svg: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>' },
    clock: { label: "Час", svg: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>' },
  };
  const iconSvg = (key, size) =>
    ICONS[key]
      ? '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + ICONS[key].svg + "</svg>"
      : "";

  const SOCIALS = {
    instagram: "",
    youtube: "",
    tiktok: "",
    viber: "+380989013988",
    telegram: "https://t.me/dogcare888",
  };

  // Page-level texts/images. Filled section by section; an absent field always falls back
  // to these, so the site looks the same until an admin publishes a change.
  // Shared by both pages. School = index.html, grooming = grooming.html.
  const CONTACTS = {
    address: "вул. Молодіжна 40",
    city: "Івано-Франківськ",
    country: "Україна",
    mapUrl: "", // empty → Google Maps search for address + city
    email: "dogcare8888@gmail.com",
    school: {
      phone: "+380 (66) 130 8884",
      hours: "Пн–Нд · 8:00 — 21:00",
    },
    grooming: {
      phones: ["+380 66 723 51 02", "+380 98 901 39 88"],
      instagram: "dog_care_grooming_if",
    },
  };
  // index.html texts by section. Titles: *word* = accent, \n = line break.
  const HOME = {
    "nav": {
      "services": "Послуги",
      "grooming": "Грумінг",
      "team": "Команда",
      "pricing": "Ціни",
      "contact": "Контакти",
      "cta": "Записатися"
    },
    "hero": {
      "title": "Виховуємо щасливих *хвостиків* і спокійних господарів",
      "subtitle": "Dog Care — це школа тренувань, зооготель, грумінг та зоомагазин. Допомагаємо виховати із вашого цуценяти чи собаки справжнього друга та захисника.",
      "ctaPrimary": "Записати на заняття",
      "ctaSecondary": "Наші послуги",
      "stats": [
        {
          "num": "300+",
          "label": "вивчених собак"
        },
        {
          "num": "10\u00a0років",
          "label": "досвіду"
        },
        {
          "num": "24/7",
          "label": "підтримка"
        }
      ]
    },
    "about": {
      "eyebrow": "Про школу",
      "title": "Школа №1 у Івано‑Франківську з *командою* професіоналів",
      "lead": "Наша місія — допомогти тобі виховати із свого цуценяти чи собаки справжнього друга та захисника. Навчаємо будувати стосунки без криків, стресу та страху.",
      "bullets": [
        {
          "title": "Без криків і стресу",
          "sub": "Довіра замість муштри"
        },
        {
          "title": "Індивідуальний підхід",
          "sub": "До кожного вихованця"
        }
      ],
      "img": "assets/images/dog%20about.png",
      "imgAlt": "Школа №1 у Івано-Франківську · 300+ вивчених собак"
    },
    "services": {
      "eyebrow": "Що ми робимо",
      "title": "Послуг багато, *філософія* одна: поважати тварину",
      "subtitle": "Оберіть напрям — і подивіться, як виглядає наш підхід зсередини.",
      "cta": "Записатися"
    },
    "process": {
      "eyebrow": "Як ми працюємо",
      "title": "Шість кроків від першого знайомства до *випускного*",
      "steps": [
        {
          "icon": "👋",
          "title": "Знайомство"
        },
        {
          "icon": "🐾",
          "title": "Тест поведінки"
        },
        {
          "icon": "📋",
          "title": "План занять"
        },
        {
          "icon": "🔧",
          "title": "Заняття разом"
        },
        {
          "icon": "📱",
          "title": "Звіти і відео"
        },
        {
          "icon": "🎓",
          "title": "Випуск"
        }
      ],
      "img": "assets/images/process-dog.png"
    },
    "team": {
      "eyebrow": "Команда",
      "title": "Люди, з якими ви охоче залишите *найдорожче*",
      "subtitle": "Кожен наш фахівець — це сертифікація, профільна освіта і десятки годин стажування на рік."
    },
    "pricing": {
      "badge": "Прайс",
      "title": "Прозорі ціни *без сюрпризів* у чеку",
      "desc": "Школа, зооготель та грумінг у Івано‑Франківську. Для діючих учнів школи тренування — безкоштовні.",
      "cta": "Записатися"
    },
    "kinolog": {
      "eyebrow": "Кінолог на виїзд",
      "title": "Хочу *кінолога*",
      "desc": "Наш кінолог приїде до вас додому — без стресу дороги для собаки, без змін звичного середовища. Заняття там, де собака відчуває себе собою, а проблеми проявляються найчастіше.",
      "features": [
        "Тренування у звичному середовищі вашої собаки — там, де і виникають проблеми",
        "Без стресу від поїздки та нового незнайомого місця",
        "Консультація для всіх членів родини одночасно",
        "Індивідуальний темп і розклад занять під вас",
        "Аналіз поведінки вдома та розробка плану корекції"
      ],
      "priceFrom": "від",
      "price": "~900",
      "unit": "₴ / година",
      "cta": "Записатися",
      "leadService": "Кінолог на виїзд",
      "img": "assets/images/kinolog.jpg",
      "imgAlt": "Кінолог Dog Care з собакою",
      "facts": [
        {
          "num": "1 год",
          "label": "тривалість заняття"
        },
        {
          "num": "~900 ₴",
          "label": "ціна виїзду"
        },
        {
          "num": "ІФ",
          "label": "Івано‑Франківськ та район"
        }
      ]
    },
    "marquee": {
      "enabled": true,
      "items": [
        "Кінологія",
        "Грумінг",
        "Зоо‑готель",
        "Соціалізація",
        "Догляд",
        "З любов'ю",
        "Без стресу"
      ]
    },
    "testimonials": {
      "eyebrow": "Відгуки",
      "title": "Що кажуть наші *випускники* та їхні люди",
      "items": [
        {
          "quote": "За 6 тижнів наш Рекс перестав тягнути повідок і слухається без ласощів. Магія, але насправді — професіоналізм Оксани.",
          "name": "Ірина",
          "pet": "та Рекс (3 р., лабрадор)",
          "initials": "ІР"
        },
        {
          "quote": "Залишали Бусю на 10 днів у готелі — і отримували фото щодня. Повернулися — собака не схудла і навіть навчилася давати лапу.",
          "name": "Дмитро",
          "pet": "та Буся (5 р., шпіц)",
          "initials": "ДМ"
        },
        {
          "quote": "Павло — грумер від Бога. Йоркі вперше не тремтів у ванні, а потім ще й хвостом виляв, коли йшли додому.",
          "name": "Олена",
          "pet": "та Тоша (2 р., йорк)",
          "initials": "ОК"
        }
      ],
      "videosTitle": "Подивіться, як це у нас",
      "videos": [
        {
          "id": "5bshyFuJog0",
          "title": "Дресирування цуценя Фреді"
        },
        {
          "id": "JCOA99ojZts",
          "title": "Коргі Рональд — тренування"
        },
        {
          "id": "KUv0W0bBB1o",
          "title": "Тренування Айви"
        },
        {
          "id": "gFkc4kjNdFo",
          "title": "Бельгійська вівчарка Едісон · охорона"
        },
        {
          "id": "bdQR34DnA6U",
          "title": "Жести на відстані"
        },
        {
          "id": "de_A4AMnLbs",
          "title": "Токіо — тренування в парку"
        }
      ]
    },
    "contact": {
      "title": "Запишіть свого *хвостика* на пробне заняття",
      "text": "Залиште номер — і ми передзвонимо протягом дня, щоб підібрати зручний час і спеціаліста.",
      "services": [
        "Курс кінології",
        "Грумінг",
        "Зоо‑готель",
        "Консультація"
      ],
      "submit": "Записатися на послугу",
      "successTitle": "Дякуємо, {name}!",
      "successText": "Ми передзвонимо протягом дня на {phone}, щоб погодити час і фахівця."
    },
    "lead": {
      "title": "Записатися",
      "text": "Залиште номер — і ми передзвонимо протягом дня.",
      "services": [
        "Курс кінології",
        "Групові заняття",
        "Кінолог на виїзд",
        "Грумінг",
        "Зоо‑готель",
        "Зооняня",
        "Консультація"
      ],
      "submit": "Залишити заявку",
      "successTitle": "Дякуємо, {name}!",
      "successText": "Ми передзвонимо протягом дня на {phone}."
    },
    "footer": {
      "desc": "Школа собак, грумінг‑салон і зоо‑готель у самому серці міста. З 2018 року поряд із вашими хвостиками.",
      "cols": [
        {
          "title": "Послуги",
          "links": [
            {
              "label": "Курс кінології",
              "href": "#"
            },
            {
              "label": "Корекція поведінки",
              "href": "#"
            },
            {
              "label": "Грумінг",
              "href": "#"
            },
            {
              "label": "Зоо‑готель",
              "href": "#"
            },
            {
              "label": "Виїзні заняття",
              "href": "#"
            }
          ]
        },
        {
          "title": "Школа",
          "links": [
            {
              "label": "Про нас",
              "href": "#"
            },
            {
              "label": "Команда",
              "href": "#"
            },
            {
              "label": "Блог",
              "href": "#"
            },
            {
              "label": "Випускники",
              "href": "#"
            },
            {
              "label": "Партнери",
              "href": "#"
            }
          ]
        }
      ],
      "contactsTitle": "Контакти",
      "copyright": "© 2026 Dog Care School. Усі права захищені.",
      "legal": [
        {
          "label": "Політика конфіденційності",
          "href": "#"
        },
        {
          "label": "Умови",
          "href": "#"
        }
      ]
    }
  };
  const GROOMING_PAGE = {};

  // Bump when the shape/meaning of saved content changes; admin.html stores it as `schema`
  // next to `json` in each site_content doc (and as localStorage `dc_content_schema`).
  // Migrations are versioned: each one runs only for data saved before its version.
  //   3 — first-name trainer keys, new team members, card-cropped photos
  //   4 — drafts/publish; grooming " · " rows folded into groups; socials without bot token
  const SCHEMA = 4;

  // Values the pre-v2 admin.html defaults seeded into Firestore that never matched the site.
  const LEGACY_VALUES = new Set([
    "https://images.unsplash.com/photo-1587764379873-97837921fd44?w=900&q=80",
    "https://images.unsplash.com/photo-1591946614720-90a587da4a36?w=900&q=80",
    "Індивідуальні консультації з кінологом.",
    "Заняття у міні‑групі.",
    "Вигул, ментальні ігри, фізична активність.",
    "Повноцінні курси дресирування.",
    // pre-v3 trainer photos, replaced by the card-cropped team-<name>.jpg
    "assets/images/team-1.png",
    "assets/images/team-2.png",
    "assets/images/team-3.png",
  ]);

  // v3 shows first names only; saved trainers are matched to defaults by name.
  const LEGACY_NAMES = {
    "Маївський Павло": "Павло",
    "Попадюк Тарас": "Тарас",
    "Плещинська Вероніка": "Вероніка",
  };

  // Every editable site_content doc: how it merges with defaults and where pages cache it.
  const DOCS = {
    services: { kind: "list", def: SERVICES, ls: "dc_services" },
    trainers: { kind: "list", def: TRAINERS, ls: "dc_trainers" },
    pricing: { kind: "list", def: PRICING_GROUPS, ls: "dc_pricing" },
    grooming: { kind: "grooming", def: GROOMING, ls: "dc_grooming" },
    socials: { kind: "object", def: SOCIALS, ls: "dc_socials" },
    grooming_meta: { kind: "meta", def: GROOMING_META, ls: "dc_grooming_meta" },
    contacts: { kind: "object", def: CONTACTS, ls: "dc_contacts" },
    home: { kind: "object", def: HOME, ls: "dc_home" },
    grooming_page: { kind: "object", def: GROOMING_PAGE, ls: "dc_grooming_page" },
  };
  const KEYS = Object.keys(DOCS);

  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const keyOf = (kind, item) => (kind === "trainers" ? item.name : item.id);
  // Old admin defaults used ' where the site uses ’ — treat such values as unedited.
  const sameText = (a, b) =>
    JSON.stringify(a).replace(/’/g, "'") === JSON.stringify(b).replace(/’/g, "'");
  // Image fields: an empty value means "use the default picture"
  const isImageKey = (k) => /^(src|img|photo_src)$|(Img|Src)$/.test(k);

  function defaults(key) {
    return clone(DOCS[key].def);
  }

  // Saved items keep their order and membership; fields they lack (or an empty `src`) come from
  // the matching default item. For pre-v3 data, leftover old defaults are replaced and default
  // items that seed dropped are restored.
  function mergeList(kind, saved, schema) {
    const defs = defaults(kind);
    if (!Array.isArray(saved)) return defs;
    const v3 = !(schema >= 3);
    if (v3 && kind === "pricing") saved = migrateHotel(saved);
    const byKey = new Map(defs.map((d) => [keyOf(kind, d), d]));
    if (v3 && kind === "trainers")
      saved = saved.map((t) => (LEGACY_NAMES[t.name] ? { ...t, name: LEGACY_NAMES[t.name] } : t));
    const out = saved.map((item) => {
      const def = byKey.get(keyOf(kind, item));
      if (!def) return clone(item);
      const merged = { ...def, ...clone(item) };
      Object.keys(def).forEach((f) => {
        const v = item[f];
        if (v === undefined || (f === "src" && !v)) merged[f] = def[f];
        else if (v3 && (LEGACY_VALUES.has(v) || sameText(v, def[f]))) merged[f] = def[f];
      });
      return merged;
    });
    if (v3) {
      defs.forEach((d, i) => {
        if (!out.some((x) => keyOf(kind, x) === keyOf(kind, d)))
          out.splice(Math.min(i, out.length), 0, d);
      });
      // pre-v3 had 3 trainers in another order — lay the team out as the defaults do
      if (kind === "trainers") {
        const rank = (t) => {
          const r = defs.findIndex((d) => d.name === t.name);
          return r < 0 ? defs.length : r;
        };
        out.sort((a, b) => rank(a) - rank(b));
      }
    }
    return out;
  }

  // Very old admin data: separate hotel/hotel2/hotel3 groups → one hotel group with weight tabs
  function migrateHotel(p) {
    const h1 = p.find((g) => g.id === "hotel" && g.rows);
    const h2 = p.find((g) => g.id === "hotel2");
    const h3 = p.find((g) => g.id === "hotel3");
    if (!(h1 && h2 && h3)) return p;
    const merged = {
      id: "hotel",
      label: "Зооготель",
      icon: "🏡",
      desc: "Передержка з прогулянками і доглядом. Ціни залежать від ваги собаки.",
      weightTabs: [
        { label: "до 10 кг", rows: h1.rows },
        { label: "10–25 кг", rows: h2.rows },
        { label: "від 25 кг", rows: h3.rows },
      ],
    };
    return p.filter((g) => g.id !== "hotel2" && g.id !== "hotel3").map((g) => (g.id === "hotel" ? merged : g));
  }

  // grooming categories are shown as saved (no per-field default fill), as grooming.html always did.
  // Pre-v4: drop retired categories, fix an old subtitle, give default `groups` to categories that
  // lack them, and fold rows named "Група · пункт" into that group — the page used to do this
  // folding while rendering (keeping the group's own row on a name clash), so the output is the same.
  function mergeGrooming(saved, schema) {
    if (!Array.isArray(saved)) return defaults("grooming");
    const out = clone(saved);
    if (schema >= 4) return out;
    const defs = defaults("grooming");
    return out
      .filter((c) => c.id !== "bathing" && c.id !== "haircut_only")
      .map((c) => {
        if (c.desc === "Послуги à la carte") c.desc = "Послуги";
        const def = defs.find((d) => d.id === c.id);
        if (def && def.groups && !c.groups) c.groups = def.groups;
        const groups = (c.groups || []).map((g) => ({ ...g, rows: (g.rows || []).slice() }));
        const plain = [];
        (c.rows || []).forEach((r) => {
          const i = (r.name || "").indexOf(" · ");
          if (i < 0) return plain.push(r);
          const title = r.name.slice(0, i);
          const item = { ...r, name: r.name.slice(i + 3) };
          let g = groups.find((x) => x.title === title);
          if (!g) {
            g = { title, note: "", rows: [] };
            groups.push(g);
          }
          if (!g.rows.some((x) => x.name === item.name)) g.rows.push(item);
        });
        c.rows = plain;
        if (groups.length) c.groups = groups;
        return c;
      });
  }

  // Objects merge field by field; arrays and plain values are taken whole from what was saved.
  function deepMerge(def, saved) {
    if (saved === undefined || saved === null) return clone(def);
    if (isObj(def) && isObj(saved)) {
      const out = {};
      new Set([...Object.keys(def), ...Object.keys(saved)]).forEach((k) => {
        const v = saved[k];
        out[k] = isImageKey(k) && v === "" && def[k] ? def[k] : deepMerge(def[k], v);
      });
      return out;
    }
    return clone(saved);
  }

  const OLD_GROOMING_SUBTITLE =
    "Спостерігайте за доглядом вашого улюбленця в режимі реального часу. Скляні стіни, відкритий простір, повна прозорість.";

  // The one merge rule for every doc: saved data (Firestore / cache / draft) + defaults.
  function mergeDoc(key, saved, schema) {
    const doc = DOCS[key];
    if (!doc) throw new Error("Unknown content doc: " + key);
    if (doc.kind === "list") return mergeList(key, saved, schema);
    if (doc.kind === "grooming") return mergeGrooming(saved, schema);
    if (!isObj(saved)) return defaults(key);
    let s = clone(saved);
    if (!(schema >= 4)) {
      if (key === "socials") {
        delete s.tgBotToken;
        delete s.tgChatId;
      }
      // grooming.html always replaced this old admin subtitle with the current one
      if (key === "grooming_meta" && s.subtitle === OLD_GROOMING_SUBTITLE) s.subtitle = GROOMING_META.subtitle;
    }
    if (doc.kind === "meta") return Object.assign(defaults(key), s); // shallow, as before
    return deepMerge(doc.def, s);
  }

  // Back-compat name used by older callers
  function merge(kind, saved, schema) {
    return mergeDoc(kind, saved, schema);
  }

  // ── Text helpers ──
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Titles typed in admin: *word* → accent (<em>), a new line → <br>. Nothing else is markup.
  function richTokens(s) {
    const out = [];
    String(s == null ? "" : s)
      .split("\n")
      .forEach((line, li) => {
        if (li) out.push({ br: true });
        line.split(/\*([^*]+)\*/).forEach((part, i) => {
          if (part) out.push(i % 2 ? { em: part } : { text: part });
        });
      });
    return out;
  }
  function richHtml(s, emClass) {
    const cls = emClass ? ' class="' + esc(emClass) + '"' : "";
    return richTokens(s)
      .map((t) => (t.br ? "<br />" : t.em ? "<em" + cls + ">" + esc(t.em) + "</em>" : esc(t.text)))
      .join("");
  }

  // Links typed in admin.html end up in href attributes: allow web, mail, phone and messenger
  // links plus relative paths/anchors, never `javascript:` or other schemes.
  function safeUrl(u) {
    // browsers ignore tabs/newlines inside a scheme ("java\nscript:"), so check without them
    u = String(u == null ? "" : u).replace(/[\u0000-\u001F\u007F]/g, "").trim();
    if (!u) return "";
    if (/^(https?:|mailto:|tel:|viber:|tg:)/i.test(u)) return u;
    if (/^[a-z][a-z0-9+.-]*:/i.test(u) || /^\/\//.test(u)) return "#";
    return u; // relative path or #anchor
  }

  // "+380 66 723 51 02" → "tel:+380667235102"
  function telHref(phone) {
    const p = String(phone || "").replace(/[^\d+]/g, "");
    return p ? "tel:" + p : "";
  }

  // Link formats for values typed in admin (phone numbers, handles…)
  const LINK_FMT = {
    tel: telHref,
    mailto: (v) => (v ? "mailto:" + String(v).trim() : ""),
    instagram: (v) => {
      v = String(v || "").trim();
      if (!v) return "";
      return /^https?:/i.test(v) ? v : "https://www.instagram.com/" + v.replace(/^@/, "");
    },
    viber: (v) => (v ? "viber://chat?number=" + encodeURIComponent(String(v).replace(/[^\d+]/g, "")) : ""),
  };
  function link(fmt, v) {
    return safeUrl(fmt && LINK_FMT[fmt] ? LINK_FMT[fmt](v) : v);
  }
  function mapHref(c) {
    return safeUrl(c.mapUrl) || "https://maps.google.com/?q=" + encodeURIComponent([c.address, c.city].filter(Boolean).join(", "));
  }
  // Instagram handle without @ (accepts a full URL too)
  // YouTube id from a bare id or any watch/share/shorts/embed link; "" if none.
  function youtubeId(v) {
    const s = String(v == null ? "" : v).trim();
    if (/^[\w-]{11}$/.test(s)) return s;
    const m = s.match(/(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts|live|v)\/)([\w-]{11})(?![\w-])/);
    return m ? m[1] : "";
  }

  function igHandle(v) {
    return String(v || "")
      .trim()
      .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
      .replace(/^@/, "")
      .replace(/\/.*$/, "");
  }

  // ── Binding into static HTML (grooming.html) ──
  // data-dc="path"          → textContent         data-dc-rich="path" → *accent* markup
  // data-dc-tpl="a {path}"  → textContent from a template with {path} placeholders
  // data-dc-href="path"     → href (data-dc-fmt="tel|mailto|instagram|viber" formats the value)
  // data-dc-src / data-dc-alt / data-dc-bg="path"   → src / alt / background-image
  // data-dc-hide="path"     → hidden when the value is empty
  // data-dc-list="path"     → repeat the first child element per item; inside it paths that start
  //                           with "." are relative to the item ("." = the item itself)
  // Paths are dotted: "contacts.grooming.phones", "grooming_page.hero.title".
  const listTemplates = new WeakMap();

  function getPath(data, path, item) {
    if (path === ".") return item;
    let cur = path[0] === "." ? item : data;
    const parts = (path[0] === "." ? path.slice(1) : path).split(".").filter(Boolean);
    for (const p of parts) {
      if (cur == null) return undefined;
      cur = cur[p];
    }
    return cur;
  }
  const PATH_ATTRS = ["data-dc", "data-dc-rich", "data-dc-tpl", "data-dc-href", "data-dc-src", "data-dc-alt", "data-dc-bg", "data-dc-hide"];

  function bindEl(el, data, item) {
    const val = (attr) => getPath(data, el.getAttribute(attr), item);
    const str = (v) => (v == null ? "" : String(v));
    if (el.hasAttribute("data-dc")) el.textContent = str(val("data-dc"));
    if (el.hasAttribute("data-dc-rich")) el.innerHTML = richHtml(val("data-dc-rich"), el.getAttribute("data-dc-em-class"));
    if (el.hasAttribute("data-dc-tpl"))
      el.textContent = el.getAttribute("data-dc-tpl").replace(/\{([^}]+)\}/g, (m, p) => {
        const v = getPath(data, p, item);
        return p.endsWith("instagram") ? igHandle(v) : str(v);
      });
    if (el.hasAttribute("data-dc-href")) {
      const fmt = el.getAttribute("data-dc-fmt");
      const v = val("data-dc-href");
      el.setAttribute("href", fmt === "map" ? mapHref(v || {}) : link(fmt, v) || "#");
    }
    if (el.hasAttribute("data-dc-src")) {
      const v = str(val("data-dc-src"));
      if (v) el.setAttribute("src", v);
    }
    if (el.hasAttribute("data-dc-alt")) el.setAttribute("alt", str(val("data-dc-alt")));
    if (el.hasAttribute("data-dc-bg")) {
      const v = str(val("data-dc-bg"));
      if (v) el.style.backgroundImage = 'url("' + v.replace(/["\\]/g, "") + '")';
    }
    if (el.hasAttribute("data-dc-hide")) {
      const v = val("data-dc-hide");
      el.hidden = v == null || v === "" || (Array.isArray(v) && !v.length);
    }
  }

  function bind(root, data, item) {
    // lists first (their clones are bound with the item), skipping nested lists' own subtrees
    const lists = [...root.querySelectorAll("[data-dc-list]")].filter(
      (l) => !l.parentElement.closest("[data-dc-list]") || l.parentElement.closest("[data-dc-list]") === root,
    );
    lists.forEach((l) => {
      if (!listTemplates.has(l)) {
        const tpl = l.firstElementChild;
        if (!tpl) return;
        listTemplates.set(l, tpl.cloneNode(true));
      }
      const arr = getPath(data, l.getAttribute("data-dc-list"), item);
      if (!Array.isArray(arr)) return;
      const tpl = listTemplates.get(l);
      l.replaceChildren(
        ...arr.map((it) => {
          const c = tpl.cloneNode(true);
          bind(c, data, it);
          return c;
        }),
      );
    });
    const sel = PATH_ATTRS.map((a) => "[" + a + "]").join(",");
    const els = [...(root.matches && root.matches(sel) ? [root] : []), ...root.querySelectorAll(sel)];
    els.forEach((el) => {
      const owner = el.closest("[data-dc-list]");
      if (owner && owner !== root && root.contains(owner) && owner !== el) return; // bound with its item
      bindEl(el, data, item);
    });
  }

  // ── Loading on the public pages ──
  // load(keys) → { data, ready }:
  //   data  — merged content from the localStorage cache (or defaults), available immediately;
  //   ready — Promise<{ data, changed }> once Firestore answered. With ?preview=1 and a signed-in
  //           admin, drafts (site_content_draft) are layered over the published docs; preview
  //           never writes to the cache, so visitors' (and the admin's own) normal view stays clean.
  const PREVIEW = typeof location !== "undefined" && /[?&]preview=1(&|$)/.test(location.search);
  const AUTH_SDK = "https://www.gstatic.com/firebasejs/9.23.0/firebase-auth-compat.js";

  function lsGet(k) {
    try {
      return JSON.parse(localStorage.getItem(k));
    } catch (e) {
      return null;
    }
  }
  function lsSet(k, v) {
    try {
      localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v));
    } catch (e) {}
  }

  function fromCache(key) {
    const schema = parseInt(lsGet("dc_content_schema")) || 0;
    return mergeDoc(key, lsGet(DOCS[key].ls), schema);
  }

  function hasFirestore() {
    return typeof firebase !== "undefined" && firebase.firestore;
  }

  function readDoc(coll, key) {
    return firebase
      .firestore()
      .collection(coll)
      .doc(key)
      .get()
      .then((snap) => {
        const d = snap.exists ? snap.data() : null;
        if (!d || typeof d.json !== "string") return null;
        return { value: JSON.parse(d.json), schema: d.schema };
      });
  }

  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = res;
      s.onerror = () => rej(new Error("Не вдалося завантажити " + src));
      document.head.appendChild(s);
    });
  }

  // Resolves to the signed-in Firebase user (or null) — only used in preview mode
  async function previewUser() {
    if (!firebase.auth) await loadScript(AUTH_SDK);
    return new Promise((res) => {
      const off = firebase.auth().onAuthStateChanged((u) => {
        if (typeof off === "function") off();
        res(u || null);
      });
    });
  }

  function load(keys) {
    const data = {};
    keys.forEach((k) => (data[k] = fromCache(k)));
    const ready = (async () => {
      if (!hasFirestore()) return { data, changed: [] };
      const pub = await Promise.all(
        keys.map((k) =>
          readDoc("site_content", k).then(
            (r) => ({ ok: true, r }),
            () => ({ ok: false }),
          ),
        ),
      );
      let drafts = null;
      let previewState = null;
      if (PREVIEW) {
        previewState = { signedIn: false, drafts: [], error: null };
        try {
          const user = await previewUser();
          if (user) {
            previewState.signedIn = true;
            drafts = await Promise.all(keys.map((k) => readDoc("site_content_draft", k).catch(() => null)));
          }
        } catch (e) {
          previewState.error = e.message;
        }
      }
      const changed = [];
      keys.forEach((k, i) => {
        const p = pub[i];
        let next = data[k];
        if (p.ok) next = mergeDoc(k, p.r ? p.r.value : null, p.r ? p.r.schema : SCHEMA);
        const dr = drafts && drafts[i];
        if (dr) {
          next = mergeDoc(k, dr.value, dr.schema);
          previewState.drafts.push(k);
        }
        if (JSON.stringify(next) !== JSON.stringify(data[k])) {
          data[k] = next;
          changed.push(k);
        }
        if (!PREVIEW && p.ok) lsSet(DOCS[k].ls, next);
      });
      if (!PREVIEW && pub.every((p) => p.ok)) lsSet("dc_content_schema", String(SCHEMA));
      if (PREVIEW) showPreviewBanner(previewState);
      return { data, changed };
    })();
    return { data, ready };
  }

  const DOC_LABELS = {
    services: "Послуги",
    trainers: "Команда",
    pricing: "Ціни",
    grooming: "Прайс грумінгу",
    socials: "Соцмережі",
    grooming_meta: "Грумінг: hero",
    contacts: "Контакти",
    home: "Головна",
    grooming_page: "Сторінка грумінгу",
  };

  function showPreviewBanner(st) {
    if (document.getElementById("dc-preview-bar")) document.getElementById("dc-preview-bar").remove();
    const bar = document.createElement("div");
    bar.id = "dc-preview-bar";
    bar.setAttribute("role", "status");
    bar.style.cssText =
      "position:fixed;left:12px;bottom:12px;z-index:2147483000;max-width:calc(100vw - 24px);" +
      "background:#1a1814;color:#fff;border-radius:14px;padding:10px 14px;font:600 13px/1.4 system-ui,sans-serif;" +
      "box-shadow:0 8px 28px rgba(0,0,0,.35);display:flex;gap:12px;align-items:center;flex-wrap:wrap";
    let msg;
    if (st.error) msg = "Перегляд недоступний: " + esc(st.error);
    else if (!st.signedIn) msg = "Увійдіть в адмінку, щоб бачити чернетки. Зараз показано опубліковану версію.";
    else if (!st.drafts.length) msg = "Попередній перегляд: чернеток на цій сторінці немає, показано опубліковане.";
    else
      msg =
        "Попередній перегляд чернеток (" +
        st.drafts.map((k) => esc(DOC_LABELS[k] || k)).join(", ") +
        "). Відвідувачі цього ще не бачать.";
    const plain = location.pathname + location.search.replace(/([?&])preview=1(&|$)/, "$1").replace(/[?&]$/, "") + location.hash;
    bar.innerHTML =
      '<span style="color:#ffd23f">👁</span><span>' +
      msg +
      '</span><a href="admin.html" style="color:#ffd23f">Адмінка</a><a href="' +
      esc(plain) +
      '" style="color:#fff;opacity:.7">Вийти з перегляду</a>';
    (document.body || document.documentElement).appendChild(bar);
  }

  window.DCContent = {
    SCHEMA,
    KEYS,
    DOCS,
    DOC_LABELS,
    PREVIEW,
    defaults,
    ICONS,
    iconSvg,
    merge,
    mergeDoc,
    deepMerge,
    load,
    esc,
    richTokens,
    richHtml,
    safeUrl,
    telHref,
    link,
    mapHref,
    igHandle,
    youtubeId,
    bind,
  };
})();
