import type { TourDefinition } from '../tour/site-tour.d.ts';

export const adminTours: TourDefinition[] = [
  {
    id: 'admin',
    title: { ar: 'من سهرة جديدة لحد البوستر', en: 'From a new party to the poster' },
    steps: [
      {
        target: '[data-tour="night"]',
        title: { ar: 'اختار ليلة السهرة', en: 'Choose the night' },
        text: {
          ar: 'اكتب اسم السهرة واختار الليلة. بتخلص تاني يوم الصبح الساعة 8، وفيك تغيّر الوقت. بهالوقت بيوقف الـQR وبتنمسح الملفات المرفوعة.',
          en: 'Name the party and choose its night. It ends at 8 the next morning, unless you change that. Then the QR stops working and uploaded files are deleted.',
        },
      },
      {
        target: '[data-tour="new-party"] [data-tour="extras"]',
        title: { ar: 'علّم الزيادات يلي بدك ياها', en: 'Tick the extras you want' },
        text: {
          ar: 'معركة أغاني بيصوّت فيها الكل، وشريط السهرة للمشاركة بعدها، واستراحة للدي جي بيوقّف فيها الطلبات كم دقيقة.',
          en: 'A song battle everybody votes in, the night on tape to share afterwards, and breaks, so the DJ can stop requests for a few minutes.',
        },
      },
      {
        target: '[data-tour="new-party"] [data-tour="sponsors"]',
        title: { ar: 'ضيف الرعاة مع اللوغو', en: 'Add sponsors with their logo' },
        text: {
          ar: 'الاسم واللوغو بيطلعوا عند الضيوف وبالدور عالشاشة الكبيرة. وإذا بتحب، ضيف حساب إنستغرام أو لينك.',
          en: 'Guests see the name and logo on their page, and sponsors take turns on the big screen. An Instagram name or a link is up to you.',
        },
      },
      {
        target: '[data-tour="link-guests"]',
        optional: true,
        wait: 400,
        title: { ar: 'هاد للضيوف', en: 'This one is for guests' },
        text: {
          ar: 'اطبع البوستر للطاولات، أو نزّل صورة الـQR وابعتها عالغروب.',
          en: 'Print the poster for the tables, or save the QR picture and send it to the group.',
        },
      },
      {
        target: '[data-tour="link-dj"]',
        optional: true,
        wait: 400,
        title: { ar: 'هاد للدي جي وبس', en: 'This one is only for the DJ' },
        text: {
          ar: 'بيفتح بلا كلمة سر، وبيشرح حاله أول مرة. إذا وصل لحدا تاني، اعمل لينك جديد.',
          en: 'It opens without a password and explains itself the first time. If it gets into the wrong hands, make a new one.',
        },
      },
      {
        target: '[data-tour="link-screen"]',
        optional: true,
        wait: 400,
        title: { ar: 'وهاد للشاشة الكبيرة', en: 'And this is for the big screen' },
        text: {
          ar: 'افتحه على تلفزيون أو بروجكتور. بيعرض الـQR والغنية يلي شغّالة.',
          en: 'Open it on a TV or projector. It shows the QR and the song that is playing.',
        },
      },
      {
        target: '[data-tour="settings"]',
        optional: true,
        wait: 400,
        title: { ar: 'غيّر أي شي بعدين', en: 'Change anything later' },
        text: {
          ar: 'من هون بتغيّر إيمتى بتخلص السهرة، والوقت بين الطلبات، والزيادات، والرعاة. حتى والسهرة شغّالة.',
          en: 'Change when the party ends, the wait between requests, the extras or the sponsors, even while the party is on.',
        },
      },
    ],
  },
];
