import type { TourDefinition } from '../tour/site-tour.d.ts';

export const djTours: TourDefinition[] = [
  {
    id: 'dj-start',
    title: { ar: 'كيف بتشتغل الصفحة', en: 'How this page works' },
    description: { ar: 'دقيقة وحدة وبتصير جاهز', en: 'One minute and you are ready' },
    steps: [
      {
        title: { ar: 'هون بتشوف شو بدها الناس', en: 'See what the crowd wants' },
        text: {
          ar: 'كمّل شغلك على برنامجك متل العادة. هالصفحة بتجمع طلبات الضيوف وبترتبها لحالها.',
          en: 'Keep using your own DJ program as always. This page collects the guests’ requests and sorts them for you.',
        },
      },
      {
        target: '[data-tour="row"]',
        title: { ar: 'الأكتر طلباً فوق', en: 'Most wanted on top' },
        text: {
          ar: 'الرقم هو كم موبايل بدو الغنية. إذا كذا حدا طلب نفس الغنية، بتضل طلب واحد وبيكبر الرقم.',
          en: 'The number is how many phones want the song. When several people ask for the same one, it stays one request and the number grows.',
        },
      },
      {
        target: '[data-tour="copy"]',
        title: { ar: 'انسخ الاسم والصقه ببرنامجك', en: 'Copy the name into your program' },
        text: {
          ar: 'بكبسة بينتسخ اسم الفنان والغنية. الصقه بخانة البحث، وبيزبط مع أي برنامج دي جي.',
          en: 'One press copies the artist and title. Paste it in the search box. It works with any DJ program.',
        },
      },
      {
        target: '[data-tour="next"]',
        title: { ar: 'جهّز يلي رح تشغّله', en: 'Line up what you will play' },
        text: {
          ar: '«للجاية» بتحط الغنية بالدور، والضيف بيعرف إنها جاية.',
          en: '“Next” puts the song in line, and the guest sees that it is coming.',
        },
      },
      {
        target: '[data-tour="deck"]',
        title: { ar: 'اكبس «شغّلتها» لما تبلّش', en: 'Press “Playing” when it starts' },
        text: {
          ar: 'موبايل يلي طلب الغنية بيضوي، واسمه بيطلع على الشاشة الكبيرة.',
          en: 'The phone that asked lights up, and the name shows on the big screen.',
        },
      },
      {
        target: '[data-tour="folder"]',
        // Phones cannot save into a folder, so the button is not there.
        optional: true,
        wait: 300,
        title: { ar: 'الملفات بتوصل لحالها', en: 'Files arrive by themselves' },
        text: {
          ar: 'اختار مجلد مرة وحدة. أي ملف بيرفعه ضيف بينزل فيه، وبتفتحه من برنامجك.',
          en: 'Choose a folder once. Any song a guest uploads is saved there, and you open it from your program.',
        },
      },
      {
        target: '[data-tour="cards"]',
        title: { ar: 'كل شي للشاشة الكبيرة', en: 'Everything for the big screen' },
        text: {
          ar: 'من هون بتعرض بطاقات الضيوف، ورسايل متل «آخر الطلبات»، والعد التنازلي. وإذا صاحب السهرة مشغّلها، معركة أغاني.',
          en: 'Show the guests’ greeting cards, messages like “Last requests”, and the countdown. Song battles are here too, if the party has them.',
        },
      },
      {
        target: '[data-tour="open"]',
        title: { ar: 'زحمة؟ وقّف الطلبات', en: 'Too busy? Pause requests' },
        text: {
          ar: 'لما توقّفها، التصويت بيضل شغّال والقائمة ما بتروح. وإذا كبست شي بالغلط، في زر «رجوع».',
          en: 'While paused, voting goes on and the list stays. If you press something by mistake, there is an Undo button.',
        },
      },
      {
        target: '[data-tour="break"]',
        // Only when the owner ticked it for this party.
        optional: true,
        wait: 300,
        title: { ar: 'بدك ترتاح شوي؟', en: 'Need a few minutes?' },
        text: {
          ar: 'اكبس الفنجان واختار من 5 لـ30 دقيقة. الضيوف والشاشة بيعرفوا إيمتى بترجع، والطلبات بترجع لحالها.',
          en: 'Press the cup and choose 5 to 30 minutes. Guests and the big screen see when you are back, and requests open again by themselves.',
        },
      },
    ],
  },
];
