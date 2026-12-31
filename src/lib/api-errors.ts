// SHARED CONTRACT. Every error code the site's API routes, the auth client and the photo/avatar helpers can produce,
// with a friendly bilingual message for each. Plain, short, no blame. Owned by the architect.
// Server routes answer { error: <code> } with the HTTP status listed in the contract; the UI shows errorText(code, lang).
import type { L, Locale } from "./i18n";

export const API_ERRORS = {
  // ---- generic / API ----
  bad_json: { fa: "درخواست درست نبود. دوباره امتحان کنید.", en: "That request was not valid. Try again." },
  unauthorized: { fa: "مدت ورود شما تمام شده. دوباره وارد شوید.", en: "Your session ended. Log in again." },
  profile_required: { fa: "اول مشخصات خود را کامل کنید: شماره تلفن و نشانی (نشانی هرگز نمایش داده نمی‌شود).", en: "Complete your profile first: phone number and address (the address is never shown)." },
  not_found: { fa: "آگهی پیدا نشد.", en: "Listing not found." },
  not_editable: { fa: "این آگهی دیگر قابل ویرایش نیست.", en: "This listing can no longer be edited." },
  cannot_renew: { fa: "هنوز نمی‌شود تمدیدش کرد. آگهی فعال را می‌توانید در هفته‌ی آخر اعتبار یا بعد از آن، تا ۴ بار تمدید کنید؛ آگهی بایگانی‌شده‌ی منقضی هم به همین شکل برمی‌گردد.", en: "You cannot renew this yet. A live ad can be renewed in its last 7 days or after it expires, up to 4 times; an archived ad that expired can be restored the same way." },
  too_many_listings: { fa: "شما همین حالا ۲۰ آگهی فعال دارید. اول یکی را بایگانی یا حذف کنید.", en: "You already have 20 live ads. Archive or delete one first." },
  conflict: { fa: "آگهی همین حالا تغییر کرد. صفحه را تازه کنید و دوباره امتحان کنید.", en: "The listing just changed. Refresh and try again." },
  rate_limited: { fa: "تلاش‌های زیادی شد. کمی بعد دوباره امتحان کنید.", en: "Too many attempts. Try again in a little while." },
  not_configured: { fa: "این بخش هنوز فعال نیست.", en: "This feature is not available yet." },
  store_failed: { fa: "ذخیره نشد. کمی بعد دوباره امتحان کنید.", en: "Could not save. Try again in a little while." },
  network: { fa: "اتصال برقرار نشد. اینترنت را بررسی کنید.", en: "Could not connect. Check your internet." },
  forbidden: { fa: "این بخش فقط برای مدیران است.", en: "This area is for admins only." },
  // ---- admin ----
  edit_conflict: { fa: "این کارت در جای دیگری تغییر کرده است. ویرایش شما هنوز اینجاست. پیش از کنار گذاشتن ویرایش و دیدن نسخهٔ تازه، متن خود را کپی کنید.", en: "This card changed elsewhere. Your draft is still here. Copy your edits before discarding the draft to see the latest version." },
  bad_action: { fa: "این کار شناخته نشد.", en: "That action is not known." },
  bad_status: { fa: "وضعیت درست نیست.", en: "That status is not valid." },
  bad_kind: { fa: "نوع مطلب را انتخاب کنید (خبر، یادداشت، رویداد یا فصل کتاب).", en: "Pick the kind of post (news, blog, event or book chapter)." },
  bad_chapter: { fa: "شماره‌ی فصل را بنویسید: عددی از ۰ تا ۹۹۹.", en: "Write the chapter number: a whole number from 0 to 999." },
  book_not_ready: { fa: "کتاب هنوز در پایگاه داده آماده نشده است. اول فایل 020-book.sql را در Supabase اجرا کنید و بعد دوباره ذخیره کنید.", en: "The book is not set up in the database yet. Run 020-book.sql in Supabase first, then save again." },
  bad_date: { fa: "تاریخ و ساعت درست نیست.", en: "That date and time are not valid." },
  event_date_required: { fa: "برای رویداد، تاریخ و ساعت را بنویسید.", en: "An event needs a date and time." },
  bad_priority: { fa: "اولویت مطلب درست نیست.", en: "That priority is not valid." },
  cover_busy: { fa: "تلاش‌های اخیر برای فرستادن عکس زیاد بوده. چند دقیقه صبر کنید و دوباره امتحان کنید.", en: "Too many recent upload attempts. Wait a few minutes and try again." },
  bad_cover: { fa: "عکس مطلب ذخیره نشد. دوباره امتحان کنید.", en: "The post image did not save. Try again." },
  too_many_post_images: { fa: "حداکثر ۴۰ عکس در متن یک مطلب می‌شود گذاشت.", en: "A post can hold up to 40 images in its text." },
  too_many_page_images: { fa: "حداکثر ۴۰ عکس در یک صفحه‌ی زمین بازی می‌شود گذاشت.", en: "A playground page can hold up to 40 images." },
  bad_comment: { fa: "نظر را بنویسید (تا ۱۰٬۰۰۰ حرف).", en: "Write the comment (up to 10,000 characters)." },
  too_many_site_photos: { fa: "برای این بخش یا این جعبه عکس به اندازه‌ی کافی گذاشته شده؛ اول یکی را بردارید.", en: "This section or box already has the most photos allowed. Remove one first." },
  placements_not_ready: { fa: "نمایش عکس در جاهای دیگر هنوز در پایگاه داده آماده نشده است. اول فایل 021-photo-placements.sql را در Supabase اجرا کنید و بعد دوباره ذخیره کنید.", en: "Showing photos in other places is not set up in the database yet. Run 021-photo-placements.sql in Supabase first, then save again." },
  layout_not_ready: { fa: "جابه‌جا کردن و پنهان کردن هنوز در پایگاه داده آماده نشده است. اول فایل 021-photo-placements.sql را در Supabase اجرا کنید و بعد دوباره امتحان کنید.", en: "Moving and hiding are not set up in the database yet. Run 021-photo-placements.sql in Supabase first, then try again." },
  layout_changed: { fa: "همین حالا تغییر کرد. صفحه را تازه کنید و دوباره امتحان کنید.", en: "It just changed. Refresh and try again." },
  category_full: { fa: "این دسته پر است؛ اول عکسی را از آن بردارید.", en: "This category is full. Take a photo out of it first." },
  too_many_places: { fa: "برای این بخش جای کافی اضافه شده؛ اول یکی را بردارید.", en: "This section already has the most places allowed. Remove one first." },
  request_name_required: { fa: "نام خود را بنویسید.", en: "Write your name." },
  request_contact_required: { fa: "یک راه تماس بنویسید: ایمیل یا شماره‌ی تلفن.", en: "Give a way to reach you: an email or a phone number." },
  bad_request_phone: { fa: "شماره‌ی تلفن درست نیست (فقط رقم، با + برای شماره‌ی خارجی).", en: "That phone number does not look right (digits only, with + for a foreign number)." },
  request_message_required: { fa: "پیام را بنویسید.", en: "Write your message." },
  mail_failed: { fa: "ایمیل فرستاده نشد. تنظیم‌های ایمیل را بررسی کنید و دوباره امتحان کنید.", en: "The email could not be sent. Check the mail settings and try again." },
  forum_title_required: { fa: "عنوان را بنویسید.", en: "Write a title." },
  forum_body_required: { fa: "متن را بنویسید.", en: "Write some text." },
  too_many_threads: { fa: "امروز به اندازه‌ی کافی گفت‌وگو شروع کرده‌اید. فردا دوباره امتحان کنید.", en: "You have started enough conversations today. Try again tomorrow." },
  thread_locked: { fa: "این گفت‌وگو بسته شده و دیگر نظر نمی‌پذیرد.", en: "This conversation is closed to new comments." },
  thread_full: { fa: "این گفت‌وگو به حداکثر تعداد نظر رسیده است. یک گفت‌وگوی تازه شروع کنید.", en: "This conversation has reached its comment limit. Start a new one." },
  dialect_soh_required: { fa: "واژه یا جمله‌ی سُهی را بنویسید.", en: "Write the word or sentence in Sohi." },
  dialect_meaning_required: { fa: "معنی را بنویسید: فارسی، انگلیسی یا هر دو.", en: "Write the meaning in Persian, English or both." },
  too_many_entries: { fa: "امروز خیلی چیزها اضافه کرده‌اید، دستتان درد نکند. بقیه را فردا بنویسید.", en: "You have added a lot today, thank you. Add the rest tomorrow." },
  too_many: { fa: "به بیشترین تعداد مجاز رسیده‌اید. اول یکی را حذف کنید.", en: "You have reached the most allowed. Delete one first." },
  bad_vote: { fa: "رأی درست نیست.", en: "That vote is not valid." },
  too_long: { fa: "متن از حد مجاز بلندتر است.", en: "That text is longer than allowed." },
  // ---- listing fields ----
  bad_board: { fa: "این بخش درست نیست.", en: "That section is not valid." },
  bad_type: { fa: "نوع آگهی را انتخاب کنید.", en: "Pick the type of ad." },
  bad_category: { fa: "دسته را انتخاب کنید.", en: "Pick a category." },
  bad_arrangement: { fa: "نوع همکاری را انتخاب کنید.", en: "Pick the kind of work arrangement." },
  title_required: { fa: "عنوان را بنویسید.", en: "Write a title." },
  contact_required: { fa: "برای نمایش راه تماس، شماره یا شناسه را بنویسید.", en: "To show a contact, write the number or ID." },
  bad_contact: { fa: "راه تماس را انتخاب کنید.", en: "Pick a contact method." },
  bad_fields: { fa: "بعضی خانه‌ها درست پر نشده‌اند.", en: "Some fields are not filled in correctly." },
  // ---- photos ----
  too_many_images: { fa: "حداکثر ۲۰ عکس می‌شود گذاشت.", en: "You can add up to 20 photos." },
  bad_images: { fa: "بعضی عکس‌ها ذخیره نشدند. دوباره امتحان کنید.", en: "Some photos did not save. Try again." },
  upload_failed: { fa: "عکس فرستاده نشد. دوباره امتحان کنید.", en: "A photo did not upload. Try again." },
  not_image: { fa: "این فایل عکس نیست.", en: "This file is not a photo." },
  unreadable: { fa: "این عکس باز نشد. یک عکس JPG یا PNG انتخاب کنید یا دوباره عکس بگیرید.", en: "Could not open this photo. Pick a JPG or PNG, or take a new one." },
  too_big_original: { fa: "این عکس خیلی بزرگ است (بیشتر از ۱۰۰ مگابایت).", en: "This photo is too big (over 100 MB)." },
  too_many_pixels: { fa: "ابعاد این عکس خیلی بزرگ است. یک نسخه‌ی کوچک‌تر بفرستید.", en: "This picture has too many pixels. Send a smaller copy." },
  heic_unsupported: { fa: "این مرورگر عکس HEIC را باز نمی‌کند. عکس را به JPG تبدیل کنید یا از Safari بفرستید.", en: "This browser cannot open HEIC photos. Save it as JPG, or upload from Safari." },
  encode_failed: { fa: "عکس آماده نشد. عکس دیگری را امتحان کنید.", en: "Could not prepare this photo. Try another." },
  // ---- profile ----
  first_name_required: { fa: "نام را بنویسید.", en: "Write your first name." },
  family_name_required: { fa: "نام خانوادگی را بنویسید.", en: "Write your family name." },
  bad_phone: { fa: "شماره‌ی موبایل درست نیست. مثلاً ۰۹۱۲۱۲۳۴۵۶۷", en: "That mobile number does not look right. Example: 09121234567" },
  address_required: { fa: "نشانی خود را بنویسید. برای گذاشتن آگهی لازم است و برای هیچ‌کس نمایش داده نمی‌شود.", en: "Write your address. It is needed to post and is never shown to anyone." },
  bad_address: { fa: "نشانی درست نیست (دست‌کم ۵ و حداکثر ۲۰۰ حرف).", en: "That address does not look right (5 to 200 characters)." },
  bad_avatar: { fa: "عکس پروفایل ذخیره نشد. دوباره امتحان کنید.", en: "Your picture did not save. Try again." },
  avatar_too_big: { fa: "این عکس را نتوانستیم به اندازه‌ی کافی کوچک کنیم. عکس دیگری را امتحان کنید.", en: "We could not make this picture small enough. Try another." },
  // ---- login / password (client side, from Supabase Auth) ----
  bad_email: { fa: "نشانی ایمیل درست نیست.", en: "That email address is not valid." },
  password_required: { fa: "رمز عبور را بنویسید.", en: "Write your password." },
  wrong_credentials: { fa: "ایمیل یا رمز عبور درست نیست.", en: "Wrong email or password." },
  email_not_confirmed: { fa: "اول ایمیلتان را تأیید کنید: روی لینک داخل ایمیلی که فرستادیم بزنید.", en: "Confirm your email first: open the link in the email we sent." },
  already_registered: { fa: "با این ایمیل قبلاً حساب ساخته‌اید. وارد شوید، یا اگر رمزتان را فراموش کرده‌اید، رمز جدید بگیرید.", en: "This email already has an account. Log in, or reset your password if you forgot it." },
  weak_password: { fa: "این رمز ضعیف است. دست‌کم ۸ حرف یا عدد بگذارید و آن را کمی پیچیده‌تر کنید.", en: "That password is too weak. Use at least 8 characters and mix them up." },
  password_short: { fa: "رمز عبور دست‌کم ۸ حرف یا عدد باشد.", en: "The password must have at least 8 characters." },
  password_long: { fa: "رمز عبور خیلی بلند است (حداکثر ۷۲ کاراکتر).", en: "The password is too long (72 characters at most)." },
  password_mismatch: { fa: "دو رمز یکی نیستند.", en: "The two passwords do not match." },
  same_password: { fa: "رمز جدید باید با رمز قبلی فرق کند.", en: "The new password must be different from the old one." },
  reauth_needed: { fa: "برای تغییر رمز، یک بار دوباره وارد شوید و بعد امتحان کنید.", en: "To change your password, log in again once, then try." },
  link_expired: { fa: "این لینک تمام شده یا قبلاً استفاده شده. یک لینک جدید بگیرید.", en: "This link has expired or was already used. Get a new one." },
  signup_disabled: { fa: "ساخت حساب فعلاً ممکن نیست.", en: "Creating accounts is closed for now." },
  send_failed: { fa: "ایمیل فرستاده نشد. بعداً امتحان کنید.", en: "Could not send the email. Try later." },
} as const satisfies Record<string, L>;

export type ErrorCode = keyof typeof API_ERRORS;
const GENERIC: L = { fa: "مشکلی پیش آمد. دوباره امتحان کنید.", en: "Something went wrong. Try again." };

/** Friendly message for any error code (unknown or missing codes get a generic one). */
export function errorText(code: string | undefined, lang: Locale): string {
  return (code && code in API_ERRORS ? API_ERRORS[code as ErrorCode] : GENERIC)[lang];
}

/** The error for one file of a batch, naming the file (isolated, so a Latin name does not scramble a Persian sentence). */
export const photoErrorText = (fileName: string, code: string | undefined, lang: Locale): string => `\u2068${fileName}\u2069: ${errorText(code, lang)}`;
