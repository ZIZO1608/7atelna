import type { TourDefinition } from '../tour/site-tour.d.ts';

export const adminTours: TourDefinition[] = [
  {
    id: 'admin',
    title: { ar: 'من سهرة جديدة لحد البوستر', en: 'From a new party to the poster' },
    steps: [
      {
        target: '[data-tour="new-party"]',
        title: { ar: 'اعمل السهرة', en: 'Create the party' },
        text: {
          ar: 'اكتب اسمها واختار الليلة. بتخلص تاني يوم الصبح الساعة 8، وفيك تغيّر الوقت. بهالوقت بيوقف الـQR وبتنمسح الملفات المرفوعة.',
          en: 'Give it a name and choose the night. It ends at 8 the next morning, unless you change that. Then the QR stops working and uploaded files are deleted.',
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
        title: { ar: 'الإعدادات والإعلان', en: 'Settings and the ad' },
        text: {
          ar: 'من هون بتغيّر الوقت بين الطلبات، وبتحط إعلان بيطلع عند الضيوف وعلى الشاشة.',
          en: 'Change the wait between requests, or add an ad that guests see on their phones and the big screen.',
        },
      },
    ],
  },
];
