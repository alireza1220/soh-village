"use client";
// Admin-only instructions: how each part of the admin area works. Shown as the "Guide" tab, so only admins ever see it.
import type { L, Locale } from "@/lib/i18n";

type Item = { title: L; steps: L[] };

const T = {
  intro: { fa: "راهنمای کوتاه کارهای مدیر. هر بخش را باز کنید.", en: "A short guide to what admins can do. Open a section." },
  note: { fa: "این راهنما فقط برای مدیران دیده می‌شود.", en: "Only admins can see this guide." },
};

const ITEMS: Item[] = [
  {
    title: { fa: "نوشتن خبر، یادداشت و رویداد (بخش مطالب)", en: "Writing news, blog posts and events (Posts tab)" },
    steps: [
      { fa: "«مطلب تازه» را بزنید، نوع را انتخاب کنید و عنوان و متن را بنویسید. یک زبان کافی است؛ زبان دیگر اختیاری است.", en: "Press “New post”, pick the kind, write the title and text. One language is enough; the other is optional." },
      { fa: "متن مارک‌داون است: «# تیتر»، «**پررنگ**»، «- فهرست»، «> نقل‌قول». راهنمای کوچک بالای متن همه را نشان می‌دهد.", en: "The text is Markdown: “# Heading”, “**bold**”, “- list”, “> quote”. The small help above the text shows all of it." },
      { fa: "«منتشر شود» خاموش = پیش‌نویس (فقط مدیران می‌بینند). اولویت «فوری» بالای صفحه‌ی اول می‌رود، «ویژه» در نوار پایین‌تر؛ فوری را کم و موقت استفاده کنید.", en: "“Published” off = draft (only admins see it). “Urgent” goes in a banner at the very top of the home page, “Featured” in a lower band; use urgent rarely and switch it back when it is over." },
      { fa: "رویداد تاریخ و ساعت (به وقت ایران) لازم دارد.", en: "An event needs a date and time (Iran time)." },
      { fa: "فصل‌های کتاب «فرهنگ عامیانه مردم روستای سُه» هم همین‌جا نوشته می‌شوند: «فصل تازه‌ی کتاب» را بزنید و شماره‌ی فصل را بنویسید. فصل‌ها فقط در صفحه‌ی کتاب دیده می‌شوند، نه در خبرها.", en: "Chapters of the book “Folk culture of the people of Soh” are written here too: press “New book chapter” and give the chapter number. They show on the book page only, not in the news." },
    ],
  },
  {
    title: { fa: "عکس و زیرنویس در مطالب", en: "Images and captions in posts" },
    steps: [
      { fa: "عکس اصلی: «انتخاب عکس» را بزنید؛ بعد از انتخاب، دو جعبه‌ی زیرنویس (فارسی و انگلیسی) باز می‌شود. با «ذخیره» فرستاده می‌شود.", en: "Cover image: press “Choose image”; two caption boxes (Persian and English) appear. It is sent when you press Save." },
      { fa: "عکس داخل متن: اول مطلب را یک بار ذخیره کنید. بعد زیر جعبه‌ی متن «افزودن عکس» را بزنید، عکس را انتخاب کنید، زیرنویس را بنویسید و «گذاشتن در متن» را بزنید. خط ![زیرنویس](img:...) در جای نشان‌گر می‌آید؛ می‌توانید جابه‌جایش کنید یا پاکش کنید.", en: "Image in the text: save the post once first. Then press “Add image” under the text box, pick the image, write its caption and press “Put in text”. A line like ![caption](img:...) lands at your cursor; move or delete it freely." },
      { fa: "هر زبان متن و زیرنویس خودش را دارد. تا ۴۰ عکس در هر مطلب. عکس‌هایی که دیگر در متن نیستند حدود یک روز بعد پاک می‌شوند.", en: "Each language has its own text and captions. Up to 40 images per post. Images no longer in the text are removed about a day later." },
      { fa: "عکس‌ها در مرورگر کوچک می‌شوند و مکان و مشخصات دوربین از آن‌ها پاک می‌شود.", en: "Images are shrunk in the browser, and location and camera details are removed." },
    ],
  },
  {
    title: { fa: "زمین بازی (صفحه برای بازبینی)", en: "Playground (pages for review)" },
    steps: [
      { fa: "در «زمین بازی» یک صفحه‌ی کامل بنویسید (عنوان و زبان را انتخاب کنید). چیزی منتشر نمی‌شود و فقط مدیران می‌بینند.", en: "In “Playground” write a whole page (pick a title and language). Nothing is published; only admins can see it." },
      { fa: "«ویرایش»: مارک‌داون و عکس با زیرنویس مثل مطالب. «ذخیره» را بزنید.", en: "“Edit”: Markdown and images with captions, like posts. Press Save." },
      { fa: "«بازبینی»: صفحه کنار نظرها. برای نظر درباره‌ی یک جمله، آن را انتخاب کنید و «نقل بخش انتخاب‌شده» را بزنید. نظر را «حل شد» یا حذف کنید. «تازه کردن» نظرهای تازه‌ی دیگران را می‌آورد.", en: "“Review”: the page beside the comments. To comment on a sentence, select it and press “Quote the selected text”. Mark a comment resolved or delete it. “Refresh” loads comments others just wrote." },
    ],
  },
  {
    title: { fa: "آگهی‌ها (مدیریت و عکس)", en: "Ads (moderation and photos)" },
    steps: [
      { fa: "آگهی‌ها بلافاصله منتشر می‌شوند و با برچسب «تأییدنشده توسط مدیر» دیده می‌شوند. اگر مشکلی داشت «پایین آوردن» یا «حذف کامل» را بزنید؛ پایین‌آورده را می‌توانید برگردانید.", en: "Ads go live at once with an “unverified by admin” ribbon. If one is a problem press “Take down” or “Remove”; a taken-down ad can be restored." },
      { fa: "زیر هر آگهی «افزودن عکس» (تا ۲۰ عکس) و × روی هر عکس برای برداشتن آن است.", en: "Under each ad “Add photos” (up to 20) and a × on each photo to remove it." },
    ],
  },
  {
    title: { fa: "عکس‌های صفحه‌ها و گالری (جعبه‌های «عکس لازم است»)", en: "Page photos and the gallery (“photo needed” boxes)" },
    steps: [
      { fa: "وارد شده با حساب مدیر، به صفحه‌ی یک بخش بروید (مثلاً گردشگری). در هر جعبه‌ی «عکس لازم است» دکمه‌ی «بارگذاری عکس برای این جعبه» هست.", en: "Logged in as an admin, open a section page (for example Tourism). Each “Photo needed” box has “Upload a photo for this box”." },
      { fa: "عکاس یا صاحب عکس را بنویسید (لازم است)، مجوز (پیش‌فرض: با اجازه)، زیرنویس‌ها (اختیاری؛ چند خطی و با مارک‌داون، تا ۲۰٬۰۰۰ حرف) و تأیید کنید که اجازه‌ی نشر دارید. فقط عکس‌هایی که مال خودتان یا خانواده است یا اجازه دارید؛ برای عکس انسان‌ها، به‌ویژه کودکان، اول اجازه بگیرید.", en: "Write the photographer or owner (required), the licence (default: used with permission), optional captions (several lines, Markdown, up to 20,000 characters), and confirm you may publish it. Only photos that are yours or your family's or that you have permission for; ask before showing people, especially children." },
            { fa: "زیر هر عکس بارگذاری‌شده «ویرایش عنوان و نام عکاس» زیرنویس‌ها، نام عکاس و مجوز را عوض می‌کند. برای عوض کردن خود عکس، آن را بردارید و دوباره بارگذاری کنید.", en: "Under each uploaded photo, “Edit caption and credit” changes the captions, the photographer and the licence. To change the picture itself, remove it and upload again." },
      { fa: "چند عکس از یک رویداد (زاویه‌های مختلف): در فرم بارگذاری چند عکس را با هم انتخاب کنید. در صفحه یک کارت با یک زیرنویس و تصویرهای کوچک برای جابه‌جایی می‌شوند؛ در گالری هر عکس جداگانه است. بعداً هم با «افزودن عکس‌های بیشتر از همین رویداد» می‌توانید زاویه‌ی تازه اضافه کنید.", en: "Several photos of one event (different angles): pick several photos at once in the upload form. On the page they become one card with one caption and small thumbnails to switch; in the gallery each photo is separate. Later, “Add more photos of this event” adds another angle." },
      { fa: "«افزودن عکس دیگر» در انتهای نوار عکس‌ها، عکس اضافه می‌گذارد (تا ۶۰۰ عکس در هر بخش). هر عکس دکمه‌ی «برداشتن عکس» دارد.", en: "“Add another photo” at the end of the Photos band adds an extra one (up to 600 per section). Each photo has “Remove photo”." },
      { fa: "عکس‌های بارگذاری‌شده خودکار در گالری (صفحه‌ی عکس‌ها و ویدیوها) هم دیده می‌شوند و جعبه از فهرست «عکس‌هایی که لازم داریم» بیرون می‌رود.", en: "Uploaded photos show in the gallery (Photos and videos page) automatically, and the box leaves the “photos we need” list." },
    ],
  },
  {
    title: { fa: "جاهای هر بخش: عکس، توضیح و جای تازه (از جمله غذا و میوه‌ها)", en: "Places on each page: photos, notes and new places (including Food and fruits)" },
    steps: [
      { fa: "هر کارت جا (مثل «امامزاده یوسف») پایین‌اش «افزودن عکس و توضیح» دارد. یک یا چند عکس انتخاب کنید و زیرنویس چندخطی با مارک‌داون، نام عکاس و مجوز را بنویسید. عکس‌ها داخل همان کارت می‌آیند و در گالری جداگانه دیده می‌شوند.", en: "Every place card (like “Imamzadeh Yusuf”) has “Add photos with an explanation” at its bottom. Pick one or several photos and write the multi-line Markdown caption, credit and licence. The photos show inside that card and, in the gallery, each on its own." },
      { fa: "«افزودن جای تازه» در پایین هر صفحه یک کارت تازه می‌سازد: نام فارسی و انگلیسی، توضیح چندخطی (مارک‌داون)، برچسب اعتبار (گزارش‌شده، تأییدنشده، از خانواده) و منبع. هر جای تازه «ویرایش» و «حذف این جا» دارد؛ حذف، عکس‌هایش را هم پاک می‌کند.", en: "“Add a place” at the bottom of each page creates a new card: Persian and English name, multi-line Markdown description, a label (reported, unverified, from family) and a source. Each new place has “Edit” and “Delete this place”; deleting also removes its photos." },
      { fa: "بخش تازه‌ی «غذا و میوه‌ها» (منوی کاوش) برای هر غذا و میوه است: هر کدام را جای تازه‌ای با عکس و توضیح اضافه کنید.", en: "The new “Food and fruits” page (Explore menu) is for each dish and fruit: add each as a place with photos and notes." },
    ],
  },
  {
    title: { fa: "تماس با ما و درخواست‌ها", en: "Contact us and Requests" },
    steps: [
      { fa: "بازدیدکنندگان از صفحه‌ی «تماس با ما» می‌نویسند: موضوع، نام، ایمیل یا تلفن و پیام. هر پیام ذخیره می‌شود و در زبانه‌ی «درخواست‌ها» می‌آید؛ تازه‌ها اول‌اند و در «نمای کلی» هم شمرده می‌شوند.", en: "Visitors write from the “Contact us” page: topic, name, email or phone, and a message. Every message is saved and appears in the “Requests” tab, new ones first, and the Overview counts them." },
      { fa: "هر درخواست را «تازه / خوانده‌شده / انجام‌شده» کنید، یادداشت خصوصی بنویسید یا حذفش کنید. با ایمیل فرستنده‌اش پاسخ بدهید.", en: "Mark each request New / Read / Done, write a private note, or delete it. Reply to the sender by their email." },
      { fa: "یک ایمیل اطلاع‌رسانی هم به نشانی‌ای که در تنظیمات (CONTACT_NOTIFY_EMAIL) گذاشته‌اید می‌رود و ایمیل فرستنده در آن «پاسخ به» است. اگر فرستاده نشد، «فرستادن دوباره‌ی ایمیل» را بزنید. راه‌اندازی: docs/ENV-VARIABLES.md بخش ۷.", en: "A notification email also goes to the address in the settings (CONTACT_NOTIFY_EMAIL), with the sender's email as Reply-To. If it was not sent, press “Send the email again”. Setup: docs/ENV-VARIABLES.md section 7." },
    ],
  },
  {
    title: { fa: "انجمن (مدیریت گفت‌وگوها)", en: "Forum (moderating conversations)" },
    steps: [
      { fa: "همه می‌توانند انجمن را بخوانند؛ فقط اعضا (کسانی که وارد شده‌اند) می‌توانند گفت‌وگو شروع کنند، نظر بدهند و پسند یا نپسند بزنند.", en: "Everyone can read the forum; only members (people who are logged in) can start a conversation, comment, and like or dislike." },
      { fa: "در زبانه‌ی «انجمن» همه‌ی گفت‌وگوها را می‌بینید و می‌توانید جستجو کنید. «برداشتن» آن را از چشم همه پنهان می‌کند (برمی‌گردانید)، «سنجاق کردن» بالای فهرست نگه می‌دارد، «بستن نظرها» نظر تازه را می‌بندد و «حذف کامل» برای همیشه پاک می‌کند.", en: "The “Forum” tab lists every conversation, with search. “Remove” hides it from everyone (you can restore), “Pin” keeps it at the top, “Lock comments” stops new comments, and “Delete for good” erases it." },
      { fa: "با «دیدن نظرها» نظرهای هر گفت‌وگو را می‌بینید و هر کدام را برمی‌دارید یا برمی‌گردانید. نام کامل نویسنده فقط برای مدیران دیده می‌شود.", en: "“Show comments” lists a conversation's comments so you can remove or restore each. The author's full name is visible only to admins." },
    ],
  },
  {
    title: { fa: "گویش سُهی (واژه‌ها و جمله‌ها)", en: "Soh dialect (words and sentences)" },
    steps: [
      { fa: "همه می‌توانند واژه‌ها و جمله‌ها را بخوانند؛ فقط اعضا (کسانی که وارد شده‌اند) می‌توانند اضافه کنند و مال خودشان را ویرایش یا حذف کنند.", en: "Everyone can read the words and sentences; only members (people who are logged in) can add them, and edit or delete their own." },
      { fa: "هر مورد بی‌درنگ منتشر می‌شود و «تأییدنشده» است. در زبانه‌ی «گویش» بعد از اطمینان از درستی‌اش «تأیید» را بزنید. اگر فرستنده آن را ویرایش کند دوباره تأییدنشده می‌شود.", en: "Each entry goes live at once as not confirmed. In the “Dialect” tab press “Confirm” once you are sure it is right. If its author edits it, it becomes not confirmed again." },
      { fa: "می‌توانید جستجو کنید و بر اساس وضعیت فهرست را محدود کنید. «برداشتن» آن را از چشم همه پنهان می‌کند (برمی‌گردانید) و «حذف کامل» برای همیشه پاک می‌کند.", en: "You can search and filter by status. “Remove” hides an entry from everyone (you can restore it) and “Delete for good” erases it." },
    ],
  },
  {
    title: { fa: "کاربران (تأیید فروشنده و عکس پروفایل)", en: "Users (verified sellers and profile pictures)" },
    steps: [
      { fa: "نشانی را فقط مدیران می‌بینند. به دیدن فرد بروید، بررسی کنید، سپس «تأیید به‌عنوان فروشنده» را بزنید تا نشان تأیید کنار آگهی‌هایش بیاید.", en: "Only admins see the address. Visit the person, check them, then press “Mark as verified seller” to show the verified badge on their ads." },
      { fa: "اگر عکس پروفایل نامناسب بود، «برداشتن عکس پروفایل» را بزنید. عکس پاک می‌شود و خودش می‌تواند عکس تازه بگذارد.", en: "If a profile picture is not appropriate, press “Remove profile picture”. It is deleted and the person can upload a new one." },
      { fa: "مدیر کردن یک نفر فقط در Supabase انجام می‌شود (جدول profiles، ستون role)؛ از این سایت نمی‌شود.", en: "Making someone an admin is only done in Supabase (table profiles, column role), never from this site." },
    ],
  },
  {
    title: { fa: "کلید API و اسکریپت‌ها", en: "API key and scripts" },
    steps: [
      { fa: "کلید مدیر (ADMIN_API_KEY) به اسکریپت‌ها اجازه می‌دهد همه‌ی کارهای بالا را بدون ورود انجام دهند. آن را هرگز در گفتگو یا مخزن نگذارید. راهنمای کامل: docs/ADMIN-API.md.", en: "The admin key (ADMIN_API_KEY) lets scripts do everything above without logging in. Never put it in chat or in the repository. Full guide: docs/ADMIN-API.md." },
      { fa: "خبر هفتگی خودکار فقط پیش‌نویس می‌سازد؛ شما بازبینی و منتشر می‌کنید.", en: "The weekly automatic news only creates drafts; you review and publish." },
    ],
  },
];

/** The "Guide" tab: collapsible sections, plain text, no data. */
export function GuideTab({ lang }: { lang: Locale }) {
  return (
    <div className="adm-stack adm-guide">
      <p className="adm-quiet">{T.intro[lang]} {T.note[lang]}</p>
      {ITEMS.map((it) => (
        <details key={it.title.en} className="adm-guide__item">
          <summary>{it.title[lang]}</summary>
          <ol>
            {it.steps.map((s) => (
              <li key={s.en}>{s[lang]}</li>
            ))}
          </ol>
        </details>
      ))}
    </div>
  );
}
