import type { TourDefinition } from '../tour/site-tour.d.ts';

export const guestTours: TourDefinition[] = [
  {
    id: 'guest',
    title: { ar: 'كيف تطلب غنية', en: 'How to ask for a song' },
    steps: [
      {
        target: '[data-tour="ask"]',
        // Not there while the DJ has paused requests or is on a break.
        optional: true,
        wait: 300,
        title: { ar: 'اكتب شو بدك تسمع', en: 'Write what you want to hear' },
        text: {
          ar: 'اكتب اسم الغنية واختارها من النتائج. وإذا معك لينك من يوتيوب أو أنغامي أو سبوتيفاي، الصقه هون.',
          en: 'Type a song and pick it from the results. You can also paste a link from YouTube, Anghami or Spotify.',
        },
      },
      {
        target: '[data-tour="send-file"]',
        optional: true,
        wait: 300,
        title: { ar: 'محمّلها عندك؟ ارفعها', en: 'Have the file? Send it' },
        text: {
          ar: 'ملف الصوت بيوصل للدي جي جاهز. بينفع كتير للأغاني النادرة.',
          en: 'The sound file reaches the DJ ready to play. Good for songs that are hard to find.',
        },
      },
      {
        // The arrow itself when there is something to vote for, otherwise the place where it will be.
        target: () => document.querySelector('.vote:not(:disabled)') ?? document.querySelector('[data-tour="tonight"]'),
        title: { ar: 'صوّت لطلبات غيرك', en: 'Vote for other people’s songs' },
        text: {
          ar: 'اكبس على السهم جنب أي غنية بتحبها. الأكتر أصوات بتطلع فوق عند الدي جي.',
          en: 'Tap the arrow next to a song you like. The ones with most votes go to the top of the DJ’s list.',
        },
      },
      {
        target: '[data-tour="card"]',
        // Not there while the DJ has paused requests.
        optional: true,
        wait: 300,
        title: { ar: 'عايد حدا قدام الكل', en: 'Greet someone in front of everyone' },
        text: {
          ar: 'اكتب بطاقة لعيد ميلاد أو عرس أو أي مناسبة. بس يوافق الدي جي بتفتح عالشاشة الكبيرة.',
          en: 'Write a card for a birthday, a wedding or any occasion. Once the DJ says yes, it opens on the big screen.',
        },
      },
      {
        target: '[data-tour="app"]',
        // Not every browser can do either of them.
        optional: true,
        wait: 300,
        title: { ar: 'منخبرك لما تجي غنيتك', en: 'We tell you when your song comes' },
        text: {
          ar: 'اكبس «نبّهني» وبيوصلك إشعار حتى لو سكّرت الصفحة. وفيك تنزّلها عالموبايل متل أي تطبيق.',
          en: 'Press “Tell me” and you get a notification even with the page closed. You can also put it on your phone like an app.',
        },
      },
      {
        title: { ar: 'خلي الصفحة مفتوحة', en: 'Keep this page open' },
        text: {
          ar: 'لما الدي جي يشغّل غنيتك، موبايلك بيضوي وفيك تشاركها ستوري.',
          en: 'When the DJ plays your song, your phone lights up and you can share it as a story.',
        },
      },
    ],
  },
];
